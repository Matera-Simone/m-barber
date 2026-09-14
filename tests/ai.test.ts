// jest.mock viene "hoistato" sopra qualunque const dichiarata prima di lui
// nello stesso file: i mock vanno quindi creati dentro la factory e
// recuperati dopo con jest.requireMock, non referenziati da variabili
// esterne (altrimenti e' un ReferenceError da temporal dead zone).
jest.mock('@google/genai', () => {
  const mockSendMessage = jest.fn();
  const mockGetHistory = jest.fn();
  const mockChatsCreate = jest.fn(() => ({
    sendMessage: mockSendMessage,
    getHistory: mockGetHistory,
  }));
  return {
    GoogleGenAI: jest.fn().mockImplementation(() => ({
      chats: { create: mockChatsCreate },
    })),
    Type: { OBJECT: 'OBJECT', STRING: 'STRING' },
    __mocks: { mockSendMessage, mockGetHistory, mockChatsCreate },
  };
});

jest.mock('@/lib/calendar', () => {
  const mockCheckAvailability = jest.fn();
  const mockBookAppointment = jest.fn();
  const mockRescheduleAppointment = jest.fn();
  const mockCancelAppointment = jest.fn();
  // checkDayAvailability e' mockata (il suo comportamento reale — griglia,
  // preavviso, pausa pranzo, giorni di chiusura, limite di 5 slot — ha
  // ora i suoi test dedicati in tests/calendar.test.ts, dove chiama
  // davvero checkAvailability sottostante): qui verifichiamo solo che
  // askReceptionist la richiami con gli argomenti giusti e ne inoltri
  // l'esito, non che il calcolo sia corretto.
  const mockCheckDayAvailability = jest.fn();
  // intervalsOverlap/hasEnoughNotice/addMinutesIso restano l'implementazione
  // reale (pura, nessuna chiamata di rete): sono usate da lib/ai.ts per
  // calcolare il preavviso minimo e l'orario di fine, e mockarle
  // romperebbe proprio la logica che questi test verificano.
  // isWithinAnyWindow (la sovrapposizione con le fasce orarie, ex
  // overlapsBreak) vive ora in lib/weeklyHours.ts, non qui: non serve
  // mockarla, e' pura e mai mockata in questo file.
  const { intervalsOverlap, hasEnoughNotice, addMinutesIso } = jest.requireActual('@/lib/calendar');
  return {
    checkAvailability: mockCheckAvailability,
    bookAppointment: mockBookAppointment,
    rescheduleAppointment: mockRescheduleAppointment,
    cancelAppointment: mockCancelAppointment,
    checkDayAvailability: mockCheckDayAvailability,
    // Solo un segnaposto opaco: askReceptionist lo costruisce una volta
    // per turno e lo inoltra alle funzioni sopra, che qui sono comunque
    // mockate — nessun test dipende dalla sua identita' reale.
    buildCalendarClient: jest.fn(() => 'fake-calendar-client'),
    intervalsOverlap,
    hasEnoughNotice,
    addMinutesIso,
    __mocks: {
      mockCheckAvailability,
      mockBookAppointment,
      mockRescheduleAppointment,
      mockCancelAppointment,
      mockCheckDayAvailability,
    },
  };
});

jest.mock('@/lib/appointmentEvents', () => {
  const mockLogAppointmentEvent = jest.fn().mockResolvedValue(undefined);
  return {
    logAppointmentEvent: mockLogAppointmentEvent,
    __mocks: { mockLogAppointmentEvent },
  };
});

jest.mock('@/lib/googleAuth', () => {
  const mockGetAuthenticatedGoogleClient = jest.fn().mockResolvedValue({
    client: 'fake-oauth-client',
  });
  return {
    getAuthenticatedGoogleClient: mockGetAuthenticatedGoogleClient,
    __mocks: { mockGetAuthenticatedGoogleClient },
  };
});

jest.mock('@/lib/whatsapp', () => {
  // notifyOwner e' mockata (il suo comportamento reale — il cancello
  // NOTIFY_OWNER_ENABLED, il log quando disattivo, la propagazione
  // dell'errore di invio — ha ora i suoi test dedicati in
  // tests/whatsapp.test.ts): qui verifichiamo solo che askReceptionist la
  // richiami con il salone e il messaggio giusti, non il suo cancello
  // interno. lib/ai.ts non importa piu' sendWhatsAppMessage direttamente.
  const mockNotifyOwner = jest.fn();
  return {
    notifyOwner: mockNotifyOwner,
    __mocks: { mockNotifyOwner },
  };
});

jest.mock('@/lib/webPush', () => {
  // notifyOwnerPush/broadcastFreedSlot sono mockate allo stesso modo di
  // notifyOwner sopra: il loro comportamento reale (invio web-push,
  // rimozione iscrizioni scadute, gate sul preavviso minimo) ha i suoi
  // test dedicati in tests/webPush.test.ts.
  const mockNotifyOwnerPush = jest.fn();
  const mockBroadcastFreedSlot = jest.fn();
  return {
    notifyOwnerPush: mockNotifyOwnerPush,
    broadcastFreedSlot: mockBroadcastFreedSlot,
    __mocks: { mockNotifyOwnerPush, mockBroadcastFreedSlot },
  };
});

jest.mock('@/lib/supabase', () => {
  // businesses: .select(...).limit(1).maybeSingle()
  const mockBusinessMaybeSingle = jest.fn();
  const mockBusinessLimit = jest.fn(() => ({ maybeSingle: mockBusinessMaybeSingle }));
  const mockBusinessSelect = jest.fn(() => ({ limit: mockBusinessLimit }));
  // businesses: .update(...).eq('id', id) — usata solo per persistere la
  // cache del token OAuth Google quando avviene un vero refresh.
  const mockBusinessUpdateEq = jest.fn();
  const mockBusinessUpdate = jest.fn(() => ({ eq: mockBusinessUpdateEq }));

  // services: .select(...).eq('business_id', id) risolve direttamente
  const mockServicesEq = jest.fn();
  const mockServicesSelect = jest.fn(() => ({ eq: mockServicesEq }));

  // conversation_sessions: .select('history').eq('phone_number', p).maybeSingle() / .upsert(...)
  const mockSessionMaybeSingle = jest.fn();
  const mockSessionEq = jest.fn(() => ({ maybeSingle: mockSessionMaybeSingle }));
  const mockSessionSelect = jest.fn(() => ({ eq: mockSessionEq }));
  const mockUpsert = jest.fn();
  const mockSessionDeleteEq = jest.fn();
  const mockSessionDelete = jest.fn(() => ({ eq: mockSessionDeleteEq }));

  // appointments: .insert(...) / .select(...).eq().eq().gt().order() / .update(...).eq()
  const mockAppointmentsInsert = jest.fn();
  const mockAppointmentsOrder = jest.fn();
  const mockAppointmentsGt = jest.fn(() => ({ order: mockAppointmentsOrder }));
  const mockAppointmentsEqStatus = jest.fn(() => ({ gt: mockAppointmentsGt }));
  const mockAppointmentsEqPhone = jest.fn(() => ({ eq: mockAppointmentsEqStatus }));
  const mockAppointmentsSelect = jest.fn(() => ({ eq: mockAppointmentsEqPhone }));
  const mockAppointmentsUpdateEq = jest.fn();
  const mockAppointmentsUpdate = jest.fn(() => ({ eq: mockAppointmentsUpdateEq }));

  // clients: .select('name').eq('phone_number', p).maybeSingle() / .upsert(...)
  const mockClientsMaybeSingle = jest.fn();
  const mockClientsEq = jest.fn(() => ({ maybeSingle: mockClientsMaybeSingle }));
  const mockClientsSelect = jest.fn(() => ({ eq: mockClientsEq }));
  const mockClientsUpsert = jest.fn();

  const mockFrom = jest.fn((table: string) => {
    if (table === 'businesses') return { select: mockBusinessSelect, update: mockBusinessUpdate };
    if (table === 'services') return { select: mockServicesSelect };
    if (table === 'appointments') {
      return {
        insert: mockAppointmentsInsert,
        select: mockAppointmentsSelect,
        update: mockAppointmentsUpdate,
      };
    }
    if (table === 'clients') {
      return { select: mockClientsSelect, upsert: mockClientsUpsert };
    }
    return { select: mockSessionSelect, upsert: mockUpsert, delete: mockSessionDelete };
  });

  return {
    supabase: { from: mockFrom },
    __mocks: {
      mockFrom,
      mockBusinessSelect,
      mockBusinessLimit,
      mockBusinessMaybeSingle,
      mockBusinessUpdate,
      mockBusinessUpdateEq,
      mockServicesSelect,
      mockServicesEq,
      mockSessionSelect,
      mockSessionEq,
      mockSessionMaybeSingle,
      mockUpsert,
      mockSessionDelete,
      mockSessionDeleteEq,
      mockAppointmentsInsert,
      mockAppointmentsOrder,
      mockAppointmentsGt,
      mockAppointmentsEqStatus,
      mockAppointmentsEqPhone,
      mockAppointmentsUpdateEq,
      mockAppointmentsUpdate,
      mockClientsMaybeSingle,
      mockClientsEq,
      mockClientsSelect,
      mockClientsUpsert,
    },
  };
});

import { askReceptionist, deleteConversationSession, getVisibleHistory } from '@/lib/ai';
import { formatOwnerDateTime, zonedTimeToUtcMillis } from '@/lib/dateFormat';

const { mockSendMessage, mockGetHistory, mockChatsCreate } =
  jest.requireMock('@google/genai').__mocks;
const {
  mockCheckAvailability,
  mockBookAppointment,
  mockRescheduleAppointment,
  mockCancelAppointment,
  mockCheckDayAvailability,
} = jest.requireMock('@/lib/calendar').__mocks;
const { mockNotifyOwner } = jest.requireMock('@/lib/whatsapp').__mocks;
const { mockNotifyOwnerPush, mockBroadcastFreedSlot } = jest.requireMock('@/lib/webPush').__mocks;
const { mockLogAppointmentEvent } = jest.requireMock('@/lib/appointmentEvents').__mocks;
const { mockGetAuthenticatedGoogleClient } = jest.requireMock('@/lib/googleAuth').__mocks;
const {
  mockFrom,
  mockBusinessMaybeSingle,
  mockBusinessUpdate,
  mockBusinessUpdateEq,
  mockServicesEq,
  mockSessionMaybeSingle,
  mockUpsert,
  mockSessionDelete,
  mockSessionDeleteEq,
  mockAppointmentsInsert,
  mockAppointmentsOrder,
  mockAppointmentsUpdateEq,
  mockClientsMaybeSingle,
  mockClientsUpsert,
} = jest.requireMock('@/lib/supabase').__mocks;

// Nel nuovo SDK (@google/genai) `text` e `functionCalls` sono proprieta
// dirette della risposta (getter sull'oggetto reale), non metodi come nel
// vecchio @google/generative-ai.
function fakeResponse(text: string, functionCalls: Array<{ name: string; args: unknown }> = []) {
  return {
    text,
    functionCalls: functionCalls.length ? functionCalls : undefined,
  };
}

// Stessa aritmetica di addMinutesIso in lib/ai.ts, per calcolare l'orario
// di fine atteso senza duplicare la costante nei singoli test.
function expectedEnd(startIso: string, minutes: number): string {
  return new Date(new Date(startIso).getTime() + minutes * 60_000).toISOString();
}

// Una data fissa scritta a mano scade non appena il calendario reale la
// raggiunge (bug riprodotto: due test di check_day_availability sono
// diventati falsi negativi da soli quando "oggi" e' arrivato a coincidere
// con la data hardcoded). startOffsetDays tiene il giorno scelto ben oltre
// min_notice_hours a prescindere da quando girano i test; si avanza di un
// giorno alla volta finche' non se ne trova uno non chiuso, stessa
// aritmetica isoWeekday di lib/ai.ts (getUTCDay(), domenica 0 -> 7).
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

// Mar-Sab aperti 09:00-19:00 senza pausa, Lun e Dom chiusi: equivalente
// della vecchia configurazione uniforme (opens_at/closes_at/closed_weekdays),
// espressa come weekly_hours. I test dedicati alla pausa pranzo sovrascrivono
// i singoli giorni che gli servono.
const DEFAULT_WEEKLY_HOURS_ROW = {
  '1': [],
  '2': [['09:00', '19:00']],
  '3': [['09:00', '19:00']],
  '4': [['09:00', '19:00']],
  '5': [['09:00', '19:00']],
  '6': [['09:00', '19:00']],
  '7': [],
};
const DEFAULT_BUSINESS_ROW = {
  id: 'biz-1',
  name: 'Barbiere di prova',
  weekly_hours: DEFAULT_WEEKLY_HOURS_ROW,
  timezone: 'Europe/Rome',
  slot_granularity_minutes: 30,
  owner_phone_number: '+390000000000',
  min_notice_hours: 5,
};

const DEFAULT_SERVICE_ROWS = [
  { name: 'Taglio', duration_minutes: 30, price_euros: 13 },
  { name: 'Barba', duration_minutes: 30, price_euros: 10 },
  { name: 'Taglio e barba', duration_minutes: 60, price_euros: 20 },
];

// Costruisce la riga di conversation_sessions con una proposta in sospeso
// gia' esistente (come se fosse stata impostata da un check_availability
// in un turno precedente), per i test sul guardrail di conferma.
function sessionWithPendingProposal(
  service: string,
  start: string,
  ageMinutes = 0,
  appointmentRef?: string
) {
  const proposedAt = new Date(Date.now() - ageMinutes * 60_000).toISOString();
  return {
    data: {
      history: [],
      pending_proposal: {
        service,
        start,
        proposedAt,
        ...(appointmentRef ? { appointmentRef } : {}),
      },
    },
    error: null,
  };
}

// Per cancel_appointment la proposta in sospeso ha sempre appointmentRef
// uguale all'id dell'appuntamento stesso (non c'e' un "nuovo orario"
// separato in una cancellazione) — helper dedicato per non ripetere il
// valore ovunque.
function sessionWithPendingCancelProposal(
  service: string,
  start: string,
  id: string,
  ageMinutes = 0
) {
  return sessionWithPendingProposal(service, start, ageMinutes, id);
}

// Un appuntamento esistente ben oltre il preavviso minimo di default (5
// ore), cosi i test sul guardrail di conferma non sbattono per caso contro
// il controllo del preavviso.
function appointmentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'appt-1',
    service_name: 'Taglio',
    duration_minutes: 30,
    calendar_event_id: 'evt-original-1',
    start_time: new Date(Date.now() + 48 * 3_600_000).toISOString(),
    ...overrides,
  };
}

describe('askReceptionist', () => {
  // notifyOwner e' mockata (vedi jest.mock('@/lib/whatsapp', ...) sopra):
  // il cancello NOTIFY_OWNER_ENABLED e' logica interna a quella funzione,
  // non piu' di askReceptionist — i suoi test vivono in
  // tests/whatsapp.test.ts, non qui.
  beforeEach(() => {
    jest.clearAllMocks();
    mockBusinessMaybeSingle.mockResolvedValue({ data: DEFAULT_BUSINESS_ROW, error: null });
    mockServicesEq.mockResolvedValue({ data: DEFAULT_SERVICE_ROWS, error: null });
    mockSessionMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockUpsert.mockResolvedValue({ error: null });
    mockGetHistory.mockReturnValue([]);
    mockAppointmentsInsert.mockResolvedValue({ error: null });
    mockAppointmentsOrder.mockResolvedValue({ data: [], error: null });
    mockAppointmentsUpdateEq.mockResolvedValue({ error: null });
    mockBusinessUpdateEq.mockResolvedValue({ error: null });
    // Cliente gia' noto per default: la maggior parte dei test qui sotto
    // riguarda il flusso di prenotazione gia' esistente, non il cancello sul
    // nome. I test dedicati al cancello (describe più sotto) sovrascrivono
    // questo default a { data: null, error: null } per simulare un cliente nuovo.
    mockClientsMaybeSingle.mockResolvedValue({ data: { name: 'Cliente Test' }, error: null });
    mockClientsUpsert.mockResolvedValue({ error: null });
  });

  it('costruisce il prompt e i tool dalla configurazione del salone su Supabase', async () => {
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    await askReceptionist({ from: '391111111111', text: 'Ciao' });

    expect(mockFrom).toHaveBeenCalledWith('businesses');
    expect(mockFrom).toHaveBeenCalledWith('services');

    const createArgs = mockChatsCreate.mock.calls[0][0];
    expect(createArgs.config.systemInstruction).toContain('Barbiere di prova');
    expect(createArgs.config.systemInstruction).toContain('Taglio e barba (60 minuti, 20€)');
    expect(createArgs.config.tools[0].functionDeclarations[0].parameters.properties.service.enum).toEqual(
      ['Taglio', 'Barba', 'Taglio e barba']
    );
  });

  it('non inventa un prezzo per un servizio senza price_euros configurato', async () => {
    mockServicesEq.mockResolvedValue({
      data: [{ name: 'Taglio', duration_minutes: 30, price_euros: null }],
      error: null,
    });
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    await askReceptionist({ from: '391111111111', text: 'Ciao' });

    const createArgs = mockChatsCreate.mock.calls[0][0];
    expect(createArgs.config.systemInstruction).toContain('Taglio (30 minuti, prezzo non configurato)');
  });

  it('costruisce un solo client Google per l-intero turno, passato invariato a ogni chiamata calendario', async () => {
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    const start = '2026-07-30T14:00:00+02:00';
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [{ name: 'check_availability', args: { service: 'Taglio', start } }])
      )
      .mockResolvedValueOnce(fakeResponse('Libero, ti va bene?'));

    await askReceptionist({ from: '396300000001', text: 'Sei libero alle 14?' });

    // Un client costruito una volta, non uno per chiamata: getAuthenticatedGoogleClient
    // va invocato esattamente una volta per turno, indipendentemente da
    // quante chiamate calendario avvengano in quel turno.
    expect(mockGetAuthenticatedGoogleClient).toHaveBeenCalledTimes(1);
    expect(mockGetAuthenticatedGoogleClient).toHaveBeenCalledWith({
      accessToken: null,
      expiresAt: null,
    });
    expect(mockCheckAvailability).toHaveBeenCalledWith('fake-calendar-client', start, expectedEnd(start, 30));
  });

  it('persiste in businesses il token OAuth quando getAuthenticatedGoogleClient segnala un vero refresh', async () => {
    mockGetAuthenticatedGoogleClient.mockResolvedValueOnce({
      client: 'fake-oauth-client',
      refreshedToken: { accessToken: 'nuovo-token', expiresAt: '2026-07-30T16:00:00.000Z' },
    });
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    await askReceptionist({ from: '396300000002', text: 'Ciao' });

    expect(mockBusinessUpdate).toHaveBeenCalledWith({
      google_access_token: 'nuovo-token',
      google_access_token_expires_at: '2026-07-30T16:00:00.000Z',
    });
    expect(mockBusinessUpdateEq).toHaveBeenCalledWith('id', 'biz-1');
  });

  it('non scrive nulla su businesses se getAuthenticatedGoogleClient non segnala nessun refresh (cache gia valida)', async () => {
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    await askReceptionist({ from: '396300000003', text: 'Ciao' });

    expect(mockBusinessUpdate).not.toHaveBeenCalled();
  });

  it('senza pausa configurata, descrive l-orario come una singola fascia continua', async () => {
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    await askReceptionist({ from: '391111111112', text: 'Ciao' });

    const systemInstruction = mockChatsCreate.mock.calls[0][0].config.systemInstruction;
    expect(systemInstruction).toContain('09:00-19:00');
    expect(systemInstruction).not.toMatch(/pausa/i);
  });

  it('con una pausa pranzo configurata, descrive l-orario spezzato e istruisce a non prenotarci', async () => {
    mockBusinessMaybeSingle.mockResolvedValue({
      data: {
        ...DEFAULT_BUSINESS_ROW,
        weekly_hours: {
          ...DEFAULT_WEEKLY_HOURS_ROW,
          '2': [['09:00', '13:00'], ['15:00', '19:00']],
          '3': [['09:00', '13:00'], ['15:00', '19:00']],
          '4': [['09:00', '13:00'], ['15:00', '19:00']],
          '5': [['09:00', '13:00'], ['15:00', '19:00']],
          '6': [['09:00', '13:00'], ['15:00', '19:00']],
        },
      },
      error: null,
    });
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    await askReceptionist({ from: '391111111113', text: 'Ciao' });

    const systemInstruction = mockChatsCreate.mock.calls[0][0].config.systemInstruction;
    expect(systemInstruction).toContain('09:00-13:00 e 15:00-19:00');
    expect(systemInstruction).toMatch(/quell.intervallo e. chiuso/i);
  });

  it('bug corretto: "oggi" nel system prompt riflette la data di ogni chiamata, non un valore congelato dalla chiamata precedente (rischio concreto su un-istanza serverless rimasta calda per ore)', async () => {
    jest.useFakeTimers();
    try {
      mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

      jest.setSystemTime(new Date('2026-07-27T10:00:00+02:00'));
      await askReceptionist({ from: '391111111116', text: 'Ciao' });

      jest.setSystemTime(new Date('2026-07-28T10:00:00+02:00'));
      await askReceptionist({ from: '391111111117', text: 'Ciao' });

      const firstPrompt = mockChatsCreate.mock.calls[0][0].config.systemInstruction;
      const secondPrompt = mockChatsCreate.mock.calls[1][0].config.systemInstruction;

      expect(firstPrompt).toContain('Oggi e\' 27/07/2026');
      expect(secondPrompt).toContain('Oggi e\' 28/07/2026');
      expect(firstPrompt).not.toBe(secondPrompt);
    } finally {
      jest.useRealTimers();
    }
  });

  it('bug corretto: "oggi" usa il fuso orario del salone, non quello (potenzialmente UTC) del server', async () => {
    jest.useFakeTimers();
    try {
      // 00:30 del 28 a Roma (CEST, UTC+2) e' ancora il 27 in UTC: se il
      // calcolo usasse l-ora del server invece di business.timezone,
      // "oggi" risulterebbe sbagliato di un giorno proprio in questa
      // finestra intorno alla mezzanotte.
      jest.setSystemTime(new Date('2026-07-27T22:30:00Z'));
      mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

      await askReceptionist({ from: '391111111118', text: 'Ciao' });

      const systemInstruction = mockChatsCreate.mock.calls[0][0].config.systemInstruction;
      expect(systemInstruction).toContain('Oggi e\' 28/07/2026');
    } finally {
      jest.useRealTimers();
    }
  });

  it('istruisce il modello a fidarsi sempre della data fresca nel prompt, non di una detta in un turno precedente', async () => {
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    await askReceptionist({ from: '391111111119', text: 'Ciao' });

    const systemInstruction = mockChatsCreate.mock.calls[0][0].config.systemInstruction;
    expect(systemInstruction).toMatch(/fidati sempre e solo/i);
  });

  it('non inventa una risposta se la configurazione del salone non e raggiungibile', async () => {
    mockBusinessMaybeSingle.mockResolvedValue({ data: null, error: { message: 'giu' } });

    const { reply } = await askReceptionist({ from: '392222222222', text: 'Ciao' });

    expect(mockChatsCreate).not.toHaveBeenCalled();
    expect(reply).toMatch(/non riesco/i);
  });

  it('calcola la fine dell-intervallo dalla durata configurata del servizio, non dal modello', async () => {
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    const start = '2026-07-30T14:00:00+02:00';
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [{ name: 'check_availability', args: { service: 'Taglio', start } }])
      )
      .mockResolvedValueOnce(fakeResponse('Giovedi alle 14 e libero, ti va bene?'));

    const { reply } = await askReceptionist({ from: '393333333333', text: 'Sei libero alle 14?' });

    expect(mockCheckAvailability).toHaveBeenCalledWith('fake-calendar-client', start, expectedEnd(start, 30));
    expect(reply).toBe('Giovedi alle 14 e libero, ti va bene?');
  });

  it('arrotonda per eccesso una durata configurata che non e un multiplo della granularita', async () => {
    mockServicesEq.mockResolvedValue({
      data: [{ name: 'Rasatura', duration_minutes: 45 }],
      error: null,
    });
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    const start = '2026-07-30T14:00:00+02:00';
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [{ name: 'check_availability', args: { service: 'Rasatura', start } }])
      )
      .mockResolvedValueOnce(fakeResponse('Va bene.'));

    await askReceptionist({ from: '394444444444', text: 'Rasatura alle 14?' });

    // 45 minuti su una griglia da 30 arrotonda a 60, non tronca a 30.
    expect(mockCheckAvailability).toHaveBeenCalledWith('fake-calendar-client', start, expectedEnd(start, 60));
  });

  describe('check_day_availability', () => {
    // Giorno relativo a "oggi" (7 giorni avanti, poi il primo non chiuso
    // tra i closed_weekdays di prova [1, 7] = lunedi e domenica), non una
    // data scritta a mano — solo per avere una data plausibile da passare,
    // il calcolo reale degli slot ha ora i suoi test dedicati in
    // tests/calendar.test.ts (checkDayAvailability e' mockata qui: questo
    // blocco verifica solo che askReceptionist la richiami con gli
    // argomenti giusti e ne inoltri l'esito, non che il calcolo sia
    // corretto).
    const DAY_KEY = futureOpenDayKey(7, [1, 7]);

    it('risolve il servizio e chiama checkDayAvailability con il client calendario, la data e il servizio, inoltrando il suo esito', async () => {
      mockCheckDayAvailability.mockResolvedValue({
        hasAvailability: true,
        freeSlots: ['2026-08-07T07:00:00.000Z'],
      });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'check_day_availability', args: { service: 'Taglio', date: DAY_KEY } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Ecco un orario libero quel giorno.'));

      const { reply } = await askReceptionist({ from: '396100000001', text: 'Sei libero giovedi?' });

      expect(mockCheckDayAvailability).toHaveBeenCalledWith(
        'fake-calendar-client',
        DAY_KEY,
        { name: 'Taglio', durationMinutes: 30, priceEuros: 13 },
        expect.objectContaining({
          weeklyHours: expect.objectContaining({ 1: [], 7: [] }),
          timezone: 'Europe/Rome',
        })
      );
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'check_day_availability',
              response: { hasAvailability: true, freeSlots: ['2026-08-07T07:00:00.000Z'] },
            },
          },
        ],
      });
      expect(reply).toBe('Ecco un orario libero quel giorno.');
    });

    it('inoltra hasAvailability:false quando checkDayAvailability non trova nessun orario libero, senza sovrascrivere il testo del modello', async () => {
      mockCheckDayAvailability.mockResolvedValue({ hasAvailability: false, freeSlots: [] });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'check_day_availability', args: { service: 'Taglio', date: DAY_KEY } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Giovedi e completamente pieno, ti va un altro giorno?'));

      const { reply } = await askReceptionist({ from: '396100000002', text: 'Sei libero giovedi?' });

      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'check_day_availability',
              response: { hasAvailability: false, freeSlots: [] },
            },
          },
        ],
      });
      expect(reply).toBe('Giovedi e completamente pieno, ti va un altro giorno?');
    });

    it('rifiuta un nome di servizio non configurato senza chiamare checkDayAvailability', async () => {
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'check_day_availability', args: { service: 'Massaggio', date: DAY_KEY } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Non facciamo massaggi, mi dispiace.'));

      await askReceptionist({ from: '396100000005', text: 'Un massaggio giovedi?' });

      expect(mockCheckDayAvailability).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'check_day_availability',
              response: { error: expect.stringContaining('Massaggio') },
            },
          },
        ],
      });
    });
  });

  it('rifiuta un nome di servizio non configurato senza chiamare il calendario', async () => {
    const start = '2026-07-30T14:00:00+02:00';
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [{ name: 'check_availability', args: { service: 'Massaggio', start } }])
      )
      .mockResolvedValueOnce(fakeResponse('Non facciamo massaggi, mi dispiace.'));

    const { reply } = await askReceptionist({ from: '395555555555', text: 'Un massaggio?' });

    expect(mockCheckAvailability).not.toHaveBeenCalled();
    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: [
        {
          functionResponse: {
            name: 'check_availability',
            response: { error: expect.stringContaining('Massaggio') },
          },
        },
      ],
    });
    expect(reply).toBe('Non facciamo massaggi, mi dispiace.');
  });

  it('rifiuta book_appointment per un servizio non configurato senza sovrascrivere il testo del modello', async () => {
    // Nessuna proposta era in gioco (il tool schema vincola gia' service a
    // un enum, questo e' solo un ramo difensivo): non c'e' rischio di
    // sembrare una prenotazione mancata, quindi qui il testo resta al
    // modello, a differenza di needsSeparateConfirmation/needsEscalation
    // e di un vero fallimento tecnico dopo una conferma genuina.
    const start = '2026-07-30T14:00:00+02:00';
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Massaggio', start, summary: 'Massaggio' } },
        ])
      )
      .mockResolvedValueOnce(fakeResponse('Non facciamo massaggi, mi dispiace.'));

    const { reply } = await askReceptionist({ from: '395555555556', text: 'Prenotami un massaggio' });

    expect(mockBookAppointment).not.toHaveBeenCalled();
    expect(reply).toBe('Non facciamo massaggi, mi dispiace.');
  });

  it('carica la cronologia da Supabase e la passa a chats.create', async () => {
    const storedHistory = [
      { role: 'user', parts: [{ text: 'Ciao' }] },
      { role: 'model', parts: [{ text: 'Ciao! Come posso aiutarti?' }] },
    ];
    mockSessionMaybeSingle.mockResolvedValue({ data: { history: storedHistory }, error: null });
    mockSendMessage.mockResolvedValue(fakeResponse('Certo, dimmi pure.'));

    await askReceptionist({ from: '396666666666', text: 'Vorrei un taglio' });

    expect(mockChatsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ history: storedHistory })
    );
  });

  it('usa una cronologia vuota se non esiste ancora una riga per il numero', async () => {
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    await askReceptionist({ from: '397777777777', text: 'Ciao' });

    expect(mockChatsCreate).toHaveBeenCalledWith(expect.objectContaining({ history: [] }));
  });

  it('azzera la cronologia se l-ultima attivita e stata in un giorno locale diverso da oggi (bug di ancoraggio)', async () => {
    // 2026-07-27T23:00:00Z e' 2026-07-28T01:00 a Roma (CEST, +2): un giorno
    // locale diverso da "ora" (2026-07-29T10:00 Rome, impostato sotto),
    // anche se sono passate meno di 6 ore.
    const storedHistory = [
      { role: 'user', parts: [{ text: 'Oggi che giorno e?' }] },
      { role: 'model', parts: [{ text: 'Oggi e il 28 luglio.' }] },
    ];
    jest.useFakeTimers().setSystemTime(new Date('2026-07-29T08:00:00Z'));
    mockSessionMaybeSingle.mockResolvedValue({
      data: { history: storedHistory, updated_at: '2026-07-27T23:00:00Z' },
      error: null,
    });
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    await askReceptionist({ from: '397777777778', text: 'Ciao' });

    expect(mockChatsCreate).toHaveBeenCalledWith(expect.objectContaining({ history: [] }));
    jest.useRealTimers();
  });

  it('azzera la cronologia dopo piu di 6 ore di inattivita, anche nello stesso giorno locale', async () => {
    const storedHistory = [
      { role: 'user', parts: [{ text: 'Ciao' }] },
      { role: 'model', parts: [{ text: 'Ciao! Come posso aiutarti?' }] },
    ];
    jest.useFakeTimers().setSystemTime(new Date('2026-07-29T18:00:00Z'));
    mockSessionMaybeSingle.mockResolvedValue({
      // Stesso giorno locale (Europe/Rome) del "ora" impostato sopra, ma
      // piu di 6 ore prima.
      data: { history: storedHistory, updated_at: '2026-07-29T10:00:00Z' },
      error: null,
    });
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    await askReceptionist({ from: '397777777779', text: 'Ciao' });

    expect(mockChatsCreate).toHaveBeenCalledWith(expect.objectContaining({ history: [] }));
    jest.useRealTimers();
  });

  it('mantiene la cronologia se l-inattivita e sotto le 6 ore e non ha attraversato la mezzanotte del salone', async () => {
    const storedHistory = [
      { role: 'user', parts: [{ text: 'Ciao' }] },
      { role: 'model', parts: [{ text: 'Ciao! Come posso aiutarti?' }] },
    ];
    jest.useFakeTimers().setSystemTime(new Date('2026-07-29T12:00:00Z'));
    mockSessionMaybeSingle.mockResolvedValue({
      data: { history: storedHistory, updated_at: '2026-07-29T10:00:00Z' },
      error: null,
    });
    mockSendMessage.mockResolvedValue(fakeResponse('Certo, dimmi pure.'));

    await askReceptionist({ from: '397777777780', text: 'Vorrei un taglio' });

    expect(mockChatsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ history: storedHistory })
    );
    jest.useRealTimers();
  });

  it('azzera la cronologia oltre il tetto di entry, anche con attivita recentissima', async () => {
    const storedHistory = Array.from({ length: 61 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'model',
      parts: [{ text: `messaggio ${i}` }],
    }));
    mockSessionMaybeSingle.mockResolvedValue({
      data: { history: storedHistory, updated_at: new Date().toISOString() },
      error: null,
    });
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    await askReceptionist({ from: '397777777781', text: 'Ciao' });

    expect(mockChatsCreate).toHaveBeenCalledWith(expect.objectContaining({ history: [] }));
  });

  it('salva la cronologia aggiornata su Supabase alla fine del turno', async () => {
    const updatedHistory = [
      { role: 'user', parts: [{ text: 'Ciao' }] },
      { role: 'model', parts: [{ text: 'Ciao! Come posso aiutarti?' }] },
    ];
    mockGetHistory.mockReturnValue(updatedHistory);
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao! Come posso aiutarti?'));

    await askReceptionist({ from: '398888888888', text: 'Ciao' });

    expect(mockGetHistory).toHaveBeenCalledWith(true);
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        phone_number: '398888888888',
        history: updatedHistory,
        updated_at: expect.any(String),
      })
    );
  });

  it('prenota solo quando il modello lo chiede, verifica l\'esito, salva la riga in appointments e avvisa il professionista', async () => {
    mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-1' });
    const start = '2026-07-30T14:00:00+02:00';
    mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [
          {
            name: 'book_appointment',
            args: { service: 'Taglio', start, summary: 'Taglio - Mario Rossi' },
          },
        ])
      )
      .mockResolvedValueOnce(fakeResponse('Prenotato! Ti aspetto giovedi alle 14.'));

    const { reply } = await askReceptionist({ from: '399999999999', text: 'Si, confermo' });

    expect(mockBookAppointment).toHaveBeenCalledWith('fake-calendar-client', 
      start,
      expectedEnd(start, 30),
      'Taglio - Mario Rossi',
      'Cliente: +399999999999 · Prenotato via WhatsApp'
    );
    expect(mockAppointmentsInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: 'biz-1',
        phone_number: '399999999999',
        service_name: 'Taglio',
        duration_minutes: 30,
        calendar_event_id: 'evt-1',
        start_time: start,
        end_time: expectedEnd(start, 30),
        client_name: 'Cliente Test',
        status: 'confirmed',
      })
    );
    // Per il resoconto admin: registra l'evento con actor 'client_chat'.
    expect(mockLogAppointmentEvent).toHaveBeenCalledWith({
      businessId: 'biz-1',
      eventType: 'created',
      actor: 'client_chat',
      phoneNumber: '399999999999',
      clientName: 'Cliente Test',
      serviceName: 'Taglio',
      startTime: start,
    });
    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: [
        {
          functionResponse: {
            name: 'book_appointment',
            response: { success: true, eventId: 'evt-1' },
          },
        },
      ],
    });
    expect(reply).toBe('Prenotato! Ti aspetto giovedi alle 14.');
    // Successo pieno (calendario + bookkeeping): una sola notifica, quella
    // normale — non quella di disallineamento del caso in cui il
    // bookkeeping fallisce.
    expect(mockNotifyOwner).toHaveBeenCalledTimes(1);
    expect(mockNotifyOwner).toHaveBeenCalledWith(
      expect.objectContaining({ ownerPhoneNumber: '+390000000000' }),
      expect.stringContaining('399999999999')
    );
    const [, ownerMessage] = mockNotifyOwner.mock.calls[0];
    expect(ownerMessage).not.toMatch(/attenzione/i);
    // Bug corretto: l-orario nel messaggio al professionista era l-ISO
    // grezzo ("2026-07-30T14:00:00+02:00"), non leggibile. Verifica il
    // formato esatto, non solo che formatOwnerDateTime sia stata chiamata.
    expect(ownerMessage).toContain('14:00 del 30-07-2026');
    expect(ownerMessage).not.toContain(start);
  });

  it('non salva la riga in appointments se la scrittura sul calendario fallisce', async () => {
    mockBookAppointment.mockResolvedValue({ success: false, reason: 'errore tecnico' });
    const start = '2026-07-30T14:00:00+02:00';
    mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
        ])
      )
      .mockResolvedValueOnce(fakeResponse('Non sono riuscita a confermare.'));

    await askReceptionist({ from: '390000000099', text: 'Si, confermo' });

    expect(mockAppointmentsInsert).not.toHaveBeenCalled();
  });

  it('avvisa il professionista con un messaggio distinto se il calendario riesce ma il salvataggio in appointments fallisce', async () => {
    mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-orfano' });
    mockAppointmentsInsert.mockResolvedValue({ error: { message: 'connessione persa' } });
    const start = '2026-07-30T14:00:00+02:00';
    mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
        ])
      )
      .mockResolvedValueOnce(fakeResponse('Prenotato!'));

    const { reply } = await askReceptionist({ from: '390000000098', text: 'Si, confermo' });

    // Il cliente non deve accorgersi di nulla: la scrittura sul calendario
    // e' andata a buon fine, quindi la risposta resta positiva.
    expect(reply).toBe('Prenotato!');
    expect(mockNotifyOwner).toHaveBeenCalledTimes(1);
    expect(mockNotifyOwner).toHaveBeenCalledWith(
      expect.objectContaining({ ownerPhoneNumber: '+390000000000' }),
      expect.stringContaining('390000000098')
    );
    // Distinto dal messaggio di successo di reschedule/cancel, che non
    // contiene "ATTENZIONE" ne' "nessun salvato nel sistema".
    const [, ownerMessage] = mockNotifyOwner.mock.calls[0];
    expect(ownerMessage).toMatch(/attenzione/i);
    expect(ownerMessage).toMatch(/non salvato nel sistema/i);
    expect(ownerMessage).toContain('14:00 del 30-07-2026');
    expect(ownerMessage).not.toContain(start);

    expect(mockNotifyOwnerPush).toHaveBeenCalledTimes(1);
    const [, pushMessage] = mockNotifyOwnerPush.mock.calls[0];
    expect(pushMessage.title).toMatch(/attenzione/i);
  });

  it('la notifica di successo pieno e quella di bookkeeping fallito non vengono mai inviate insieme nello stesso turno', async () => {
    const start = '2026-07-30T14:00:00+02:00';

    // Scenario A: calendario e bookkeeping riusciti entrambi -> solo la
    // notifica normale, mai quella di disallineamento.
    mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-mutex-a' });
    mockAppointmentsInsert.mockResolvedValue({ error: null });
    mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
        ])
      )
      .mockResolvedValueOnce(fakeResponse('Prenotato!'));

    await askReceptionist({ from: '390000000201', text: 'Si, confermo' });

    expect(mockNotifyOwner).toHaveBeenCalledTimes(1);
    const [, successMessage] = mockNotifyOwner.mock.calls[0];
    expect(successMessage).toMatch(/nuova prenotazione/i);
    expect(successMessage).not.toMatch(/attenzione/i);

    expect(mockNotifyOwnerPush).toHaveBeenCalledTimes(1);
    const [, successPushMessage] = mockNotifyOwnerPush.mock.calls[0];
    expect(successPushMessage.title).toMatch(/nuova prenotazione/i);
    expect(successPushMessage.title).not.toMatch(/attenzione/i);

    jest.clearAllMocks();

    // Scenario B: calendario riuscito ma bookkeeping fallito -> solo la
    // notifica di disallineamento, mai quella normale.
    mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-mutex-b' });
    mockAppointmentsInsert.mockResolvedValue({ error: { message: 'connessione persa' } });
    mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
        ])
      )
      .mockResolvedValueOnce(fakeResponse('Prenotato!'));

    await askReceptionist({ from: '390000000202', text: 'Si, confermo' });

    expect(mockNotifyOwner).toHaveBeenCalledTimes(1);
    const [, mismatchMessage] = mockNotifyOwner.mock.calls[0];
    expect(mismatchMessage).toMatch(/attenzione/i);
    expect(mismatchMessage).not.toMatch(/^nuova prenotazione/i);

    expect(mockNotifyOwnerPush).toHaveBeenCalledTimes(1);
    const [, mismatchPushMessage] = mockNotifyOwnerPush.mock.calls[0];
    expect(mismatchPushMessage.title).toMatch(/attenzione/i);
  });

  it('continua a gestire strumenti finche il modello non risponde con solo testo (ciclo, non un singolo if)', async () => {
    mockCheckAvailability
      .mockResolvedValueOnce({ available: false, busy: ['occupato'] })
      .mockResolvedValueOnce({ available: true, busy: [] });
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [
          {
            name: 'check_availability',
            args: { service: 'Taglio', start: '2026-07-30T14:00:00+02:00' },
          },
        ])
      )
      .mockResolvedValueOnce(
        fakeResponse('', [
          {
            name: 'check_availability',
            args: { service: 'Taglio', start: '2026-07-30T16:00:00+02:00' },
          },
        ])
      )
      .mockResolvedValueOnce(fakeResponse('Alle 16 sono libera, ti va bene?'));

    const { reply } = await askReceptionist({
      from: '390000000001',
      text: 'Sei libero alle 14 o alle 16 giovedi?',
    });

    expect(mockCheckAvailability).toHaveBeenCalledTimes(2);
    expect(mockSendMessage).toHaveBeenCalledTimes(3);
    expect(reply).toBe('Alle 16 sono libera, ti va bene?');
  });

  it('non prenota davvero se book_appointment arriva incatenato subito dopo un altro strumento nello stesso turno', async () => {
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    const start = '2026-07-30T14:00:00+02:00';
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [{ name: 'check_availability', args: { service: 'Taglio', start } }])
      )
      .mockResolvedValueOnce(
        fakeResponse('', [
          {
            name: 'book_appointment',
            args: { service: 'Taglio', start, summary: 'Taglio - Mario Rossi' },
          },
        ])
      )
      .mockResolvedValueOnce(fakeResponse('Ti andrebbe bene giovedi alle 14?'));

    const { reply } = await askReceptionist({
      from: '390000000002',
      text: 'Prenotami giovedi alle 14, confermo subito',
    });

    expect(mockBookAppointment).not.toHaveBeenCalled();
    expect(mockSendMessage).toHaveBeenNthCalledWith(3, {
      message: [
        {
          functionResponse: {
            name: 'book_appointment',
            response: {
              success: false,
              needsSeparateConfirmation: true,
              reason: expect.any(String),
            },
          },
        },
      ],
    });
    // Il codice, non il modello, decide il testo finale quando lo
    // strumento restituisce needsSeparateConfirmation: e' esattamente la
    // protezione contro il bug in cui il modello scriveva una frase di
    // successo nonostante il rifiuto.
    expect(reply).toBe(
      'Non ho ricevuto una conferma chiara e collegata a una proposta specifica. Puoi confermare di nuovo, in modo esplicito (es. "si, confermo"), in un prossimo messaggio?'
    );
  });

  it('se dopo un rifiuto il modello ricontrolla un altro orario nello stesso turno, il testo finale torna a essere quello del modello', async () => {
    // Il testo forzato si applica solo se l'ULTIMO strumento gestito e'
    // stato un rifiuto: se dopo il rifiuto il modello ragiona ancora
    // (qui, propone un altro orario), quel proseguimento e' legittimo e
    // non va soppresso.
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    const start = '2026-07-30T14:00:00+02:00';
    const altStart = '2026-07-30T16:00:00+02:00';
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
        ])
      )
      .mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'check_availability', args: { service: 'Taglio', start: altStart } },
        ])
      )
      .mockResolvedValueOnce(fakeResponse('Alle 16 sarei libera, ti andrebbe bene?'));

    const { reply } = await askReceptionist({ from: '390000000098', text: 'Si, confermo' });

    expect(mockBookAppointment).not.toHaveBeenCalled();
    expect(reply).toBe('Alle 16 sarei libera, ti andrebbe bene?');
  });

  it('si ferma comunque se il modello continua a incatenare strumenti senza mai rispondere', async () => {
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    mockSendMessage.mockResolvedValue(
      fakeResponse('', [
        {
          name: 'check_availability',
          args: { service: 'Taglio', start: '2026-07-30T14:00:00+02:00' },
        },
      ])
    );

    const { reply } = await askReceptionist({ from: '390000000003', text: 'Sei libero?' });

    // 1 chiamata iniziale + al massimo 5 giri di ciclo, mai un ciclo infinito.
    expect(mockSendMessage).toHaveBeenCalledTimes(6);
    expect(reply).toBe('');
  });

  it('non lascia che il modello racconti il fallimento tecnico della prenotazione: lo decide il codice', async () => {
    mockBookAppointment.mockResolvedValue({
      success: false,
      reason: 'Errore tecnico durante la scrittura sul calendario.',
    });
    const start = '2026-07-30T14:00:00+02:00';
    mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
    // Il modello (mockato) scrive comunque una frase di successo: il vero
    // fallimento tecnico dopo una conferma genuina e' lo stesso identico
    // rischio di needsSeparateConfirmation/needsEscalation.
    mockSendMessage
      .mockResolvedValueOnce(
        fakeResponse('', [
          {
            name: 'book_appointment',
            args: { service: 'Taglio', start, summary: 'Taglio - Mario Rossi' },
          },
        ])
      )
      .mockResolvedValueOnce(fakeResponse('Fatto, ci vediamo presto!'));

    const { reply } = await askReceptionist({ from: '390000000004', text: 'Si, confermo' });

    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: [
        {
          functionResponse: {
            name: 'book_appointment',
            response: {
              success: false,
              reason: 'Errore tecnico durante la scrittura sul calendario.',
            },
          },
        },
      ],
    });
    expect(reply).toBe(
      'Mi dispiace, non sono riuscita a completare questa richiesta. Ti faccio ricontattare da chi si occupa del salone.'
    );
  });

  it('non fa esplodere il turno se il caricamento della cronologia fallisce, e riparte da vuota', async () => {
    mockSessionMaybeSingle.mockResolvedValue({
      data: null,
      error: { message: 'connessione persa' },
    });
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    const { reply } = await askReceptionist({ from: '390000000005', text: 'Ciao' });

    expect(mockChatsCreate).toHaveBeenCalledWith(expect.objectContaining({ history: [] }));
    expect(reply).toBe('Ciao!');
  });

  it('non fa esplodere il turno se il salvataggio della cronologia fallisce', async () => {
    mockUpsert.mockResolvedValue({ error: { message: 'connessione persa' } });
    mockSendMessage.mockResolvedValue(fakeResponse('Ciao!'));

    const { reply } = await askReceptionist({ from: '390000000006', text: 'Ciao' });

    expect(reply).toBe('Ciao!');
  });

  describe('function call parallele nella stessa risposta (bug corretto)', () => {
    it('esegue tutte le function call della stessa risposta, non solo la prima, e ne rimanda le functionResponse insieme in un solo giro', async () => {
      const start = '2026-07-30T14:00:00+02:00';
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockClientsUpsert.mockResolvedValue({ error: null });
      mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'provide_client_name', args: { name: 'Mario Rossi' } },
            { name: 'check_availability', args: { service: 'Taglio', start } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Ti chiami Mario Rossi, ed e libero alle 14, confermi?'));

      const { reply } = await askReceptionist({
        from: '390000000401',
        text: 'Sei libero giovedi alle 14? Mi chiamo Mario Rossi',
      });

      // Bug corretto: prima veniva eseguita solo la prima chiamata
      // (provide_client_name), la seconda (check_availability) veniva
      // scartata in silenzio — il calendario non veniva mai davvero
      // consultato, in violazione dei principi 4 e 5 di CLAUDE.md.
      expect(mockClientsUpsert).toHaveBeenCalled();
      expect(mockCheckAvailability).toHaveBeenCalledWith(
        'fake-calendar-client',
        start,
        expectedEnd(start, 30)
      );
      // Entrambe le functionResponse rimandate insieme in un solo
      // sendMessage, nello stesso ordine delle function call originali —
      // non un giro extra per ciascuna.
      expect(mockSendMessage).toHaveBeenCalledTimes(2);
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          expect.objectContaining({
            functionResponse: expect.objectContaining({ name: 'provide_client_name' }),
          }),
          expect.objectContaining({
            functionResponse: expect.objectContaining({ name: 'check_availability' }),
          }),
        ],
      });
      expect(reply).toBe('Ti chiami Mario Rossi, ed e libero alle 14, confermi?');
    });

    it('bug corretto: quando provide_client_name e book_appointment arrivano nella stessa risposta, il nome aggiornato nello stesso giro sblocca subito la prenotazione', async () => {
      const start = '2026-07-30T14:00:00+02:00';
      // Cliente nuovo: nessun nome ancora salvato all'inizio del turno.
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockClientsUpsert.mockResolvedValue({ error: null });
      mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-parallel-1' });
      mockAppointmentsInsert.mockResolvedValue({ error: null });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'provide_client_name', args: { name: 'Mario Rossi' } },
            {
              name: 'book_appointment',
              args: { service: 'Taglio', start, summary: 'Taglio - Mario Rossi' },
            },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Prenotato!'));

      const { reply } = await askReceptionist({
        from: '390000000402',
        text: 'Si, confermo, mi chiamo Mario Rossi',
      });

      // provide_client_name viene prima nell'ordine delle chiamate: il
      // nome deve essere gia' disponibile quando si arriva a valutare
      // book_appointment nello stesso giro, senza bisogno di un secondo
      // scambio con il cliente.
      expect(mockBookAppointment).toHaveBeenCalledWith(
        'fake-calendar-client',
        start,
        expectedEnd(start, 30),
        'Taglio - Mario Rossi',
        expect.stringContaining('390000000402')
      );
      expect(mockAppointmentsInsert).toHaveBeenCalledWith(
        expect.objectContaining({ client_name: 'Mario Rossi' })
      );
      expect(reply).toBe('Prenotato!');
    });

    it('uno strumento non riconosciuto nello stesso giro riceve un errore invece di far abbandonare in silenzio anche le altre chiamate gia eseguite', async () => {
      const start = '2026-07-30T14:00:00+02:00';
      mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'check_availability', args: { service: 'Taglio', start } },
            { name: 'strumento_fantasma', args: {} },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Libero alle 14, confermi?'));

      const { reply } = await askReceptionist({ from: '390000000403', text: 'Sei libero giovedi alle 14?' });

      // La prima chiamata (reale, gia' eseguita) non va persa solo perche'
      // la seconda non e' uno strumento riconosciuto: entrambe le
      // functionResponse tornano insieme, non solo un giro interrotto a
      // meta' senza risposta per nessuna delle due.
      expect(mockCheckAvailability).toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          expect.objectContaining({
            functionResponse: expect.objectContaining({ name: 'check_availability' }),
          }),
          expect.objectContaining({
            functionResponse: expect.objectContaining({
              name: 'strumento_fantasma',
              response: { error: expect.stringContaining('strumento_fantasma') },
            }),
          }),
        ],
      });
      expect(reply).toBe('Libero alle 14, confermi?');
    });
  });

  describe('cancello del nome cliente su book_appointment', () => {
    const start = '2026-07-30T14:00:00+02:00';

    it('un cliente noto (nome gia in clients) passa dritto, nessuna domanda', async () => {
      mockClientsMaybeSingle.mockResolvedValue({ data: { name: 'Mario Rossi' }, error: null });
      mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-noto' });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Prenotato!'));

      const { reply } = await askReceptionist({ from: '390000000301', text: 'Si, confermo' });

      expect(mockBookAppointment).toHaveBeenCalled();
      expect(mockAppointmentsInsert).toHaveBeenCalledWith(
        expect.objectContaining({ client_name: 'Mario Rossi' })
      );
      expect(reply).toBe('Prenotato!');
    });

    it('un cliente nuovo che conferma senza aver mai dato il nome viene bloccato dal cancello, non lasciato al giudizio del modello', async () => {
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockSendMessage.mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
        ])
      );

      const { reply } = await askReceptionist({ from: '390000000302', text: 'Si, confermo' });

      // Il testo e' fisso (deciso dal codice, principio 7), non quello che
      // il modello avrebbe composto per la seconda risposta.
      expect(mockBookAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'book_appointment',
              response: expect.objectContaining({ success: false, needsClientName: true }),
            },
          },
        ],
      });
      expect(reply).toBe('Prima di confermare la prenotazione, mi dici il tuo nome e cognome?');
    });

    it('bug riprodotto: una conferma genuina bloccata per nome mancante non va persa — quando il nome arriva, prenota senza richiedere una seconda conferma', async () => {
      // Trascrizione esatta del bug reale: proponi 12:00 -> cliente "Si" ->
      // blocco per nome mancante -> cliente "Simone Matera" -> il sistema
      // prenotava chiedendo di nuovo conferma invece di procedere.
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockSendMessage.mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
        ])
      );

      const { reply: firstReply } = await askReceptionist({ from: '390000000308', text: 'Si' });

      expect(mockBookAppointment).not.toHaveBeenCalled();
      expect(firstReply).toBe('Prima di confermare la prenotazione, mi dici il tuo nome e cognome?');

      // La sessione persistita dopo il blocco deve portare con se' la
      // conferma gia' data (confirmedAwaitingName: true), non solo
      // service/start/proposedAt: e' esattamente cio' che rileggiamo nel
      // turno successivo, cosi' il test verifica la scrittura E la lettura
      // dello stato reale, non uno stato costruito a mano.
      const persistedProposal = mockUpsert.mock.calls[0][0].pending_proposal;
      expect(persistedProposal).toEqual(
        expect.objectContaining({ service: 'Taglio', start, confirmedAwaitingName: true })
      );

      mockSessionMaybeSingle.mockResolvedValue({
        data: { history: [], pending_proposal: persistedProposal },
        error: null,
      });
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockClientsUpsert.mockResolvedValue({ error: null });
      mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-nome-poi-prenota' });
      // Nello stesso turno del nome, il modello concatena provide_client_name
      // e subito dopo book_appointment (proprio come nella trascrizione
      // reale): il messaggio del cliente ("Simone Matera") non e' di per se'
      // una conferma affermativa, e book_appointment non e' la prima
      // chiamata di questo turno.
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'provide_client_name', args: { name: 'Simone Matera' } }])
        )
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Prenotato! Ti aspetto giovedi alle 12.'));

      const { reply: secondReply } = await askReceptionist({ from: '390000000308', text: 'Simone Matera' });

      expect(mockClientsUpsert).toHaveBeenCalledWith(
        expect.objectContaining({ phone_number: '390000000308', name: 'Simone Matera' })
      );
      expect(mockBookAppointment).toHaveBeenCalledWith('fake-calendar-client', 
        start,
        expectedEnd(start, 30),
        'Taglio',
        'Cliente: +390000000308 · Prenotato via WhatsApp'
      );
      expect(mockAppointmentsInsert).toHaveBeenCalledWith(
        expect.objectContaining({ client_name: 'Simone Matera' })
      );
      expect(secondReply).toBe('Prenotato! Ti aspetto giovedi alle 12.');
      expect(secondReply).not.toMatch(/non ho ricevuto una conferma/i);
    });

    it('la proposta in sospeso resta valida dopo il blocco per nome mancante: una nuova conferma esplicita funziona comunque', async () => {
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockClientsUpsert.mockResolvedValue({ error: null });
      mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-nome-poi-conferma' });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));

      mockSendMessage.mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
        ])
      );
      await askReceptionist({ from: '390000000303', text: 'Si, confermo' });

      // Turno successivo: il cliente da il nome, senza confermare di nuovo
      // nello stesso messaggio (turno separato) — poi conferma di nuovo
      // esplicitamente in un turno ulteriore: deve funzionare comunque.
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'provide_client_name', args: { name: 'Luca Bianchi' } }])
        )
        .mockResolvedValueOnce(fakeResponse('Piacere Luca! Confermi l-orario?'));
      await askReceptionist({ from: '390000000303', text: 'Mi chiamo Luca Bianchi' });

      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockClientsMaybeSingle.mockResolvedValue({ data: { name: 'Luca Bianchi' }, error: null });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Prenotato!'));
      const { reply } = await askReceptionist({ from: '390000000303', text: 'Si, confermo' });

      expect(mockBookAppointment).toHaveBeenCalled();
      expect(mockAppointmentsInsert).toHaveBeenCalledWith(
        expect.objectContaining({ client_name: 'Luca Bianchi' })
      );
      expect(reply).toBe('Prenotato!');
    });

    it('la conferma ricordata non sopravvive oltre i 30 minuti: se la proposta e scaduta quando arriva il nome, serve una nuova conferma', async () => {
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockClientsUpsert.mockResolvedValue({ error: null });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockSendMessage.mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
        ])
      );
      await askReceptionist({ from: '390000000309', text: 'Si, confermo' });
      const persistedProposal = mockUpsert.mock.calls[0][0].pending_proposal;
      expect(persistedProposal.confirmedAwaitingName).toBe(true);

      // Il cliente impiega 31 minuti a rispondere con il nome: la proposta
      // (stesso proposedAt originale) e' ormai scaduta.
      mockSessionMaybeSingle.mockResolvedValue({
        data: {
          history: [],
          pending_proposal: {
            ...persistedProposal,
            proposedAt: new Date(Date.now() - 31 * 60_000).toISOString(),
          },
        },
        error: null,
      });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'provide_client_name', args: { name: 'Simone Matera' } }])
        )
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
          ])
        );

      await askReceptionist({ from: '390000000309', text: 'Simone Matera' });

      expect(mockBookAppointment).not.toHaveBeenCalled();
    });

    it('se nel frattempo arriva un nuovo check_availability, la conferma ricordata non si applica alla nuova proposta', async () => {
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockClientsUpsert.mockResolvedValue({ error: null });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockSendMessage.mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
        ])
      );
      await askReceptionist({ from: '390000000310', text: 'Si, confermo' });

      // Prima di dare il nome, il cliente chiede un altro orario: la
      // proposta (con la conferma ricordata) viene sostituita per intero.
      const otherStart = '2026-07-30T16:00:00+02:00';
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
      mockSendMessage.mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'check_availability', args: { service: 'Taglio', start: otherStart } },
        ])
      );
      await askReceptionist({ from: '390000000310', text: 'Anzi, alle 16?' });
      const replacedProposal = mockUpsert.mock.calls[mockUpsert.mock.calls.length - 1][0]
        .pending_proposal;
      expect(replacedProposal.confirmedAwaitingName).toBeUndefined();

      // Il nome arriva ora: senza una nuova conferma esplicita per il nuovo
      // orario, book_appointment resta bloccato dal guardrail normale.
      mockSessionMaybeSingle.mockResolvedValue({
        data: { history: [], pending_proposal: replacedProposal },
        error: null,
      });
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'provide_client_name', args: { name: 'Simone Matera' } }])
        )
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'book_appointment', args: { service: 'Taglio', start: otherStart, summary: 'Taglio' } },
          ])
        );
      await askReceptionist({ from: '390000000310', text: 'Simone Matera' });

      expect(mockBookAppointment).not.toHaveBeenCalled();
    });

    it('provide_client_name salva subito il nome su Supabase, senza aspettare una conferma esplicita', async () => {
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockClientsUpsert.mockResolvedValue({ error: null });
      mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-nome-subito' });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'provide_client_name', args: { name: 'Anna Verdi' } }])
        )
        .mockResolvedValueOnce(fakeResponse('Grazie Anna!'));

      await askReceptionist({ from: '390000000304', text: 'Mi chiamo Anna Verdi' });

      expect(mockClientsUpsert).toHaveBeenCalledWith(
        expect.objectContaining({ phone_number: '390000000304', name: 'Anna Verdi' })
      );
    });

    it('un nome vuoto o solo spazi non viene salvato e non sblocca il cancello', async () => {
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'provide_client_name', args: { name: '   ' } }]))
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse(''));

      await askReceptionist({ from: '390000000305', text: 'Si, confermo' });

      expect(mockClientsUpsert).not.toHaveBeenCalled();
      expect(mockBookAppointment).not.toHaveBeenCalled();
    });

    it('il system prompt istruisce a chiedere il nome per un cliente nuovo, e a usarlo senza richiederlo per uno noto', async () => {
      mockClientsMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockSendMessage.mockResolvedValue(fakeResponse('Come ti chiami?'));

      await askReceptionist({ from: '390000000306', text: 'Ciao' });
      const newClientPrompt = mockChatsCreate.mock.calls[0][0].config.systemInstruction;
      expect(newClientPrompt).toContain('provide_client_name');
      expect(newClientPrompt).toMatch(/non conosci ancora il nome/i);

      jest.clearAllMocks();
      mockBusinessMaybeSingle.mockResolvedValue({ data: DEFAULT_BUSINESS_ROW, error: null });
      mockServicesEq.mockResolvedValue({ data: DEFAULT_SERVICE_ROWS, error: null });
      mockSessionMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockClientsMaybeSingle.mockResolvedValue({ data: { name: 'Giulia Neri' }, error: null });
      mockSendMessage.mockResolvedValue(fakeResponse('Ciao Giulia!'));

      await askReceptionist({ from: '390000000307', text: 'Ciao' });
      const knownClientPrompt = mockChatsCreate.mock.calls[0][0].config.systemInstruction;
      expect(knownClientPrompt).toContain('Giulia Neri');
      expect(knownClientPrompt).not.toMatch(/non conosci ancora il nome/i);
    });
  });

  describe('pausa pranzo e check_availability', () => {
    // Pausa 13:00-15:00 locale (Europe/Rome, CEST +02:00 a fine luglio).
    // 2026-07-30 e' un giovedi (isoWeekday 4): la pausa va su quel giorno
    // specifico, gli altri giorni restano con l-orario continuo di default.
    const businessWithBreak = {
      ...DEFAULT_BUSINESS_ROW,
      weekly_hours: { ...DEFAULT_WEEKLY_HOURS_ROW, '4': [['09:00', '13:00'], ['15:00', '19:00']] },
    };

    beforeEach(() => {
      mockBusinessMaybeSingle.mockResolvedValue({ data: businessWithBreak, error: null });
    });

    it('bug corretto: uno slot che si sovrappone alla pausa e forzato a non disponibile anche se Google Calendar lo dice libero', async () => {
      mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
      const start = '2026-07-30T13:30:00+02:00'; // 13:30-14:00, dentro la pausa
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'check_availability', args: { service: 'Taglio', start } }])
        )
        .mockResolvedValueOnce(fakeResponse('Siamo in pausa pranzo a quell-ora.'));

      await askReceptionist({ from: '390000000401', text: 'Sei libero alle 13:30?' });

      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'check_availability',
              response: expect.objectContaining({ available: false }),
            },
          },
        ],
      });
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({ pending_proposal: null })
      );
    });

    it('uno slot parzialmente sovrapposto alla pausa (inizia prima, finisce dentro) e non disponibile', async () => {
      mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
      const start = '2026-07-30T12:45:00+02:00'; // 12:45-13:15, a cavallo dell-inizio pausa
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'check_availability', args: { service: 'Taglio', start } }])
        )
        .mockResolvedValueOnce(fakeResponse('Non disponibile.'));

      await askReceptionist({ from: '390000000402', text: 'Sei libero alle 12:45?' });

      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'check_availability',
              response: expect.objectContaining({ available: false }),
            },
          },
        ],
      });
    });

    it('caso limite: uno slot che finisce esattamente all-inizio della pausa e disponibile', async () => {
      mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
      const start = '2026-07-30T12:30:00+02:00'; // 12:30-13:00, finisce esattamente a inizio pausa
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'check_availability', args: { service: 'Taglio', start } }])
        )
        .mockResolvedValueOnce(fakeResponse('Libero, ti va bene?'));

      await askReceptionist({ from: '390000000403', text: 'Sei libero alle 12:30?' });

      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'check_availability',
              response: expect.objectContaining({ available: true }),
            },
          },
        ],
      });
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          pending_proposal: expect.objectContaining({ service: 'Taglio', start }),
        })
      );
    });

    it('caso limite: uno slot che inizia esattamente alla fine della pausa e disponibile', async () => {
      mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
      const start = '2026-07-30T15:00:00+02:00'; // 15:00-15:30, inizia esattamente a fine pausa
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'check_availability', args: { service: 'Taglio', start } }])
        )
        .mockResolvedValueOnce(fakeResponse('Libero, ti va bene?'));

      await askReceptionist({ from: '390000000404', text: 'Sei libero alle 15?' });

      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'check_availability',
              response: expect.objectContaining({ available: true }),
            },
          },
        ],
      });
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          pending_proposal: expect.objectContaining({ service: 'Taglio', start }),
        })
      );
    });

    it('senza pausa configurata, uno slot che Google Calendar dice libero resta disponibile (comportamento invariato)', async () => {
      mockBusinessMaybeSingle.mockResolvedValue({ data: DEFAULT_BUSINESS_ROW, error: null });
      mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
      const start = '2026-07-30T13:30:00+02:00';
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'check_availability', args: { service: 'Taglio', start } }])
        )
        .mockResolvedValueOnce(fakeResponse('Libero, ti va bene?'));

      await askReceptionist({ from: '390000000405', text: 'Sei libero alle 13:30?' });

      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'check_availability',
              response: expect.objectContaining({ available: true }),
            },
          },
        ],
      });
    });
  });

  describe('guardrail di conferma su book_appointment', () => {
    const start = '2026-07-30T14:00:00+02:00';

    it('rifiuta la prenotazione se il messaggio non e riconoscibile come conferma, anche se la proposta in sospeso corrisponde (bug riprodotto)', async () => {
      // Caso reale trovato in produzione: il cliente ripete la stessa
      // domanda (probabile consegna duplicata da Meta), non conferma nulla
      // — ma una proposta in sospeso corrispondente esiste gia'.
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Ti andrebbe bene domani alle 15?'));

      const { reply } = await askReceptionist({
        from: '390000000010',
        text: 'Sei libero domani alle 15 per un taglio?',
      });

      expect(mockBookAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'book_appointment',
              response: {
                success: false,
                needsSeparateConfirmation: true,
                reason: expect.any(String),
              },
            },
          },
        ],
      });
      // Questo e' esattamente il caso segnalato in produzione: il tool
      // rifiuta correttamente, ma senza questa protezione il testo del
      // modello poteva comunque affermare "e' confermato". Il codice ora
      // decide il testo finale per questo esito, non il modello.
      expect(reply).toBe(
        'Non ho ricevuto una conferma chiara e collegata a una proposta specifica. Puoi confermare di nuovo, in modo esplicito (es. "si, confermo"), in un prossimo messaggio?'
      );
    });

    it('rifiuta la prenotazione se non esiste una proposta in sospeso corrispondente, anche con un messaggio affermativo', async () => {
      // Nessuna riga (default: pending_proposal assente) — un "si" da solo
      // non basta se non e' collegato a una vera proposta precedente.
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Di che orario stiamo parlando?'));

      await askReceptionist({ from: '390000000011', text: 'Si, confermo' });

      expect(mockBookAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'book_appointment',
              response: expect.objectContaining({ success: false, needsSeparateConfirmation: true }),
            },
          },
        ],
      });
    });

    it('rifiuta la prenotazione se la proposta in sospeso e scaduta', async () => {
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start, 120));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio' } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Vuoi che ricontrolliamo la disponibilita?'));

      await askReceptionist({ from: '390000000012', text: 'Si, confermo' });

      expect(mockBookAppointment).not.toHaveBeenCalled();
    });

    it('prenota se il messaggio e una conferma affermativa collegata a una proposta in sospeso corrispondente', async () => {
      mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-2' });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start, 2));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio - Mario' } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Prenotato!'));

      const result = await askReceptionist({ from: '390000000013', text: 'Va bene, confermo' });

      expect(mockBookAppointment).toHaveBeenCalledWith('fake-calendar-client',
        start,
        expectedEnd(start, 30),
        'Taglio - Mario',
        'Cliente: +390000000013 · Prenotato via WhatsApp'
      );
      // Ricevuta visiva per la chat web (card di conferma): valorizzata
      // solo dopo una scrittura reale riuscita, mai dedotta dal testo.
      expect(result.bookingConfirmed).toEqual({
        service: 'Taglio',
        dateTime: expect.any(String),
        action: 'created',
      });
      expect(result.awaitingConfirmation).toBe(false);
    });

    it('bug corretto: rifiuta la scrittura se lo slot e stato occupato nel frattempo, senza fidarsi ciecamente della proposta in sospeso', async () => {
      // pendingProposal puo' avere fino a 30 minuti: in quella finestra
      // qualcun altro puo' aver preso esattamente questo slot. Prima di
      // questo fix, book_appointment scriveva senza mai riverificare.
      mockCheckAvailability.mockResolvedValue({ available: false, busy: ['occupato nel frattempo'] });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start, 2));
      mockSendMessage.mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio - Mario' } },
        ])
      );

      const result = await askReceptionist({ from: '390000000013', text: 'Va bene, confermo' });

      expect(mockBookAppointment).not.toHaveBeenCalled();
      expect(result.bookingConfirmed).toBeNull();
    });

    it('bug corretto: rifiuta una seconda prenotazione lo stesso giorno per lo stesso cliente, anche a un orario diverso', async () => {
      // Bug reale riprodotto: lo stesso numero prenotava piu volte lo
      // stesso giorno (anche a orari diversi tra loro) perche' nessun
      // controllo lo impediva a livello di regola del salone.
      mockAppointmentsOrder.mockResolvedValue({
        data: [appointmentRow({ start_time: '2026-07-30T09:00:00+02:00' })],
        error: null,
      });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', start, 2));
      mockSendMessage.mockResolvedValueOnce(
        fakeResponse('', [
          { name: 'book_appointment', args: { service: 'Taglio', start, summary: 'Taglio - Mario' } },
        ])
      );

      const result = await askReceptionist({ from: '390000000013', text: 'Va bene, confermo' });

      // Controllo economico (solo Supabase): non deve nemmeno arrivare a
      // interrogare di nuovo il calendario per una prenotazione che va
      // comunque rifiutata.
      expect(mockCheckAvailability).not.toHaveBeenCalled();
      expect(mockBookAppointment).not.toHaveBeenCalled();
      expect(result.bookingConfirmed).toBeNull();
    });

    it('check_availability libero imposta una proposta in sospeso, persistita su Supabase', async () => {
      mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'check_availability', args: { service: 'Taglio', start } }])
        )
        .mockResolvedValueOnce(fakeResponse('Libero, ti va bene?'));

      const result = await askReceptionist({ from: '390000000014', text: 'Sei libero alle 14?' });

      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          pending_proposal: expect.objectContaining({ service: 'Taglio', start }),
        })
      );
      // Stesso valore appena persistito su Supabase (pending_proposal non
      // null), non ricalcolato: awaitingConfirmation e' true di conseguenza.
      expect(result.awaitingConfirmation).toBe(true);
      expect(result.bookingConfirmed).toBeNull();
    });

    it('check_availability occupato azzera la proposta in sospeso', async () => {
      // Anche se ne esisteva gia' una (da un turno precedente), il nuovo
      // controllo occupato la rende non piu' il contesto attivo.
      mockSessionMaybeSingle.mockResolvedValue(
        sessionWithPendingProposal('Taglio', '2026-07-30T10:00:00+02:00')
      );
      mockCheckAvailability.mockResolvedValue({ available: false, busy: ['occupato'] });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'check_availability', args: { service: 'Taglio', start } }])
        )
        .mockResolvedValueOnce(fakeResponse('Occupato, ti va un altro orario?'));

      await askReceptionist({ from: '390000000015', text: 'Sei libero alle 14?' });

      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({ pending_proposal: null })
      );
    });

    it('bug riprodotto: il modello riceve available:false esplicito, non solo busy grezzo da interpretare', async () => {
      // Caso reale segnalato: slot richiesto identico a una fascia busy,
      // e il modello aveva comunque scritto "siamo liberi!" leggendo male
      // gli orari grezzi. Ora checkAvailability calcola available da sola
      // e il modello riceve quel booleano gia' pronto.
      const requestedStart = '2026-07-26T12:00:00+02:00';
      mockCheckAvailability.mockResolvedValue({
        available: false,
        busy: [{ start: '2026-07-26T10:00:00Z', end: '2026-07-26T10:30:00Z' }],
      });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'check_availability', args: { service: 'Taglio', start: requestedStart } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Mi dispiace, quello slot e occupato.'));

      await askReceptionist({ from: '390000000019', text: 'Sei libero domani alle 12?' });

      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'check_availability',
              response: {
                available: false,
                busy: [{ start: '2026-07-26T10:00:00Z', end: '2026-07-26T10:30:00Z' }],
              },
            },
          },
        ],
      });
    });

    it('un messaggio che chiede un orario diverso non conferma, e il nuovo check_availability sovrascrive la proposta in sospeso', async () => {
      const oldStart = '2026-07-30T14:00:00+02:00';
      const newStart = '2026-07-30T16:00:00+02:00';
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', oldStart));
      mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'check_availability', args: { service: 'Taglio', start: newStart } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Alle 16 va bene?'));

      await askReceptionist({ from: '390000000016', text: 'puoi fare le 16 invece?' });

      expect(mockCheckAvailability).toHaveBeenCalledWith('fake-calendar-client', newStart, expectedEnd(newStart, 30));
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          pending_proposal: expect.objectContaining({ service: 'Taglio', start: newStart }),
        })
      );
    });

    it('rifiuta di proposito una conferma genuina ma troppo lunga (bias verso il rifiuto, non un bug)', async () => {
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio e barba', start));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            {
              name: 'book_appointment',
              args: { service: 'Taglio e barba', start, summary: 'Taglio e barba' },
            },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Puoi confermare in modo piu breve?'));

      await askReceptionist({
        from: '390000000017',
        text: 'Si, va benissimo, confermo pure il taglio e barba per domani alle 15 grazie mille',
      });

      expect(mockBookAppointment).not.toHaveBeenCalled();
    });
  });

  describe('reschedule_appointment', () => {
    const newStart = '2026-08-03T16:00:00+02:00';

    it('risponde onestamente se non risulta nessun appuntamento attivo', async () => {
      mockAppointmentsOrder.mockResolvedValue({ data: [], error: null });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Non risulta nessun appuntamento a tuo nome.'));

      const { reply } = await askReceptionist({
        from: '391100000001',
        text: 'Vorrei spostare il mio appuntamento',
      });

      expect(mockRescheduleAppointment).not.toHaveBeenCalled();
      // "Nessun appuntamento trovato" non e' un tentativo di scrittura
      // fallito: non c'era nessuna proposta da confermare, quindi il
      // testo resta al modello (a differenza di needsSeparateConfirmation/
      // needsEscalation/un vero fallimento tecnico).
      expect(reply).toBe('Non risulta nessun appuntamento a tuo nome.');
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'reschedule_appointment',
              response: expect.objectContaining({ success: false }),
            },
          },
        ],
      });
    });

    it('chiede una sola volta di chiarire se il cliente ha piu di un appuntamento attivo', async () => {
      mockAppointmentsOrder.mockResolvedValue({
        data: [
          appointmentRow({ id: 'a1', service_name: 'Taglio' }),
          appointmentRow({ id: 'a2', service_name: 'Barba', start_time: new Date(Date.now() + 72 * 3_600_000).toISOString() }),
        ],
        error: null,
      });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Ne hai due: taglio o barba, quale vuoi spostare?'));

      await askReceptionist({ from: '391100000002', text: 'Vorrei spostare il mio appuntamento' });

      expect(mockRescheduleAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'reschedule_appointment',
              response: expect.objectContaining({
                needsClarification: true,
                appointments: [
                  { service: 'Taglio', start: expect.any(String), ref: expect.any(String) },
                  { service: 'Barba', start: expect.any(String), ref: expect.any(String) },
                ],
              }),
            },
          },
        ],
      });
    });

    it('al primo contatto restituisce i dati dell-appuntamento invece di prenotare, senza confondersi con needsSeparateConfirmation', async () => {
      const appt = appointmentRow();
      mockAppointmentsOrder.mockResolvedValue({ data: [appt], error: null });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Controllo la disponibilita di quel nuovo orario.'));

      await askReceptionist({
        from: '391100000003',
        text: 'Vorrei spostare il mio taglio a lunedi alle 16',
      });

      expect(mockRescheduleAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'reschedule_appointment',
              response: expect.objectContaining({
                appointmentFound: {
                  service: 'Taglio',
                  currentStart: expect.any(String),
                  ref: appt.id,
                },
              }),
            },
          },
        ],
      });
    });

    it('bug riprodotto: un appuntamento a mezzogiorno ora di Roma (estate) viene mostrato al modello come 12:00, non come l-orario UTC grezzo', async () => {
      // 2027-08-10T10:00:00Z e' esattamente mezzogiorno a Roma in agosto
      // (CEST, +02:00): e' l'errore reale che si e' verificato — il modello
      // ha visto un valore in UTC, l'ha interpretato come locale, e ha
      // riscritto un timestamp con l'offset sbagliato per riferirsi allo
      // stesso appuntamento in seguito. Data fissata nel futuro (non
      // relativa a "adesso") per restare inequivocabilmente in piena
      // estate/CEST, a prescindere da quando gira la suite.
      const noon = appointmentRow({ start_time: '2027-08-10T10:00:00.000Z' });
      mockAppointmentsOrder.mockResolvedValue({ data: [noon], error: null });
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Controllo la disponibilita.'));

      await askReceptionist({
        from: '391100000040',
        text: 'Vorrei spostare il mio appuntamento delle 12',
      });

      const response =
        mockSendMessage.mock.calls[1][0].message[0].functionResponse.response;
      expect(response.appointmentFound.currentStart).toContain('12:00');
      // Il riferimento che il modello deve ripetere e' l'id, non un
      // orario: non c'e' nessun timestamp da poter riscrivere male.
      expect(response.appointmentFound.ref).toBe(noon.id);
    });

    it('con un solo appuntamento attivo il flusso resta invariato: mai needsClarification, mai bisogno di appointment_ref', async () => {
      const appt = appointmentRow();
      mockAppointmentsOrder.mockResolvedValue({ data: [appt], error: null });
      mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
      mockRescheduleAppointment.mockResolvedValue({ success: true });

      // Primo contatto: nessun appointment_ref passato dal modello, perche'
      // non c'e' nessuna ambiguita' da risolvere.
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Controllo la disponibilita.'));

      const { reply: firstReply } = await askReceptionist({
        from: '391100000030',
        text: 'Vorrei spostare il mio appuntamento a lunedi alle 16',
      });

      expect(firstReply).not.toMatch(/quale/i);
      expect(mockRescheduleAppointment).not.toHaveBeenCalled();
      const firstCallResponse = mockSendMessage.mock.calls[1][0].message[0].functionResponse.response;
      expect(firstCallResponse.needsClarification).toBeUndefined();

      // Turno di conferma, sempre senza appointment_ref: la proposta in
      // sospeso impostata da check_availability al turno precedente basta
      // da sola perche' c'e' un solo appuntamento attivo.
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', newStart, 2));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Spostato!'));

      const { reply: secondReply } = await askReceptionist({ from: '391100000030', text: 'Si, confermo' });

      expect(mockRescheduleAppointment).toHaveBeenCalledWith('fake-calendar-client', 
        'evt-original-1',
        newStart,
        expectedEnd(newStart, 30)
      );
      expect(secondReply).toBe('Spostato!');
    });

    it('domanda invece di conferma: rifiuta lo spostamento anche con una proposta in sospeso corrispondente', async () => {
      mockAppointmentsOrder.mockResolvedValue({ data: [appointmentRow()], error: null });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', newStart));
      // Il modello (mockato) scrive comunque una frase di successo: e'
      // esattamente il bug segnalato in produzione. Il codice deve
      // sovrascriverla, non fidarsene.
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Fatto, appuntamento spostato con successo!'));

      const { reply } = await askReceptionist({ from: '391100000004', text: 'Alle 16 siete liberi?' });

      expect(mockRescheduleAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'reschedule_appointment',
              response: expect.objectContaining({ success: false, needsSeparateConfirmation: true }),
            },
          },
        ],
      });
      expect(reply).toBe(
        'Non ho ricevuto una conferma chiara e collegata a una proposta specifica. Puoi confermare di nuovo, in modo esplicito (es. "si, confermo"), in un prossimo messaggio?'
      );
    });

    it('cambio di richiesta: rifiuta lo spostamento se il cliente cambia idea invece di confermare', async () => {
      mockAppointmentsOrder.mockResolvedValue({ data: [appointmentRow()], error: null });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', newStart));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Va bene, controllo un altro orario.'));

      await askReceptionist({
        from: '391100000005',
        text: 'No aspetta, preferirei cambiare giorno',
      });

      expect(mockRescheduleAppointment).not.toHaveBeenCalled();
    });

    it('conferma valida: sposta davvero, aggiorna appointments e avvisa il professionista', async () => {
      const originalAppointment = appointmentRow();
      mockAppointmentsOrder.mockResolvedValue({ data: [originalAppointment], error: null });
      mockRescheduleAppointment.mockResolvedValue({ success: true });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', newStart, 2));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Spostato!'));

      const result = await askReceptionist({ from: '391100000006', text: 'Si, va bene, confermo' });

      expect(mockRescheduleAppointment).toHaveBeenCalledWith('fake-calendar-client',
        'evt-original-1',
        newStart,
        expectedEnd(newStart, 30)
      );
      expect(mockAppointmentsUpdateEq).toHaveBeenCalledWith('id', 'appt-1');
      expect(mockNotifyOwner).toHaveBeenCalledWith(
        expect.objectContaining({ ownerPhoneNumber: '+390000000000' }),
        expect.stringContaining('391100000006')
      );
      // Bug corretto: l-orario era l-ISO grezzo, non leggibile.
      const [, ownerMessage] = mockNotifyOwner.mock.calls[0];
      expect(ownerMessage).toContain('16:00 del 03-08-2026');
      expect(ownerMessage).not.toContain(newStart);
      // Broadcast a tutti i clienti con le notifiche attive: sul VECCHIO
      // orario (quello liberato), mai su quello nuovo (appena occupato).
      expect(mockBroadcastFreedSlot).toHaveBeenCalledWith(
        expect.objectContaining({ ownerPhoneNumber: '+390000000000' }),
        { serviceName: 'Taglio', startTime: originalAppointment.start_time }
      );
      expect(result.bookingConfirmed).toEqual({
        service: 'Taglio',
        dateTime: expect.any(String),
        action: 'rescheduled',
      });
      // Per il resoconto admin: registra il vecchio e il nuovo orario.
      expect(mockLogAppointmentEvent).toHaveBeenCalledWith({
        businessId: 'biz-1',
        eventType: 'rescheduled',
        actor: 'client_chat',
        phoneNumber: '391100000006',
        clientName: 'Cliente Test',
        serviceName: 'Taglio',
        startTime: newStart,
        previousStartTime: originalAppointment.start_time,
      });
    });

    it('avvisa il professionista con un messaggio distinto se il calendario riesce ma l-aggiornamento di appointments fallisce', async () => {
      mockAppointmentsOrder.mockResolvedValue({ data: [appointmentRow()], error: null });
      mockRescheduleAppointment.mockResolvedValue({ success: true });
      mockAppointmentsUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', newStart, 2));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Spostato!'));

      const { reply } = await askReceptionist({ from: '391100000009', text: 'Si, va bene, confermo' });

      // Il cliente non deve accorgersi di nulla: il calendario ha gia'
      // il nuovo orario, quindi la risposta resta positiva.
      expect(reply).toBe('Spostato!');
      expect(mockNotifyOwner).toHaveBeenCalledTimes(1);
      const [, ownerMessage] = mockNotifyOwner.mock.calls[0];
      expect(ownerMessage).toMatch(/attenzione/i);
      expect(ownerMessage).toMatch(/391100000009/);
      expect(ownerMessage).not.toMatch(/non salvato nel sistema/i);
      expect(ownerMessage).toContain('16:00 del 03-08-2026');
      expect(ownerMessage).not.toContain(newStart);
    });

    it('preavviso insufficiente: non sposta nulla e richiede l-intervento del professionista', async () => {
      mockAppointmentsOrder.mockResolvedValue({
        data: [appointmentRow({ start_time: new Date(Date.now() + 2 * 3_600_000).toISOString() })],
        error: null,
      });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', newStart, 2));
      // Anche qui il modello (mockato) potrebbe scrivere qualunque cosa,
      // inclusa una falsa conferma: il codice deve imporre il testo
      // onesto a prescindere.
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Spostato, ci vediamo al nuovo orario!'));

      const { reply } = await askReceptionist({ from: '391100000007', text: 'Si, va bene, confermo' });

      expect(mockRescheduleAppointment).not.toHaveBeenCalled();
      expect(mockNotifyOwner).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'reschedule_appointment',
              response: expect.objectContaining({ success: false, needsEscalation: true }),
            },
          },
        ],
      });
      expect(reply).toBe(
        "Per questa richiesta serve l'intervento diretto del professionista: ti ricontattera' al piu' presto per sistemarla."
      );
    });

    it('bug riprodotto: appuntamenti duplicati (stesso servizio, stesso orario) causano escalation onesta, non il fallimento generico', async () => {
      const duplicateStart = new Date(Date.now() + 48 * 3_600_000).toISOString();
      mockAppointmentsOrder.mockResolvedValue({
        data: [
          appointmentRow({ id: 'appt-d1', calendar_event_id: 'evt-d1', start_time: duplicateStart }),
          appointmentRow({ id: 'appt-d2', calendar_event_id: 'evt-d2', start_time: duplicateStart }),
          appointmentRow({ id: 'appt-d3', calendar_event_id: 'evt-d3', start_time: duplicateStart }),
        ],
        error: null,
      });
      mockSendMessage.mockResolvedValueOnce(
        fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
      );

      const { reply } = await askReceptionist({ from: '391100000099', text: 'Si, confermo' });

      expect(mockRescheduleAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'reschedule_appointment',
              response: expect.objectContaining({ success: false, needsEscalation: true }),
            },
          },
        ],
      });
      expect(reply).toBe(
        "Per questa richiesta serve l'intervento diretto del professionista: ti ricontattera' al piu' presto per sistemarla."
      );
      expect(reply).not.toMatch(/non sono riuscita a completare/i);
    });

    it('bug riprodotto: con due appuntamenti attivi, sposta quello disambiguato dal cliente e non l-altro', async () => {
      const earlier = appointmentRow({
        id: 'appt-11',
        calendar_event_id: 'evt-11',
        start_time: new Date(Date.now() + 24 * 3_600_000).toISOString(),
      });
      const chosen = appointmentRow({
        id: 'appt-12',
        calendar_event_id: 'evt-12',
        start_time: new Date(Date.now() + 25 * 3_600_000).toISOString(),
      });
      // "quello delle 12" e' gia' stato disambiguato in un turno precedente:
      // check_availability ha impostato la proposta in sospeso con
      // appointmentRef = id dell'appuntamento scelto (chosen), non
      // quello dell'altro (earlier).
      mockAppointmentsOrder.mockResolvedValue({ data: [earlier, chosen], error: null });
      mockRescheduleAppointment.mockResolvedValue({ success: true });
      mockSessionMaybeSingle.mockResolvedValue(
        sessionWithPendingProposal('Taglio', newStart, 2, chosen.id)
      );
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            {
              name: 'reschedule_appointment',
              args: { new_start: newStart, appointment_ref: chosen.id },
            },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Spostato!'));

      await askReceptionist({ from: '391100000020', text: 'Si, confermo' });

      expect(mockRescheduleAppointment).toHaveBeenCalledWith('fake-calendar-client', 
        'evt-12',
        newStart,
        expectedEnd(newStart, 30)
      );
      expect(mockRescheduleAppointment).not.toHaveBeenCalledWith(
        'evt-11',
        expect.anything(),
        expect.anything()
      );
      expect(mockAppointmentsUpdateEq).toHaveBeenCalledWith('id', 'appt-12');
    });

    it('appointment_ref che non coincide con quello della proposta in sospeso blocca l-esecuzione, non esegue sull-appuntamento sbagliato', async () => {
      const chosen = appointmentRow({
        id: 'appt-12',
        calendar_event_id: 'evt-12',
        start_time: new Date(Date.now() + 25 * 3_600_000).toISOString(),
      });
      const wrongOne = appointmentRow({
        id: 'appt-11',
        calendar_event_id: 'evt-11',
        start_time: new Date(Date.now() + 24 * 3_600_000).toISOString(),
      });
      // La proposta in sospeso e' stata impostata per l-appuntamento delle
      // 12 (chosen), ma la conferma che arriva ora fa riferimento a un
      // appointment_ref diverso (quello delle 11, wrongOne) — mismatch.
      mockAppointmentsOrder.mockResolvedValue({ data: [wrongOne, chosen], error: null });
      mockSessionMaybeSingle.mockResolvedValue(
        sessionWithPendingProposal('Taglio', newStart, 2, chosen.id)
      );
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            {
              name: 'reschedule_appointment',
              args: { new_start: newStart, appointment_ref: wrongOne.id },
            },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Fammi ricontrollare.'));

      await expect(
        askReceptionist({ from: '391100000022', text: 'Si, confermo' })
      ).resolves.toEqual(expect.objectContaining({ reply: 'Fammi ricontrollare.' }));

      expect(mockRescheduleAppointment).not.toHaveBeenCalled();
      expect(mockAppointmentsUpdateEq).not.toHaveBeenCalled();
      expect(mockNotifyOwner).not.toHaveBeenCalled();
    });

    it('senza appointment_ref su due appuntamenti attivi, richiede di nuovo il chiarimento invece di sceglierne uno a caso', async () => {
      mockAppointmentsOrder.mockResolvedValue({
        data: [
          appointmentRow({ id: 'appt-11', calendar_event_id: 'evt-11' }),
          appointmentRow({
            id: 'appt-12',
            calendar_event_id: 'evt-12',
            start_time: new Date(Date.now() + 72 * 3_600_000).toISOString(),
          }),
        ],
        error: null,
      });
      mockSessionMaybeSingle.mockResolvedValue(sessionWithPendingProposal('Taglio', newStart, 2));
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [{ name: 'reschedule_appointment', args: { new_start: newStart } }])
        )
        .mockResolvedValueOnce(fakeResponse('Quale dei due intendi spostare?'));

      await askReceptionist({ from: '391100000021', text: 'Si, confermo' });

      expect(mockRescheduleAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'reschedule_appointment',
              response: expect.objectContaining({ needsClarification: true }),
            },
          },
        ],
      });
    });
  });

  describe('cancel_appointment', () => {
    it('risponde onestamente se non risulta nessun appuntamento attivo', async () => {
      mockAppointmentsOrder.mockResolvedValue({ data: [], error: null });
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]))
        .mockResolvedValueOnce(fakeResponse('Non risulta nessun appuntamento a tuo nome.'));

      const { reply } = await askReceptionist({
        from: '391200000001',
        text: 'Vorrei cancellare il mio appuntamento',
      });

      expect(mockCancelAppointment).not.toHaveBeenCalled();
      expect(reply).toBe('Non risulta nessun appuntamento a tuo nome.');
    });

    it('chiede una sola volta di chiarire se il cliente ha piu di un appuntamento attivo', async () => {
      mockAppointmentsOrder.mockResolvedValue({
        data: [
          appointmentRow({ id: 'a1', service_name: 'Taglio' }),
          appointmentRow({ id: 'a2', service_name: 'Barba' }),
        ],
        error: null,
      });
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]))
        .mockResolvedValueOnce(fakeResponse('Quale dei due vuoi cancellare?'));

      await askReceptionist({ from: '391200000002', text: 'Vorrei cancellare il mio appuntamento' });

      expect(mockCancelAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'cancel_appointment',
              response: expect.objectContaining({
                needsClarification: true,
                appointments: [
                  { service: 'Taglio', start: expect.any(String), ref: 'a1' },
                  { service: 'Barba', start: expect.any(String), ref: 'a2' },
                ],
              }),
            },
          },
        ],
      });
    });

    it('al primo contatto propone la cancellazione e imposta lui stesso la proposta in sospeso', async () => {
      const appt = appointmentRow();
      mockAppointmentsOrder.mockResolvedValue({ data: [appt], error: null });
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]))
        .mockResolvedValueOnce(fakeResponse('Vuoi che cancelli il tuo taglio?'));

      await askReceptionist({ from: '391200000003', text: 'Vorrei cancellare il mio appuntamento' });

      expect(mockCancelAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'cancel_appointment',
              response: expect.objectContaining({
                appointmentFound: {
                  service: 'Taglio',
                  start: expect.any(String),
                  ref: appt.id,
                },
              }),
            },
          },
        ],
      });
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          pending_proposal: expect.objectContaining({
            service: 'Taglio',
            start: appt.start_time,
            appointmentRef: appt.id,
          }),
        })
      );
    });

    it('con un solo appuntamento attivo il flusso resta invariato: mai needsClarification, mai bisogno di appointment_ref', async () => {
      const appt = appointmentRow();
      mockAppointmentsOrder.mockResolvedValue({ data: [appt], error: null });
      mockCancelAppointment.mockResolvedValue({ success: true });

      // Primo contatto: nessun appointment_ref, non c'e' ambiguita' da
      // risolvere con un solo appuntamento attivo.
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]))
        .mockResolvedValueOnce(fakeResponse('Vuoi che cancelli il tuo taglio?'));

      await askReceptionist({ from: '391200000030', text: 'Vorrei cancellare il mio appuntamento' });

      expect(mockCancelAppointment).not.toHaveBeenCalled();
      const firstCallResponse = mockSendMessage.mock.calls[1][0].message[0].functionResponse.response;
      expect(firstCallResponse.needsClarification).toBeUndefined();

      // Turno di conferma, ancora senza appointment_ref: la proposta in
      // sospeso impostata al turno precedente basta da sola.
      mockSessionMaybeSingle.mockResolvedValue(
        sessionWithPendingCancelProposal(appt.service_name, appt.start_time, appt.id, 2)
      );
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]))
        .mockResolvedValueOnce(fakeResponse('Cancellato!'));

      const { reply } = await askReceptionist({ from: '391200000030', text: 'Si, confermo' });

      expect(mockCancelAppointment).toHaveBeenCalledWith('fake-calendar-client', 'evt-original-1');
      expect(reply).toBe('Cancellato!');
    });

    it('domanda invece di conferma: rifiuta la cancellazione anche con una proposta in sospeso corrispondente', async () => {
      const appt = appointmentRow();
      mockAppointmentsOrder.mockResolvedValue({ data: [appt], error: null });
      mockSessionMaybeSingle.mockResolvedValue(
        sessionWithPendingCancelProposal(appt.service_name, appt.start_time, appt.id)
      );
      // Il modello (mockato) scrive comunque una frase di successo: e'
      // esattamente il bug segnalato in produzione.
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]))
        .mockResolvedValueOnce(fakeResponse('Fatto, cancellato!'));

      const { reply } = await askReceptionist({
        from: '391200000004',
        text: 'Posso davvero cancellarlo?',
      });

      expect(mockCancelAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'cancel_appointment',
              response: expect.objectContaining({ success: false, needsSeparateConfirmation: true }),
            },
          },
        ],
      });
      expect(reply).toBe(
        'Non ho ricevuto una conferma chiara e collegata a una proposta specifica. Puoi confermare di nuovo, in modo esplicito (es. "si, confermo"), in un prossimo messaggio?'
      );
    });

    it('cambio di richiesta: rifiuta la cancellazione se il cliente cambia idea invece di confermare', async () => {
      const appt = appointmentRow();
      mockAppointmentsOrder.mockResolvedValue({ data: [appt], error: null });
      mockSessionMaybeSingle.mockResolvedValue(
        sessionWithPendingCancelProposal(appt.service_name, appt.start_time, appt.id)
      );
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]))
        .mockResolvedValueOnce(fakeResponse('Va bene, lo teniamo.'));

      await askReceptionist({ from: '391200000005', text: 'No, preferisco spostarlo invece' });

      expect(mockCancelAppointment).not.toHaveBeenCalled();
    });

    it('conferma valida: cancella davvero, aggiorna appointments e avvisa il professionista', async () => {
      const appt = appointmentRow();
      mockAppointmentsOrder.mockResolvedValue({ data: [appt], error: null });
      mockCancelAppointment.mockResolvedValue({ success: true });
      mockSessionMaybeSingle.mockResolvedValue(
        sessionWithPendingCancelProposal(appt.service_name, appt.start_time, appt.id, 2)
      );
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]))
        .mockResolvedValueOnce(fakeResponse('Cancellato!'));

      const result = await askReceptionist({ from: '391200000006', text: 'Si, confermo, cancella pure' });

      expect(mockCancelAppointment).toHaveBeenCalledWith('fake-calendar-client', 'evt-original-1');
      expect(mockAppointmentsUpdateEq).toHaveBeenCalledWith('id', 'appt-1');
      expect(mockNotifyOwner).toHaveBeenCalledWith(
        expect.objectContaining({ ownerPhoneNumber: '+390000000000' }),
        expect.stringContaining('391200000006')
      );
      // Bug corretto: l-orario era l-ISO grezzo, non leggibile.
      const [, ownerMessage] = mockNotifyOwner.mock.calls[0];
      expect(ownerMessage).toContain(formatOwnerDateTime(appt.start_time, 'Europe/Rome'));
      expect(ownerMessage).not.toContain(appt.start_time);
      expect(result.bookingConfirmed).toEqual({
        service: appt.service_name,
        dateTime: expect.any(String),
        action: 'cancelled',
      });
      // Per il resoconto admin.
      expect(mockLogAppointmentEvent).toHaveBeenCalledWith({
        businessId: 'biz-1',
        eventType: 'cancelled',
        actor: 'client_chat',
        phoneNumber: '391200000006',
        clientName: 'Cliente Test',
        serviceName: appt.service_name,
        startTime: appt.start_time,
      });
      // Broadcast a tutti i clienti con le notifiche attive.
      expect(mockBroadcastFreedSlot).toHaveBeenCalledWith(
        expect.objectContaining({ ownerPhoneNumber: '+390000000000' }),
        { serviceName: appt.service_name, startTime: appt.start_time }
      );
    });

    it('avvisa il professionista con un messaggio distinto se il calendario riesce ma l-aggiornamento di appointments fallisce', async () => {
      const appt = appointmentRow();
      mockAppointmentsOrder.mockResolvedValue({ data: [appt], error: null });
      mockCancelAppointment.mockResolvedValue({ success: true });
      mockAppointmentsUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });
      mockSessionMaybeSingle.mockResolvedValue(
        sessionWithPendingCancelProposal(appt.service_name, appt.start_time, appt.id, 2)
      );
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]))
        .mockResolvedValueOnce(fakeResponse('Cancellato!'));

      const { reply } = await askReceptionist({ from: '391200000009', text: 'Si, confermo, cancella pure' });

      // Il cliente non deve accorgersi di nulla: il calendario ha gia'
      // rimosso l'evento, quindi la risposta resta positiva.
      expect(reply).toBe('Cancellato!');
      expect(mockNotifyOwner).toHaveBeenCalledTimes(1);
      const [, ownerMessage] = mockNotifyOwner.mock.calls[0];
      expect(ownerMessage).toMatch(/attenzione/i);
      expect(ownerMessage).toMatch(/391200000009/);
      expect(ownerMessage).toMatch(/ancora attivo/i);
      expect(ownerMessage).toContain(formatOwnerDateTime(appt.start_time, 'Europe/Rome'));
      expect(ownerMessage).not.toContain(appt.start_time);
    });

    it('preavviso insufficiente: non cancella nulla e richiede l-intervento del professionista', async () => {
      const appt = appointmentRow({ start_time: new Date(Date.now() + 2 * 3_600_000).toISOString() });
      mockAppointmentsOrder.mockResolvedValue({ data: [appt], error: null });
      mockSessionMaybeSingle.mockResolvedValue(
        sessionWithPendingCancelProposal(appt.service_name, appt.start_time, appt.id, 2)
      );
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]))
        .mockResolvedValueOnce(fakeResponse('Cancellato, a presto!'));

      const { reply } = await askReceptionist({
        from: '391200000007',
        text: 'Si, confermo, cancella pure',
      });

      expect(mockCancelAppointment).not.toHaveBeenCalled();
      expect(mockNotifyOwner).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'cancel_appointment',
              response: expect.objectContaining({ success: false, needsEscalation: true }),
            },
          },
        ],
      });
      expect(reply).toBe(
        "Per questa richiesta serve l'intervento diretto del professionista: ti ricontattera' al piu' presto per sistemarla."
      );
    });

    it('bug riprodotto: appuntamenti duplicati (stesso servizio, stesso orario) causano escalation onesta, non il fallimento generico', async () => {
      const duplicateStart = new Date(Date.now() + 48 * 3_600_000).toISOString();
      mockAppointmentsOrder.mockResolvedValue({
        data: [
          appointmentRow({ id: 'appt-d1', calendar_event_id: 'evt-d1', start_time: duplicateStart }),
          appointmentRow({ id: 'appt-d2', calendar_event_id: 'evt-d2', start_time: duplicateStart }),
          appointmentRow({ id: 'appt-d3', calendar_event_id: 'evt-d3', start_time: duplicateStart }),
        ],
        error: null,
      });
      mockSendMessage.mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]));

      const { reply } = await askReceptionist({
        from: '391200000099',
        text: 'Si, confermo, cancella pure',
      });

      expect(mockCancelAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'cancel_appointment',
              response: expect.objectContaining({ success: false, needsEscalation: true }),
            },
          },
        ],
      });
      expect(reply).toBe(
        "Per questa richiesta serve l'intervento diretto del professionista: ti ricontattera' al piu' presto per sistemarla."
      );
      expect(reply).not.toMatch(/non sono riuscita a completare/i);
    });

    it('bug riprodotto: con due appuntamenti attivi, cancella quello disambiguato dal cliente e non l-altro', async () => {
      const earlier = appointmentRow({
        id: 'appt-11',
        calendar_event_id: 'evt-11',
        start_time: new Date(Date.now() + 24 * 3_600_000).toISOString(),
      });
      const chosen = appointmentRow({
        id: 'appt-12',
        calendar_event_id: 'evt-12',
        start_time: new Date(Date.now() + 25 * 3_600_000).toISOString(),
      });
      mockAppointmentsOrder.mockResolvedValue({ data: [earlier, chosen], error: null });
      mockCancelAppointment.mockResolvedValue({ success: true });
      // "quello delle 12" e' gia' stato disambiguato in un turno precedente
      // (una prima chiamata a cancel_appointment con appointment_ref ha
      // impostato la proposta in sospeso su chosen, non su earlier).
      mockSessionMaybeSingle.mockResolvedValue(
        sessionWithPendingCancelProposal(chosen.service_name, chosen.start_time, chosen.id, 2)
      );
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'cancel_appointment', args: { appointment_ref: chosen.id } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Cancellato!'));

      await askReceptionist({ from: '391200000020', text: 'Si, confermo, cancella pure' });

      expect(mockCancelAppointment).toHaveBeenCalledWith('fake-calendar-client', 'evt-12');
      expect(mockCancelAppointment).not.toHaveBeenCalledWith('evt-11');
      expect(mockAppointmentsUpdateEq).toHaveBeenCalledWith('id', 'appt-12');
    });

    it('appointment_ref che non coincide con quello della proposta in sospeso blocca l-esecuzione, non esegue sull-appuntamento sbagliato', async () => {
      const chosen = appointmentRow({
        id: 'appt-12',
        calendar_event_id: 'evt-12',
        start_time: new Date(Date.now() + 25 * 3_600_000).toISOString(),
      });
      const wrongOne = appointmentRow({
        id: 'appt-11',
        calendar_event_id: 'evt-11',
        start_time: new Date(Date.now() + 24 * 3_600_000).toISOString(),
      });
      // La proposta in sospeso e' stata impostata per l-appuntamento delle
      // 12 (chosen), ma la conferma che arriva ora fa riferimento a un
      // appointment_ref diverso (quello delle 11, wrongOne) — mismatch.
      mockAppointmentsOrder.mockResolvedValue({ data: [wrongOne, chosen], error: null });
      mockSessionMaybeSingle.mockResolvedValue(
        sessionWithPendingCancelProposal(chosen.service_name, chosen.start_time, chosen.id, 2)
      );
      mockSendMessage
        .mockResolvedValueOnce(
          fakeResponse('', [
            { name: 'cancel_appointment', args: { appointment_ref: wrongOne.id } },
          ])
        )
        .mockResolvedValueOnce(fakeResponse('Fammi ricontrollare.'));

      await expect(
        askReceptionist({ from: '391200000022', text: 'Si, confermo, cancella pure' })
      ).resolves.toEqual(expect.objectContaining({ reply: 'Fammi ricontrollare.' }));

      expect(mockCancelAppointment).not.toHaveBeenCalled();
      expect(mockAppointmentsUpdateEq).not.toHaveBeenCalled();
      expect(mockNotifyOwner).not.toHaveBeenCalled();
    });

    it('senza appointment_ref su due appuntamenti attivi, richiede di nuovo il chiarimento invece di sceglierne uno a caso', async () => {
      mockAppointmentsOrder.mockResolvedValue({
        data: [
          appointmentRow({ id: 'appt-11', calendar_event_id: 'evt-11' }),
          appointmentRow({
            id: 'appt-12',
            calendar_event_id: 'evt-12',
            start_time: new Date(Date.now() + 72 * 3_600_000).toISOString(),
          }),
        ],
        error: null,
      });
      mockSendMessage
        .mockResolvedValueOnce(fakeResponse('', [{ name: 'cancel_appointment', args: {} }]))
        .mockResolvedValueOnce(fakeResponse('Quale dei due intendi cancellare?'));

      await askReceptionist({ from: '391200000021', text: 'Cancella il mio appuntamento' });

      expect(mockCancelAppointment).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
        message: [
          {
            functionResponse: {
              name: 'cancel_appointment',
              response: expect.objectContaining({ needsClarification: true }),
            },
          },
        ],
      });
    });
  });

  describe('getVisibleHistory', () => {
    it('filtra le voci di solo functionCall/functionResponse, mappa model in assistant', async () => {
      mockSessionMaybeSingle.mockResolvedValue({
        data: {
          history: [
            { role: 'user', parts: [{ text: 'Vorrei un taglio' }] },
            { role: 'model', parts: [{ functionCall: { name: 'check_availability', args: {} } }] },
            {
              role: 'user',
              parts: [{ functionResponse: { name: 'check_availability', response: { available: true } } }],
            },
            { role: 'model', parts: [{ text: 'Giovedi alle 14 va bene?' }] },
          ],
          updated_at: new Date().toISOString(),
        },
        error: null,
      });

      const messages = await getVisibleHistory('396200000001');

      expect(messages).toEqual([
        { role: 'user', text: 'Vorrei un taglio' },
        { role: 'assistant', text: 'Giovedi alle 14 va bene?' },
      ]);
    });

    it('restituisce un array vuoto se non esiste ancora una sessione per il numero', async () => {
      mockSessionMaybeSingle.mockResolvedValue({ data: null, error: null });

      const messages = await getVisibleHistory('396200000002');

      expect(messages).toEqual([]);
    });

    it('restituisce un array vuoto se la configurazione del salone non e raggiungibile, nessun errore', async () => {
      mockBusinessMaybeSingle.mockResolvedValue({ data: null, error: { message: 'giu' } });

      const messages = await getVisibleHistory('396200000003');

      expect(messages).toEqual([]);
    });

    it('bug che avrebbe potuto riprodursi: rispetta il reset esistente, non legge la history grezza da Supabase', async () => {
      // Stessa history "azzerabile" gia' coperta in askReceptionist: ultima
      // attivita' in un giorno locale diverso da oggi. Se getVisibleHistory
      // leggesse Supabase direttamente invece di riusare loadSessionState,
      // mostrerebbe ancora questi messaggi vecchi.
      jest.useFakeTimers().setSystemTime(new Date('2026-07-29T08:00:00Z'));
      mockSessionMaybeSingle.mockResolvedValue({
        data: {
          history: [
            { role: 'user', parts: [{ text: 'Ciao' }] },
            { role: 'model', parts: [{ text: 'Ciao! Come posso aiutarti?' }] },
          ],
          updated_at: '2026-07-27T23:00:00Z',
        },
        error: null,
      });

      const messages = await getVisibleHistory('396200000004');

      expect(messages).toEqual([]);
      jest.useRealTimers();
    });
  });
});

describe('deleteConversationSession', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('elimina la riga per numero di telefono e restituisce true', async () => {
    mockSessionDeleteEq.mockResolvedValue({ error: null });

    const ok = await deleteConversationSession('391234567890');

    expect(ok).toBe(true);
    expect(mockSessionDelete).toHaveBeenCalled();
    expect(mockSessionDeleteEq).toHaveBeenCalledWith('phone_number', '391234567890');
  });

  it('restituisce false se la cancellazione fallisce, senza esplodere', async () => {
    mockSessionDeleteEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const ok = await deleteConversationSession('391234567890');

    expect(ok).toBe(false);
  });
});
