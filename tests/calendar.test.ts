const mockEventsInsert = jest.fn();
const mockEventsGet = jest.fn();
const mockEventsPatch = jest.fn();
const mockEventsDelete = jest.fn();
const mockFreebusyQuery = jest.fn();
const mockCalendarsGet = jest.fn();

jest.mock('googleapis', () => ({
  google: {
    calendar: jest.fn(() => ({
      freebusy: { query: mockFreebusyQuery },
      events: {
        insert: mockEventsInsert,
        get: mockEventsGet,
        patch: mockEventsPatch,
        delete: mockEventsDelete,
      },
      calendars: { get: mockCalendarsGet },
    })),
  },
}));

jest.mock('@/lib/googleAuth', () => ({
  getOAuthClient: jest.fn(() => ({
    setCredentials: jest.fn(),
    getAccessToken: jest.fn().mockResolvedValue({ token: 'fake-access-token' }),
  })),
}));

import {
  bookAppointment,
  cancelAppointment,
  checkAvailability,
  checkCalendarConnection,
  checkDayAvailability,
  checkMonthAvailability,
  getDaySchedule,
  getGoogleCalendarUrl,
  rescheduleAppointment,
  type AvailabilityBusinessConfig,
  type AvailabilityService,
} from '@/lib/calendar';
import { zonedTimeToUtcMillis } from '@/lib/dateFormat';
import { getIsoWeekday, type WeeklyHours } from '@/lib/weeklyHours';

// Le funzioni sul percorso caldo ricevono ora il client gia' autenticato
// (non lo costruiscono piu' da sole, vedi lib/calendar.ts): questo finto
// client punta alle stesse mock usate per asserire le chiamate, esattamente
// come l'oggetto che google.calendar(...) restituirebbe davvero.
const fakeCalendar = {
  freebusy: { query: mockFreebusyQuery },
  events: {
    insert: mockEventsInsert,
    get: mockEventsGet,
    patch: mockEventsPatch,
    delete: mockEventsDelete,
  },
  calendars: { get: mockCalendarsGet },
} as unknown as Parameters<typeof checkAvailability>[0];

describe('getGoogleCalendarUrl', () => {
  const originalCalendarId = process.env.GOOGLE_CALENDAR_ID;

  afterEach(() => {
    // process.env.X = undefined lo trasforma nella stringa "undefined"
    // invece di rimuoverlo (una vera trappola di Node): se il valore
    // originale non era impostato, va cancellato con delete, non
    // riassegnato — altrimenti checkAvailability piu' sotto in questo
    // stesso file leggerebbe un calendarId letterale "undefined" invece
    // di 'primary', rompendo silenziosamente i suoi test.
    if (originalCalendarId === undefined) {
      delete process.env.GOOGLE_CALENDAR_ID;
    } else {
      process.env.GOOGLE_CALENDAR_ID = originalCalendarId;
    }
  });

  it('restituisce il link generico quando il calendario e "primary" (il caso di oggi, single-tenant)', () => {
    process.env.GOOGLE_CALENDAR_ID = 'primary';

    expect(getGoogleCalendarUrl()).toBe('https://calendar.google.com/calendar/r');
  });

  it('restituisce il link generico quando la env var non e impostata', () => {
    delete process.env.GOOGLE_CALENDAR_ID;

    expect(getGoogleCalendarUrl()).toBe('https://calendar.google.com/calendar/r');
  });

  it('include l-id specifico come parametro cid quando configurato un calendario diverso da primary', () => {
    process.env.GOOGLE_CALENDAR_ID = 'salone-mario@group.calendar.google.com';

    expect(getGoogleCalendarUrl()).toBe(
      'https://calendar.google.com/calendar/r?cid=salone-mario%40group.calendar.google.com'
    );
  });
});

describe('checkCalendarConnection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce true se la lettura del calendario riesce (credenziali OAuth valide)', async () => {
    mockCalendarsGet.mockResolvedValue({ data: { id: 'primary' } });

    const result = await checkCalendarConnection(fakeCalendar);

    expect(result).toBe(true);
  });

  it('bug che deve restare corretto: restituisce false se il refresh token e revocato o scaduto, non solo se manca la env var', async () => {
    mockCalendarsGet.mockRejectedValue(new Error('invalid_grant'));

    const result = await checkCalendarConnection(fakeCalendar);

    expect(result).toBe(false);
  });
});

describe('checkAvailability', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('available e true se busy e vuoto', async () => {
    mockFreebusyQuery.mockResolvedValue({
      data: { calendars: { primary: { busy: [] } } },
    });

    const result = await checkAvailability(fakeCalendar, '2026-07-26T12:00:00+02:00', '2026-07-26T12:30:00+02:00');

    expect(result).toEqual({ available: true, busy: [] });
  });

  it('available e false se la fascia occupata coincide esattamente con l-intervallo richiesto (bug riprodotto)', async () => {
    // Caso reale segnalato: richiesta 2026-07-26T12:00:00+02:00 (10:00
    // UTC), busy esattamente 10:00Z-10:30Z. Il modello aveva letto questi
    // dati grezzi e dichiarato "siamo liberi": ora il calcolo e' in
    // codice, non lasciato al modello.
    mockFreebusyQuery.mockResolvedValue({
      data: {
        calendars: {
          primary: {
            busy: [{ start: '2026-07-26T10:00:00Z', end: '2026-07-26T10:30:00Z' }],
          },
        },
      },
    });

    const result = await checkAvailability(fakeCalendar, '2026-07-26T12:00:00+02:00', '2026-07-26T12:30:00+02:00');

    expect(result.available).toBe(false);
  });

  it('available e false se la fascia occupata si sovrappone solo parzialmente', async () => {
    mockFreebusyQuery.mockResolvedValue({
      data: {
        calendars: {
          primary: {
            // Occupato 12:15-12:45, richiesto 12:00-12:30: si sovrappongono
            // tra le 12:15 e le 12:30.
            busy: [{ start: '2026-07-26T10:15:00Z', end: '2026-07-26T10:45:00Z' }],
          },
        },
      },
    });

    const result = await checkAvailability(fakeCalendar, '2026-07-26T12:00:00+02:00', '2026-07-26T12:30:00+02:00');

    expect(result.available).toBe(false);
  });

  it('available e true se una fascia occupata finisce esattamente quando inizia quella richiesta (appuntamenti consecutivi)', async () => {
    mockFreebusyQuery.mockResolvedValue({
      data: {
        calendars: {
          primary: {
            busy: [{ start: '2026-07-26T09:30:00Z', end: '2026-07-26T10:00:00Z' }],
          },
        },
      },
    });

    const result = await checkAvailability(fakeCalendar, '2026-07-26T12:00:00+02:00', '2026-07-26T12:30:00+02:00');

    expect(result.available).toBe(true);
  });

  it('available e false se almeno una tra piu fasce occupate si sovrappone', async () => {
    mockFreebusyQuery.mockResolvedValue({
      data: {
        calendars: {
          primary: {
            busy: [
              { start: '2026-07-26T08:00:00Z', end: '2026-07-26T08:30:00Z' },
              { start: '2026-07-26T10:00:00Z', end: '2026-07-26T10:30:00Z' },
            ],
          },
        },
      },
    });

    const result = await checkAvailability(fakeCalendar, '2026-07-26T12:00:00+02:00', '2026-07-26T12:30:00+02:00');

    expect(result.available).toBe(false);
  });
});

describe('bookAppointment', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('conferma il successo solo dopo aver riverificato l\'evento sul calendario', async () => {
    mockEventsInsert.mockResolvedValue({ data: { id: 'evt-123' } });
    mockEventsGet.mockResolvedValue({ data: { status: 'confirmed' } });

    const result = await bookAppointment(fakeCalendar, 
      '2026-07-25T14:00:00+02:00',
      '2026-07-25T15:00:00+02:00',
      'Taglio - Mario Rossi',
      'Cliente: +391234567890 · Prenotato via WhatsApp'
    );

    expect(result).toEqual({ success: true, eventId: 'evt-123' });
    expect(mockEventsGet).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'evt-123' })
    );
  });

  it('include il telefono nella descrizione dell-evento, separato dal titolo', async () => {
    mockEventsInsert.mockResolvedValue({ data: { id: 'evt-123' } });
    mockEventsGet.mockResolvedValue({ data: { status: 'confirmed' } });

    await bookAppointment(fakeCalendar, 
      '2026-07-25T14:00:00+02:00',
      '2026-07-25T15:00:00+02:00',
      'Taglio - Mario Rossi',
      'Cliente: +391234567890 · Prenotato via WhatsApp'
    );

    expect(mockEventsInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        requestBody: expect.objectContaining({
          summary: 'Taglio - Mario Rossi',
          description: 'Cliente: +391234567890 · Prenotato via WhatsApp',
        }),
      })
    );
  });

  it('non conferma se Google Calendar non restituisce un id evento', async () => {
    mockEventsInsert.mockResolvedValue({ data: {} });

    const result = await bookAppointment(fakeCalendar, 
      '2026-07-25T14:00:00+02:00',
      '2026-07-25T15:00:00+02:00',
      'Taglio - Mario Rossi',
      'Cliente: +391234567890 · Prenotato via WhatsApp'
    );

    expect(result.success).toBe(false);
    expect(mockEventsGet).not.toHaveBeenCalled();
  });

  it('non conferma se la riverifica dice che l\'evento non e\' confermato', async () => {
    mockEventsInsert.mockResolvedValue({ data: { id: 'evt-123' } });
    mockEventsGet.mockResolvedValue({ data: { status: 'cancelled' } });

    const result = await bookAppointment(fakeCalendar, 
      '2026-07-25T14:00:00+02:00',
      '2026-07-25T15:00:00+02:00',
      'Taglio - Mario Rossi',
      'Cliente: +391234567890 · Prenotato via WhatsApp'
    );

    expect(result).toEqual({
      success: false,
      reason: expect.any(String),
    });
  });

  it('gestisce onestamente un errore tecnico durante la scrittura', async () => {
    mockEventsInsert.mockRejectedValue(new Error('quota exceeded'));

    const result = await bookAppointment(fakeCalendar, 
      '2026-07-25T14:00:00+02:00',
      '2026-07-25T15:00:00+02:00',
      'Taglio - Mario Rossi',
      'Cliente: +391234567890 · Prenotato via WhatsApp'
    );

    expect(result).toEqual({
      success: false,
      reason: expect.any(String),
    });
  });
});

describe('rescheduleAppointment', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('conferma il successo solo dopo aver riverificato il nuovo orario sul calendario', async () => {
    mockEventsPatch.mockResolvedValue({});
    mockEventsGet.mockResolvedValue({
      data: { status: 'confirmed', start: { dateTime: '2026-07-25T16:00:00+02:00' } },
    });

    const result = await rescheduleAppointment(fakeCalendar, 
      'evt-123',
      '2026-07-25T16:00:00+02:00',
      '2026-07-25T17:00:00+02:00'
    );

    expect(result).toEqual({ success: true });
    expect(mockEventsPatch).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'evt-123' })
    );
  });

  it('non conferma se la riverifica mostra un orario diverso da quello richiesto', async () => {
    mockEventsPatch.mockResolvedValue({});
    mockEventsGet.mockResolvedValue({
      data: { status: 'confirmed', start: { dateTime: '2026-07-25T14:00:00+02:00' } },
    });

    const result = await rescheduleAppointment(fakeCalendar, 
      'evt-123',
      '2026-07-25T16:00:00+02:00',
      '2026-07-25T17:00:00+02:00'
    );

    expect(result).toEqual({ success: false, reason: expect.any(String) });
  });

  it('non conferma se la riverifica dice che l\'evento non e\' confermato', async () => {
    mockEventsPatch.mockResolvedValue({});
    mockEventsGet.mockResolvedValue({
      data: { status: 'cancelled', start: { dateTime: '2026-07-25T16:00:00+02:00' } },
    });

    const result = await rescheduleAppointment(fakeCalendar, 
      'evt-123',
      '2026-07-25T16:00:00+02:00',
      '2026-07-25T17:00:00+02:00'
    );

    expect(result).toEqual({ success: false, reason: expect.any(String) });
  });

  it('gestisce onestamente un errore tecnico durante lo spostamento', async () => {
    mockEventsPatch.mockRejectedValue(new Error('quota exceeded'));

    const result = await rescheduleAppointment(fakeCalendar, 
      'evt-123',
      '2026-07-25T16:00:00+02:00',
      '2026-07-25T17:00:00+02:00'
    );

    expect(result).toEqual({ success: false, reason: expect.any(String) });
    expect(mockEventsGet).not.toHaveBeenCalled();
  });
});

describe('cancelAppointment', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('conferma il successo se la riverifica trova l\'evento cancellato', async () => {
    mockEventsDelete.mockResolvedValue({});
    mockEventsGet.mockResolvedValue({ data: { status: 'cancelled' } });

    const result = await cancelAppointment(fakeCalendar, 'evt-123');

    expect(result).toEqual({ success: true });
  });

  it('conferma il successo se la riverifica non trova piu\' l\'evento (lancia un errore)', async () => {
    mockEventsDelete.mockResolvedValue({});
    mockEventsGet.mockRejectedValue(new Error('Not Found'));

    const result = await cancelAppointment(fakeCalendar, 'evt-123');

    expect(result).toEqual({ success: true });
  });

  it('non conferma se la riverifica mostra l\'evento ancora confermato', async () => {
    mockEventsDelete.mockResolvedValue({});
    mockEventsGet.mockResolvedValue({ data: { status: 'confirmed' } });

    const result = await cancelAppointment(fakeCalendar, 'evt-123');

    expect(result).toEqual({ success: false, reason: expect.any(String) });
  });

  it('gestisce onestamente un errore tecnico durante la cancellazione', async () => {
    mockEventsDelete.mockRejectedValue(new Error('quota exceeded'));

    const result = await cancelAppointment(fakeCalendar, 'evt-123');

    expect(result).toEqual({ success: false, reason: expect.any(String) });
    expect(mockEventsGet).not.toHaveBeenCalled();
  });

  it('bug riprodotto: un evento gia\' cancellato a mano su Calendar (delete risponde 404) conta come successo, non come fallimento', async () => {
    mockEventsDelete.mockRejectedValue({ status: 404, message: 'Not Found' });
    mockEventsGet.mockRejectedValue({ status: 404, message: 'Not Found' });

    const result = await cancelAppointment(fakeCalendar, 'evt-123');

    expect(result).toEqual({ success: true });
  });

  it('bug riprodotto: un evento gia\' rimosso (delete risponde 410 Gone) conta anch\'esso come successo', async () => {
    mockEventsDelete.mockRejectedValue({ response: { status: 410 }, message: 'Gone' });
    mockEventsGet.mockRejectedValue({ status: 410, message: 'Gone' });

    const result = await cancelAppointment(fakeCalendar, 'evt-123');

    expect(result).toEqual({ success: true });
  });
});

// Data relativa a "oggi" (7 giorni avanti, poi il primo non chiuso tra i
// closed_weekdays di prova [1, 7] = lunedi e domenica), non una data
// scritta a mano: zonedTimeToUtcMillis calcola da solo l'offset UTC
// corretto per quella data specifica (CEST/CET). Sempre ben oltre
// minNoticeHours, cosi' il preavviso non interferisce con questi test.
function futureOpenDayKey(startOffsetDays: number, closedWeekdays: number[]): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + startOffsetDays);
  while (true) {
    const jsWeekday = date.getUTCDay();
    const isoWeekday = jsWeekday === 0 ? 7 : jsWeekday;
    if (!closedWeekdays.includes(isoWeekday)) break;
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return date.toISOString().slice(0, 10);
}

describe('checkDayAvailability', () => {
  const CLOSED_WEEKDAYS = [1, 7];
  // Un solo giorno aperto tutta la settimana (09:00-19:00, nessuna pausa),
  // Lun e Dom chiusi: equivalente della vecchia configurazione uniforme,
  // usato dalla maggior parte dei test qui sotto. I test dedicati a
  // piu' fasce/pausa nello stesso giorno costruiscono il loro weeklyHours.
  const WEEKLY_HOURS: WeeklyHours = {
    1: [],
    2: [{ start: '09:00', end: '19:00' }],
    3: [{ start: '09:00', end: '19:00' }],
    4: [{ start: '09:00', end: '19:00' }],
    5: [{ start: '09:00', end: '19:00' }],
    6: [{ start: '09:00', end: '19:00' }],
    7: [],
  };
  const BUSINESS: AvailabilityBusinessConfig = {
    weeklyHours: WEEKLY_HOURS,
    timezone: 'Europe/Rome',
    slotGranularityMinutes: 30,
    minNoticeHours: 5,
  };
  const SERVICE: AvailabilityService = { name: 'Taglio', durationMinutes: 30 };
  const DAY_KEY = futureOpenDayKey(7, CLOSED_WEEKDAYS);
  const DAY_START_UTC = new Date(zonedTimeToUtcMillis(DAY_KEY, '09:00:00', 'Europe/Rome')).toISOString();
  const DAY_END_UTC = new Date(zonedTimeToUtcMillis(DAY_KEY, '19:00:00', 'Europe/Rome')).toISOString();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('bug corretto: una giornata completamente piena restituisce hasAvailability false invece di uno slot a caso', async () => {
    mockFreebusyQuery.mockResolvedValue({
      data: { calendars: { primary: { busy: [{ start: DAY_START_UTC, end: DAY_END_UTC }] } } },
    });

    const result = await checkDayAvailability(fakeCalendar, DAY_KEY, SERVICE, BUSINESS);

    expect(result).toEqual({ hasAvailability: false, freeSlots: [] });
  });

  it('restituisce lo slot libero rimasto quando la giornata e occupata fino a poco dalla chiusura', async () => {
    const busyUntilUtc = new Date(zonedTimeToUtcMillis(DAY_KEY, '18:30:00', 'Europe/Rome')).toISOString();
    mockFreebusyQuery.mockResolvedValue({
      data: { calendars: { primary: { busy: [{ start: DAY_START_UTC, end: busyUntilUtc }] } } },
    });

    const result = await checkDayAvailability(fakeCalendar, DAY_KEY, SERVICE, BUSINESS);

    expect(result).toEqual({ hasAvailability: true, freeSlots: [busyUntilUtc] });
  });

  it('limita gli slot liberi restituiti a un massimo di 5 per default (il caso del motore AI)', async () => {
    mockFreebusyQuery.mockResolvedValue({ data: { calendars: { primary: { busy: [] } } } });

    const result = await checkDayAvailability(fakeCalendar, DAY_KEY, SERVICE, BUSINESS);

    expect(result.hasAvailability).toBe(true);
    expect(result.freeSlots).toHaveLength(5);
  });

  it('bug corretto: con un tetto esplicito piu alto restituisce tutti gli slot della giornata, mattina e pomeriggio, non solo i primi 5 della mattina', async () => {
    // Salone 09:00-19:00, servizio da 30 minuti, nessuna pausa: 20 slot
    // possibili in totale. La schermata "Agenda del giorno" della
    // prenotazione a bottoni passa Number.POSITIVE_INFINITY per vederli
    // tutti (vedi app/account/prenota/actions.ts).
    mockFreebusyQuery.mockResolvedValue({ data: { calendars: { primary: { busy: [] } } } });

    const result = await checkDayAvailability(
      fakeCalendar,
      DAY_KEY,
      SERVICE,
      BUSINESS,
      Number.POSITIVE_INFINITY
    );

    expect(result.freeSlots).toHaveLength(20);
    // L'ultimo slot pomeridiano (18:30-19:00) deve essere incluso, non
    // solo quelli della mattina.
    const lastSlotUtc = new Date(zonedTimeToUtcMillis(DAY_KEY, '18:30:00', 'Europe/Rome')).toISOString();
    expect(result.freeSlots).toContain(lastSlotUtc);
  });

  it('bug corretto: con un tetto esplicito piu alto esclude comunque la pausa pranzo dagli slot restituiti', async () => {
    mockFreebusyQuery.mockResolvedValue({ data: { calendars: { primary: { busy: [] } } } });
    const dayWithBreak = getIsoWeekday(DAY_KEY);
    const businessWithBreak: AvailabilityBusinessConfig = {
      ...BUSINESS,
      weeklyHours: {
        ...WEEKLY_HOURS,
        [dayWithBreak]: [
          { start: '09:00', end: '13:00' },
          { start: '15:00', end: '19:00' },
        ],
      },
    };

    const result = await checkDayAvailability(
      fakeCalendar,
      DAY_KEY,
      SERVICE,
      businessWithBreak,
      Number.POSITIVE_INFINITY
    );

    const duringBreak = new Date(zonedTimeToUtcMillis(DAY_KEY, '13:30:00', 'Europe/Rome')).toISOString();
    expect(result.freeSlots).not.toContain(duringBreak);
    // 09:00-13:00 (8 slot) + 15:00-19:00 (8 slot) = 16, non 20: la pausa
    // toglie esattamente i 4 slot da mezz'ora che ci sarebbero altrimenti
    // stati tra le 13:00 e le 15:00.
    expect(result.freeSlots).toHaveLength(16);
  });

  it('un giorno con un-unica fascia piu corta (es. il sabato) restituisce solo gli slot di quella fascia', async () => {
    mockFreebusyQuery.mockResolvedValue({ data: { calendars: { primary: { busy: [] } } } });
    const saturdayBusiness: AvailabilityBusinessConfig = {
      ...BUSINESS,
      weeklyHours: { ...WEEKLY_HOURS, 6: [{ start: '08:00', end: '13:30' }] },
    };
    const saturdayKey = futureOpenDayKey(0, [1, 2, 3, 4, 5, 7]); // il prossimo sabato

    const result = await checkDayAvailability(
      fakeCalendar,
      saturdayKey,
      SERVICE,
      saturdayBusiness,
      Number.POSITIVE_INFINITY
    );

    // 08:00-13:30, servizio da 30 minuti: 11 slot (08:00, 08:30, ..., 13:00).
    expect(result.freeSlots).toHaveLength(11);
    const firstSlot = new Date(zonedTimeToUtcMillis(saturdayKey, '08:00:00', 'Europe/Rome')).toISOString();
    const lastSlot = new Date(zonedTimeToUtcMillis(saturdayKey, '13:00:00', 'Europe/Rome')).toISOString();
    expect(result.freeSlots[0]).toBe(firstSlot);
    expect(result.freeSlots[result.freeSlots.length - 1]).toBe(lastSlot);
  });

  it('bug che avrebbe potuto riprodursi: la griglia della seconda fascia riparte dal suo orario di apertura, non da un-unica griglia globale sfasata dalla prima', async () => {
    // Prima fascia che NON si divide esattamente per la granularita' a
    // partire da un orario "rotondo" (09:07-13:00, ogni 30 minuti: 09:07,
    // 09:37, ...) — se la seconda fascia (15:00-16:00) riusasse la stessa
    // griglia globale invece di ripartire da 15:00, il primo slot
    // pomeridiano potrebbe non cadere esattamente sull-apertura.
    mockFreebusyQuery.mockResolvedValue({ data: { calendars: { primary: { busy: [] } } } });
    const dayWithOddWindow = getIsoWeekday(DAY_KEY);
    const business: AvailabilityBusinessConfig = {
      ...BUSINESS,
      weeklyHours: {
        ...WEEKLY_HOURS,
        [dayWithOddWindow]: [
          { start: '09:07', end: '10:00' },
          { start: '15:00', end: '16:00' },
        ],
      },
    };

    const result = await checkDayAvailability(fakeCalendar, DAY_KEY, SERVICE, business, Number.POSITIVE_INFINITY);

    const fifteenOClock = new Date(zonedTimeToUtcMillis(DAY_KEY, '15:00:00', 'Europe/Rome')).toISOString();
    expect(result.freeSlots).toContain(fifteenOClock);
  });

  it('un giorno di chiusura settimanale restituisce hasAvailability false senza nemmeno interrogare il calendario', async () => {
    // 2026-07-26 e' una domenica (giorno 7 nei closed_weekdays di prova).
    const result = await checkDayAvailability(fakeCalendar, '2026-07-26', SERVICE, BUSINESS);

    expect(result).toEqual({ hasAvailability: false, freeSlots: [] });
    expect(mockFreebusyQuery).not.toHaveBeenCalled();
  });

  it('bug corretto: un appuntamento esistente che finisce fuori griglia lascia un buco reale che ora viene proposto', async () => {
    // Appuntamento da 45 minuti alle 9:00 (occupa 9:00-9:45), griglia ogni
    // 30 minuti, servizio richiesto da 30 minuti: la sola griglia
    // proporrebbe 9:00 (occupato), 9:30 (si sovrapporrebbe, 9:30-10:00
    // cade dentro l'appuntamento) e poi 10:00 - saltando le 9:45, un
    // orario libero e valido perche' l'appuntamento e' finito. Candidato
    // extra = istante di fine dell'appuntamento esistente (9:45), unito
    // alla griglia normale.
    const startUtc = new Date(zonedTimeToUtcMillis(DAY_KEY, '09:00:00', 'Europe/Rome')).toISOString();
    const endUtc = new Date(zonedTimeToUtcMillis(DAY_KEY, '09:45:00', 'Europe/Rome')).toISOString();
    mockFreebusyQuery.mockResolvedValue({
      data: { calendars: { primary: { busy: [{ start: startUtc, end: endUtc }] } } },
    });

    const result = await checkDayAvailability(fakeCalendar, DAY_KEY, SERVICE, BUSINESS);

    const nineFifteen = new Date(zonedTimeToUtcMillis(DAY_KEY, '09:15:00', 'Europe/Rome')).toISOString();
    const nineThirty = new Date(zonedTimeToUtcMillis(DAY_KEY, '09:30:00', 'Europe/Rome')).toISOString();
    const tenOClock = new Date(zonedTimeToUtcMillis(DAY_KEY, '10:00:00', 'Europe/Rome')).toISOString();
    const tenThirty = new Date(zonedTimeToUtcMillis(DAY_KEY, '10:30:00', 'Europe/Rome')).toISOString();

    expect(result.freeSlots).not.toContain(startUtc);
    expect(result.freeSlots).not.toContain(nineThirty);
    expect(result.freeSlots).not.toContain(nineFifteen);
    expect(result.freeSlots.slice(0, 3)).toEqual([endUtc, tenOClock, tenThirty]);
  });

  it('bug corretto: se l-appuntamento esistente finisce esattamente su un orario di griglia, non compare duplicato', async () => {
    // Appuntamento da 30 minuti alle 9:00 (occupa 9:00-9:30): l'istante di
    // fine (9:30) coincide con un candidato di griglia gia' presente, non
    // deve comparire due volte nel risultato.
    const startUtc = new Date(zonedTimeToUtcMillis(DAY_KEY, '09:00:00', 'Europe/Rome')).toISOString();
    const endUtc = new Date(zonedTimeToUtcMillis(DAY_KEY, '09:30:00', 'Europe/Rome')).toISOString();
    mockFreebusyQuery.mockResolvedValue({
      data: { calendars: { primary: { busy: [{ start: startUtc, end: endUtc }] } } },
    });

    const result = await checkDayAvailability(fakeCalendar, DAY_KEY, SERVICE, BUSINESS);

    expect(result.freeSlots.filter((slot) => slot === endUtc)).toHaveLength(1);
  });
});

describe('getDaySchedule', () => {
  const CLOSED_WEEKDAYS = [1, 7];
  const WEEKLY_HOURS: WeeklyHours = {
    1: [],
    2: [{ start: '09:00', end: '19:00' }],
    3: [{ start: '09:00', end: '19:00' }],
    4: [{ start: '09:00', end: '19:00' }],
    5: [{ start: '09:00', end: '19:00' }],
    6: [{ start: '09:00', end: '19:00' }],
    7: [],
  };
  const BUSINESS: AvailabilityBusinessConfig = {
    weeklyHours: WEEKLY_HOURS,
    timezone: 'Europe/Rome',
    slotGranularityMinutes: 30,
    minNoticeHours: 5,
  };
  const SERVICE: AvailabilityService = { name: 'Taglio', durationMinutes: 30 };
  const DAY_KEY = futureOpenDayKey(7, CLOSED_WEEKDAYS);
  const DAY_START_UTC = new Date(zonedTimeToUtcMillis(DAY_KEY, '09:00:00', 'Europe/Rome')).toISOString();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce ogni slot della giornata, non solo i liberi, ciascuno con il proprio esito', async () => {
    const busyUntilUtc = new Date(zonedTimeToUtcMillis(DAY_KEY, '09:30:00', 'Europe/Rome')).toISOString();
    mockFreebusyQuery.mockResolvedValue({
      data: { calendars: { primary: { busy: [{ start: DAY_START_UTC, end: busyUntilUtc }] } } },
    });

    const result = await getDaySchedule(fakeCalendar, DAY_KEY, SERVICE, BUSINESS);

    // 09:00-19:00, servizio da 30 minuti: 20 slot in totale, di cui il primo
    // occupato (09:00-09:30) e tutti gli altri liberi.
    expect(result).toHaveLength(20);
    expect(result[0]).toEqual({ time: DAY_START_UTC, available: false });
    expect(result[1]).toEqual({ time: busyUntilUtc, available: true });
    expect(result.filter((s) => !s.available)).toHaveLength(1);
  });

  it('una giornata completamente piena restituisce comunque tutti gli slot, tutti occupati', async () => {
    const dayEndUtc = new Date(zonedTimeToUtcMillis(DAY_KEY, '19:00:00', 'Europe/Rome')).toISOString();
    mockFreebusyQuery.mockResolvedValue({
      data: { calendars: { primary: { busy: [{ start: DAY_START_UTC, end: dayEndUtc }] } } },
    });

    const result = await getDaySchedule(fakeCalendar, DAY_KEY, SERVICE, BUSINESS);

    expect(result).toHaveLength(20);
    expect(result.every((s) => !s.available)).toBe(true);
  });

  it('un giorno di chiusura settimanale restituisce un array vuoto senza interrogare il calendario', async () => {
    const result = await getDaySchedule(fakeCalendar, '2026-07-26', SERVICE, BUSINESS);

    expect(result).toEqual([]);
    expect(mockFreebusyQuery).not.toHaveBeenCalled();
  });

  it('esclude dalla griglia gli slot troppo vicini per il preavviso minimo, come checkDayAvailability', async () => {
    mockFreebusyQuery.mockResolvedValue({ data: { calendars: { primary: { busy: [] } } } });
    const today = futureOpenDayKey(0, CLOSED_WEEKDAYS);

    const result = await getDaySchedule(fakeCalendar, today, SERVICE, BUSINESS);

    // Con 5 ore di preavviso minimo, nessuno slot restituito (libero o
    // occupato che sia) puo' cadere entro le prossime 5 ore da adesso.
    const earliestBookable = Date.now() + BUSINESS.minNoticeHours * 3_600_000;
    for (const slot of result) {
      expect(new Date(slot.time).getTime()).toBeGreaterThanOrEqual(earliestBookable);
    }
  });
});

// Mese ben avanti nel futuro (mai quello corrente): evita che il
// preavviso minimo o giorni gia' passati del mese interferiscano con
// questi test, esattamente come futureOpenDayKey fa per un singolo
// giorno sopra.
function futureMonthKey(monthsAhead: number): string {
  const date = new Date();
  date.setUTCMonth(date.getUTCMonth() + monthsAhead, 1);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function daysInMonthKey(monthKey: string): number {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Trova il numero di giorno del primo giorno del mese che cade sul
// giorno della settimana richiesto (1=lunedi..7=domenica) — mai scritto
// a mano, MONTH_KEY cambia a ogni run in base alla data reale.
function firstDayNumberOnWeekday(monthKey: string, isoWeekdayTarget: number): number {
  const [year, month] = monthKey.split('-').map(Number);
  const total = daysInMonthKey(monthKey);
  for (let d = 1; d <= total; d += 1) {
    const jsWeekday = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
    const isoWeekday = jsWeekday === 0 ? 7 : jsWeekday;
    if (isoWeekday === isoWeekdayTarget) return d;
  }
  throw new Error(`Nessun giorno con weekday ${isoWeekdayTarget} in ${monthKey}`);
}

describe('checkMonthAvailability', () => {
  const SERVICE: AvailabilityService = { name: 'Taglio', durationMinutes: 30 };
  const OPEN_ALL_WEEK: WeeklyHours = {
    1: [{ start: '09:00', end: '19:00' }],
    2: [{ start: '09:00', end: '19:00' }],
    3: [{ start: '09:00', end: '19:00' }],
    4: [{ start: '09:00', end: '19:00' }],
    5: [{ start: '09:00', end: '19:00' }],
    6: [{ start: '09:00', end: '19:00' }],
    7: [{ start: '09:00', end: '19:00' }],
  };
  const BUSINESS: AvailabilityBusinessConfig = {
    weeklyHours: OPEN_ALL_WEEK,
    timezone: 'Europe/Rome',
    slotGranularityMinutes: 30,
    minNoticeHours: 0,
  };
  const MONTH_KEY = futureMonthKey(3);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('fa una sola chiamata freebusy per l-intero mese, non una per giorno', async () => {
    mockFreebusyQuery.mockResolvedValue({ data: { calendars: { primary: { busy: [] } } } });

    await checkMonthAvailability(fakeCalendar, MONTH_KEY, `${MONTH_KEY}-01`, SERVICE, BUSINESS);

    expect(mockFreebusyQuery).toHaveBeenCalledTimes(1);
  });

  it('un mese completamente libero restituisce tutti i suoi giorni come disponibili', async () => {
    mockFreebusyQuery.mockResolvedValue({ data: { calendars: { primary: { busy: [] } } } });

    const result = await checkMonthAvailability(fakeCalendar, MONTH_KEY, `${MONTH_KEY}-01`, SERVICE, BUSINESS);

    expect(result.size).toBe(daysInMonthKey(MONTH_KEY));
  });

  it('un giorno completamente occupato non compare tra i giorni disponibili, un giorno vicino libero si', async () => {
    const busyDayKey = `${MONTH_KEY}-10`;
    const busyStart = new Date(zonedTimeToUtcMillis(busyDayKey, '09:00:00', 'Europe/Rome')).toISOString();
    const busyEnd = new Date(zonedTimeToUtcMillis(busyDayKey, '19:00:00', 'Europe/Rome')).toISOString();
    mockFreebusyQuery.mockResolvedValue({
      data: { calendars: { primary: { busy: [{ start: busyStart, end: busyEnd }] } } },
    });

    const result = await checkMonthAvailability(fakeCalendar, MONTH_KEY, `${MONTH_KEY}-01`, SERVICE, BUSINESS);

    expect(result.has(busyDayKey)).toBe(false);
    expect(result.has(`${MONTH_KEY}-11`)).toBe(true);
  });

  it('un giorno di chiusura fissa non compare mai tra i giorni disponibili, anche a calendario libero', async () => {
    mockFreebusyQuery.mockResolvedValue({ data: { calendars: { primary: { busy: [] } } } });
    const closedMondayBusiness: AvailabilityBusinessConfig = {
      ...BUSINESS,
      weeklyHours: { ...OPEN_ALL_WEEK, 1: [] },
    };
    const mondayKey = `${MONTH_KEY}-${String(firstDayNumberOnWeekday(MONTH_KEY, 1)).padStart(2, '0')}`;

    const result = await checkMonthAvailability(
      fakeCalendar,
      MONTH_KEY,
      `${MONTH_KEY}-01`,
      SERVICE,
      closedMondayBusiness
    );

    expect(result.has(mondayKey)).toBe(false);
  });

  it('ignora i giorni precedenti a fromDayKey (es. gia passati questo mese)', async () => {
    mockFreebusyQuery.mockResolvedValue({ data: { calendars: { primary: { busy: [] } } } });

    const result = await checkMonthAvailability(fakeCalendar, MONTH_KEY, `${MONTH_KEY}-15`, SERVICE, BUSINESS);

    expect(result.has(`${MONTH_KEY}-10`)).toBe(false);
    expect(result.has(`${MONTH_KEY}-20`)).toBe(true);
  });

  it('un mese interamente chiuso non interroga nemmeno il calendario e restituisce un insieme vuoto', async () => {
    const allClosedBusiness: AvailabilityBusinessConfig = {
      ...BUSINESS,
      weeklyHours: { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] },
    };

    const result = await checkMonthAvailability(
      fakeCalendar,
      MONTH_KEY,
      `${MONTH_KEY}-01`,
      SERVICE,
      allClosedBusiness
    );

    expect(result.size).toBe(0);
    expect(mockFreebusyQuery).not.toHaveBeenCalled();
  });
});
