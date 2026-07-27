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
  getOAuthClient: jest.fn(() => ({ setCredentials: jest.fn() })),
}));

import {
  bookAppointment,
  cancelAppointment,
  checkAvailability,
  checkCalendarConnection,
  rescheduleAppointment,
} from '@/lib/calendar';

describe('checkCalendarConnection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce true se la lettura del calendario riesce (credenziali OAuth valide)', async () => {
    mockCalendarsGet.mockResolvedValue({ data: { id: 'primary' } });

    const result = await checkCalendarConnection();

    expect(result).toBe(true);
  });

  it('bug che deve restare corretto: restituisce false se il refresh token e revocato o scaduto, non solo se manca la env var', async () => {
    mockCalendarsGet.mockRejectedValue(new Error('invalid_grant'));

    const result = await checkCalendarConnection();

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

    const result = await checkAvailability('2026-07-26T12:00:00+02:00', '2026-07-26T12:30:00+02:00');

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

    const result = await checkAvailability('2026-07-26T12:00:00+02:00', '2026-07-26T12:30:00+02:00');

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

    const result = await checkAvailability('2026-07-26T12:00:00+02:00', '2026-07-26T12:30:00+02:00');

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

    const result = await checkAvailability('2026-07-26T12:00:00+02:00', '2026-07-26T12:30:00+02:00');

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

    const result = await checkAvailability('2026-07-26T12:00:00+02:00', '2026-07-26T12:30:00+02:00');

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

    const result = await bookAppointment(
      '2026-07-25T14:00:00+02:00',
      '2026-07-25T15:00:00+02:00',
      'Taglio - Mario Rossi'
    );

    expect(result).toEqual({ success: true, eventId: 'evt-123' });
    expect(mockEventsGet).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'evt-123' })
    );
  });

  it('non conferma se Google Calendar non restituisce un id evento', async () => {
    mockEventsInsert.mockResolvedValue({ data: {} });

    const result = await bookAppointment(
      '2026-07-25T14:00:00+02:00',
      '2026-07-25T15:00:00+02:00',
      'Taglio - Mario Rossi'
    );

    expect(result.success).toBe(false);
    expect(mockEventsGet).not.toHaveBeenCalled();
  });

  it('non conferma se la riverifica dice che l\'evento non e\' confermato', async () => {
    mockEventsInsert.mockResolvedValue({ data: { id: 'evt-123' } });
    mockEventsGet.mockResolvedValue({ data: { status: 'cancelled' } });

    const result = await bookAppointment(
      '2026-07-25T14:00:00+02:00',
      '2026-07-25T15:00:00+02:00',
      'Taglio - Mario Rossi'
    );

    expect(result).toEqual({
      success: false,
      reason: expect.any(String),
    });
  });

  it('gestisce onestamente un errore tecnico durante la scrittura', async () => {
    mockEventsInsert.mockRejectedValue(new Error('quota exceeded'));

    const result = await bookAppointment(
      '2026-07-25T14:00:00+02:00',
      '2026-07-25T15:00:00+02:00',
      'Taglio - Mario Rossi'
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

    const result = await rescheduleAppointment(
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

    const result = await rescheduleAppointment(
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

    const result = await rescheduleAppointment(
      'evt-123',
      '2026-07-25T16:00:00+02:00',
      '2026-07-25T17:00:00+02:00'
    );

    expect(result).toEqual({ success: false, reason: expect.any(String) });
  });

  it('gestisce onestamente un errore tecnico durante lo spostamento', async () => {
    mockEventsPatch.mockRejectedValue(new Error('quota exceeded'));

    const result = await rescheduleAppointment(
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

    const result = await cancelAppointment('evt-123');

    expect(result).toEqual({ success: true });
  });

  it('conferma il successo se la riverifica non trova piu\' l\'evento (lancia un errore)', async () => {
    mockEventsDelete.mockResolvedValue({});
    mockEventsGet.mockRejectedValue(new Error('Not Found'));

    const result = await cancelAppointment('evt-123');

    expect(result).toEqual({ success: true });
  });

  it('non conferma se la riverifica mostra l\'evento ancora confermato', async () => {
    mockEventsDelete.mockResolvedValue({});
    mockEventsGet.mockResolvedValue({ data: { status: 'confirmed' } });

    const result = await cancelAppointment('evt-123');

    expect(result).toEqual({ success: false, reason: expect.any(String) });
  });

  it('gestisce onestamente un errore tecnico durante la cancellazione', async () => {
    mockEventsDelete.mockRejectedValue(new Error('quota exceeded'));

    const result = await cancelAppointment('evt-123');

    expect(result).toEqual({ success: false, reason: expect.any(String) });
    expect(mockEventsGet).not.toHaveBeenCalled();
  });
});
