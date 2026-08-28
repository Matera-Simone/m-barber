// jest.mock viene "hoistato" sopra qualunque const dichiarata prima di lui
// nello stesso file: i mock vanno quindi creati dentro la factory e
// recuperati dopo con jest.requireMock, non referenziati da variabili
// esterne (altrimenti e' un ReferenceError da temporal dead zone).
jest.mock('@/lib/supabase', () => {
  const mockInsert = jest.fn();
  const mockOrder = jest.fn();
  const mockLimit = jest.fn();
  const mockGt = jest.fn(() => ({ order: mockOrder }));
  // findPastAppointments incatena .lte() poi .order().limit(): percorso
  // dedicato (mockOrderPast/mockLimit), non condiviso con mockOrder (che
  // altrove e' un resolver terminale, non seguito da .limit()).
  const mockOrderPast = jest.fn(() => ({ limit: mockLimit }));
  const mockLte = jest.fn(() => ({ order: mockOrderPast }));
  // findAppointmentsNeedingReminder incatena .is() (reminder_sent_at IS
  // NULL) poi .gte().lt() sull'orario, con .lt() come resolver terminale:
  // percorso dedicato, non condiviso con gli altri sopra (nessuno di loro
  // usa .is()).
  const mockLtReminder = jest.fn();
  const mockGteReminder = jest.fn(() => ({ lt: mockLtReminder }));
  const mockIs = jest.fn(() => ({ gte: mockGteReminder }));
  // findAppointmentsNeedingHourReminder incatena .is() (stesso mock di sopra,
  // sovrascritto nei suoi test) poi .gte().lte() — .lte() come resolver
  // terminale, non .lt(): percorso distinto da quello del promemoria del
  // giorno prima (finestra [start,end] inclusiva, non [start,end) esclusiva).
  const mockLteHour = jest.fn();
  const mockGteHour = jest.fn(() => ({ lte: mockLteHour }));
  // findActiveAppointments incatena .gt() prima di .order(); listConfirmedAppointments
  // chiama .order() direttamente dopo il secondo .eq() — stesso mockOrder, due percorsi
  // diversi a valle.
  const mockEqStatus = jest.fn(() => ({ gt: mockGt, order: mockOrder, lte: mockLte, is: mockIs }));
  // mockOrderToday e' un mock DEDICATO (non il mockOrder condiviso sopra):
  // listTodayAppointments lo chiama come ultimo passo dopo .gte().lt(), e
  // deve risolvere direttamente la Promise, un contratto diverso da
  // mockOrder (che a valle si aspetta ancora .limit() o e' gia' terminale
  // per altri percorsi) — tenerli separati evita che una query si aspetti
  // per errore la forma dell'altra.
  const mockOrderToday = jest.fn();
  const mockLt = jest.fn(() => ({ order: mockOrderToday }));
  const mockGte = jest.fn(() => ({ lt: mockLt }));
  // .order qui accanto a .eq/.gte: listTodayAppointments non filtra piu'
  // per status (bug corretto, vedi CLAUDE.md), quindi chiama .gte()
  // direttamente dopo il solo .eq('business_id', ...) — un livello prima
  // di dove findActiveAppointments/listConfirmedAppointments incatenano
  // il secondo .eq('status', ...).
  const mockEqPhone = jest.fn(() => ({ eq: mockEqStatus, order: mockOrder, gte: mockGte }));
  const mockSelect = jest.fn(() => ({ eq: mockEqPhone }));
  const mockUpdateEq = jest.fn();
  const mockUpdate = jest.fn(() => ({ eq: mockUpdateEq }));
  const mockDeleteEq = jest.fn();
  const mockDelete = jest.fn(() => ({ eq: mockDeleteEq }));
  const mockFrom = jest.fn(() => ({
    insert: mockInsert,
    select: mockSelect,
    update: mockUpdate,
    delete: mockDelete,
  }));

  return {
    supabase: { from: mockFrom },
    __mocks: {
      mockFrom,
      mockInsert,
      mockOrder,
      mockLimit,
      mockGt,
      mockLte,
      mockOrderPast,
      mockEqStatus,
      mockEqPhone,
      mockSelect,
      mockUpdateEq,
      mockUpdate,
      mockDeleteEq,
      mockDelete,
      mockGte,
      mockLt,
      mockOrderToday,
      mockIs,
      mockGteReminder,
      mockLtReminder,
      mockGteHour,
      mockLteHour,
    },
  };
});

import {
  cancelAppointmentRecord,
  deleteAppointmentsForPhone,
  findAppointmentsNeedingHourReminder,
  findAppointmentsNeedingReminder,
  findPastAppointments,
  findUniqueActiveAppointment,
  groupUpcomingAppointmentsByDay,
  hasActiveAppointmentOnDay,
  insertAppointment,
  listConfirmedAppointments,
  listTodayAppointments,
  markHourReminderSent,
  markReminderSent,
  updateAppointmentTime,
} from '@/lib/appointments';
import type { AppointmentListItem } from '@/lib/appointments';
import { todayRangeIso } from '@/lib/recentAppointments';

const {
  mockFrom,
  mockInsert,
  mockOrder,
  mockLimit,
  mockGt,
  mockLte,
  mockOrderPast,
  mockEqStatus,
  mockEqPhone,
  mockUpdateEq,
  mockUpdate,
  mockDeleteEq,
  mockDelete,
  mockGte,
  mockLt,
  mockOrderToday,
  mockIs,
  mockGteReminder,
  mockLtReminder,
  mockGteHour,
  mockLteHour,
} = jest.requireMock('@/lib/supabase').__mocks;

describe('insertAppointment', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('inserisce la riga con status confirmed e restituisce true', async () => {
    mockInsert.mockResolvedValue({ error: null });

    const saved = await insertAppointment({
      businessId: 'biz-1',
      phoneNumber: '391234567890',
      serviceName: 'Taglio',
      durationMinutes: 30,
      calendarEventId: 'evt-1',
      startTime: '2026-08-01T10:00:00+02:00',
      endTime: '2026-08-01T10:30:00+02:00',
      clientName: 'Maria Rossi',
    });

    expect(saved).toBe(true);
    expect(mockFrom).toHaveBeenCalledWith('appointments');
    expect(mockInsert).toHaveBeenCalledWith({
      business_id: 'biz-1',
      phone_number: '391234567890',
      service_name: 'Taglio',
      duration_minutes: 30,
      calendar_event_id: 'evt-1',
      start_time: '2026-08-01T10:00:00+02:00',
      end_time: '2026-08-01T10:30:00+02:00',
      client_name: 'Maria Rossi',
      status: 'confirmed',
    });
  });

  it('non esplode se il salvataggio fallisce, lo logga e restituisce false', async () => {
    mockInsert.mockResolvedValue({ error: { message: 'connessione persa' } });

    const saved = await insertAppointment({
      businessId: 'biz-1',
      phoneNumber: '391234567890',
      serviceName: 'Taglio',
      durationMinutes: 30,
      calendarEventId: 'evt-1',
      startTime: '2026-08-01T10:00:00+02:00',
      endTime: '2026-08-01T10:30:00+02:00',
      clientName: null,
    });

    expect(saved).toBe(false);
  });
});

describe('findUniqueActiveAppointment', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce none se non ci sono appuntamenti confermati futuri', async () => {
    mockOrder.mockResolvedValue({ data: [], error: null });

    const result = await findUniqueActiveAppointment('391234567890');

    expect(result).toEqual({ status: 'none' });
    expect(mockEqPhone).toHaveBeenCalledWith('phone_number', '391234567890');
    expect(mockEqStatus).toHaveBeenCalledWith('status', 'confirmed');
  });

  it('restituisce found con i dati mappati se ce n-e uno solo', async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-1',
          start_time: '2026-08-01T10:00:00+02:00',
        },
      ],
      error: null,
    });

    const result = await findUniqueActiveAppointment('391234567890');

    expect(result).toEqual({
      status: 'found',
      appointment: {
        id: 'appt-1',
        serviceName: 'Taglio',
        durationMinutes: 30,
        calendarEventId: 'evt-1',
        startTime: '2026-08-01T10:00:00+02:00',
      },
    });
  });

  it('restituisce ambiguous con la lista se ce ne sono piu di uno', async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-1',
          start_time: '2026-08-01T10:00:00+02:00',
        },
        {
          id: 'appt-2',
          service_name: 'Barba',
          duration_minutes: 30,
          calendar_event_id: 'evt-2',
          start_time: '2026-08-02T10:00:00+02:00',
        },
      ],
      error: null,
    });

    const result = await findUniqueActiveAppointment('391234567890');

    // Le candidate sono i record completi, non formattati: la
    // presentazione al modello (conversione di fuso orario inclusa) e'
    // responsabilita' del chiamante, non di questa funzione.
    expect(result).toEqual({
      status: 'ambiguous',
      candidates: [
        {
          id: 'appt-1',
          serviceName: 'Taglio',
          durationMinutes: 30,
          calendarEventId: 'evt-1',
          startTime: '2026-08-01T10:00:00+02:00',
        },
        {
          id: 'appt-2',
          serviceName: 'Barba',
          durationMinutes: 30,
          calendarEventId: 'evt-2',
          startTime: '2026-08-02T10:00:00+02:00',
        },
      ],
    });
  });

  it('restituisce none se la query fallisce, senza esplodere', async () => {
    mockOrder.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await findUniqueActiveAppointment('391234567890');

    expect(result).toEqual({ status: 'none' });
  });

  it('con piu di uno attivo, un appointmentRef che combacia (id) bypassa l-ambiguita e trova quello giusto', async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-1',
          start_time: '2026-08-01T11:00:00+02:00',
        },
        {
          id: 'appt-2',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-2',
          start_time: '2026-08-01T12:00:00+02:00',
        },
      ],
      error: null,
    });

    // Confronto per id, non per orario: nessun parsing di date o fuso
    // orario coinvolto in questo match.
    const result = await findUniqueActiveAppointment('391234567890', 'appt-2');

    expect(result).toEqual({
      status: 'found',
      appointment: {
        id: 'appt-2',
        serviceName: 'Taglio',
        durationMinutes: 30,
        calendarEventId: 'evt-2',
        startTime: '2026-08-01T12:00:00+02:00',
      },
    });
  });

  it('con piu di uno attivo, un appointmentRef che non combacia con nessun id ricade su ambiguous invece di scegliere a caso', async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-1',
          start_time: '2026-08-01T11:00:00+02:00',
        },
        {
          id: 'appt-2',
          service_name: 'Barba',
          duration_minutes: 30,
          calendar_event_id: 'evt-2',
          start_time: '2026-08-01T12:00:00+02:00',
        },
      ],
      error: null,
    });

    const result = await findUniqueActiveAppointment('391234567890', 'appt-inesistente');

    expect(result.status).toBe('ambiguous');
  });

  it('bug riprodotto: tre duplicati identici (stesso servizio, stesso orario) sono unresolvable, non ambiguous, gia al primo contatto', async () => {
    const duplicateRow = (id: string, calendarEventId: string) => ({
      id,
      service_name: 'Taglio',
      duration_minutes: 30,
      calendar_event_id: calendarEventId,
      start_time: '2026-08-01T12:00:00+02:00',
    });
    mockOrder.mockResolvedValue({
      data: [
        duplicateRow('appt-1', 'evt-1'),
        duplicateRow('appt-2', 'evt-2'),
        duplicateRow('appt-3', 'evt-3'),
      ],
      error: null,
    });

    const result = await findUniqueActiveAppointment('391234567890');

    expect(result.status).toBe('unresolvable');
    if (result.status === 'unresolvable') {
      expect(result.candidates).toHaveLength(3);
    }
  });

  it('un appointmentRef che isola una riga precisa resta unresolvable se quella riga fa parte di un gruppo di duplicati', async () => {
    const duplicateRow = (id: string, calendarEventId: string) => ({
      id,
      service_name: 'Taglio',
      duration_minutes: 30,
      calendar_event_id: calendarEventId,
      start_time: '2026-08-01T12:00:00+02:00',
    });
    mockOrder.mockResolvedValue({
      data: [duplicateRow('appt-1', 'evt-1'), duplicateRow('appt-2', 'evt-2')],
      error: null,
    });

    // L-id individua tecnicamente una riga precisa, ma non basta: un altro
    // appuntamento attivo condivide esattamente servizio e orario.
    const result = await findUniqueActiveAppointment('391234567890', 'appt-1');

    expect(result.status).toBe('unresolvable');
  });

  it('caso misto: due duplicati piu uno diverso restano ambiguous (il diverso resta scegliibile in sicurezza)', async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-1',
          start_time: '2026-08-01T12:00:00+02:00',
        },
        {
          id: 'appt-2',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-2',
          start_time: '2026-08-01T12:00:00+02:00',
        },
        {
          id: 'appt-3',
          service_name: 'Barba',
          duration_minutes: 30,
          calendar_event_id: 'evt-3',
          start_time: '2026-08-02T09:00:00+02:00',
        },
      ],
      error: null,
    });

    const result = await findUniqueActiveAppointment('391234567890');

    expect(result.status).toBe('ambiguous');
  });

  it('caso misto: se il ref scelto ricade su uno dei due duplicati, diventa unresolvable', async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-1',
          start_time: '2026-08-01T12:00:00+02:00',
        },
        {
          id: 'appt-2',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-2',
          start_time: '2026-08-01T12:00:00+02:00',
        },
        {
          id: 'appt-3',
          service_name: 'Barba',
          duration_minutes: 30,
          calendar_event_id: 'evt-3',
          start_time: '2026-08-02T09:00:00+02:00',
        },
      ],
      error: null,
    });

    const result = await findUniqueActiveAppointment('391234567890', 'appt-2');

    expect(result.status).toBe('unresolvable');
  });

  it('caso misto: se il ref scelto e quello genuinamente diverso, resta found normalmente', async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-1',
          start_time: '2026-08-01T12:00:00+02:00',
        },
        {
          id: 'appt-2',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-2',
          start_time: '2026-08-01T12:00:00+02:00',
        },
        {
          id: 'appt-3',
          service_name: 'Barba',
          duration_minutes: 30,
          calendar_event_id: 'evt-3',
          start_time: '2026-08-02T09:00:00+02:00',
        },
      ],
      error: null,
    });

    const result = await findUniqueActiveAppointment('391234567890', 'appt-3');

    expect(result).toEqual({
      status: 'found',
      appointment: {
        id: 'appt-3',
        serviceName: 'Barba',
        durationMinutes: 30,
        calendarEventId: 'evt-3',
        startTime: '2026-08-02T09:00:00+02:00',
      },
    });
  });
});

describe('findPastAppointments', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce gli appuntamenti passati mappati, piu recenti prima, con il limite richiesto', async () => {
    mockLimit.mockResolvedValue({
      data: [
        {
          id: 'appt-vecchio',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-1',
          start_time: '2026-01-15T10:00:00+02:00',
        },
      ],
      error: null,
    });

    const result = await findPastAppointments('391234567890', 5);

    expect(mockFrom).toHaveBeenCalledWith('appointments');
    expect(mockEqPhone).toHaveBeenCalledWith('phone_number', '391234567890');
    expect(mockEqStatus).toHaveBeenCalledWith('status', 'confirmed');
    expect(mockLte).toHaveBeenCalledWith('start_time', expect.any(String));
    expect(mockOrderPast).toHaveBeenCalledWith('start_time', { ascending: false });
    expect(mockLimit).toHaveBeenCalledWith(5);
    expect(result).toEqual([
      {
        id: 'appt-vecchio',
        serviceName: 'Taglio',
        durationMinutes: 30,
        calendarEventId: 'evt-1',
        startTime: '2026-01-15T10:00:00+02:00',
      },
    ]);
  });

  it('restituisce un array vuoto (non esplode) se la query fallisce', async () => {
    mockLimit.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await findPastAppointments('391234567890', 5);

    expect(result).toEqual([]);
  });
});

describe('hasActiveAppointmentOnDay', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce true se il cliente ha gia un appuntamento attivo quel giorno, in qualunque orario', async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-1',
          start_time: '2026-08-11T09:00:00+02:00',
        },
      ],
      error: null,
    });

    const result = await hasActiveAppointmentOnDay('391234567890', '2026-08-11', 'Europe/Rome');

    expect(result).toBe(true);
  });

  it('restituisce false se gli appuntamenti attivi del cliente cadono su altri giorni', async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-1',
          start_time: '2026-08-12T09:00:00+02:00',
        },
      ],
      error: null,
    });

    const result = await hasActiveAppointmentOnDay('391234567890', '2026-08-11', 'Europe/Rome');

    expect(result).toBe(false);
  });

  it('restituisce false se il cliente non ha nessun appuntamento attivo', async () => {
    mockOrder.mockResolvedValue({ data: [], error: null });

    const result = await hasActiveAppointmentOnDay('391234567890', '2026-08-11', 'Europe/Rome');

    expect(result).toBe(false);
  });

  it('confronta il giorno nel fuso del salone, non sulla sola data UTC', async () => {
    // 23:30 UTC dell'11 agosto e' gia' mezzanotte passata (00:30) del 12
    // agosto a Roma (UTC+2 in agosto): il confronto deve usare il giorno
    // locale, non la data UTC grezza.
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          duration_minutes: 30,
          calendar_event_id: 'evt-1',
          start_time: '2026-08-11T23:30:00Z',
        },
      ],
      error: null,
    });

    const result = await hasActiveAppointmentOnDay('391234567890', '2026-08-12', 'Europe/Rome');

    expect(result).toBe(true);
  });
});

describe('updateAppointmentTime', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('aggiorna orario e durata della riga corretta e restituisce true', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    const saved = await updateAppointmentTime(
      'appt-1',
      '2026-08-03T16:00:00+02:00',
      '2026-08-03T16:30:00+02:00',
      30
    );

    expect(saved).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        start_time: '2026-08-03T16:00:00+02:00',
        end_time: '2026-08-03T16:30:00+02:00',
        duration_minutes: 30,
      })
    );
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'appt-1');
  });

  it('non esplode se l-aggiornamento fallisce, lo logga e restituisce false', async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const saved = await updateAppointmentTime(
      'appt-1',
      '2026-08-03T16:00:00+02:00',
      '2026-08-03T16:30:00+02:00',
      30
    );

    expect(saved).toBe(false);
  });
});

describe('findAppointmentsNeedingReminder', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('filtra per salone, confermati, senza promemoria gia mandato, e mappa il risultato', async () => {
    mockLtReminder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          phone_number: '391234567890',
          service_name: 'Taglio',
          start_time: '2026-08-28T09:00:00+02:00',
        },
      ],
      error: null,
    });

    const result = await findAppointmentsNeedingReminder('biz-1', '2026-08-28', 'Europe/Rome');

    expect(mockFrom).toHaveBeenCalledWith('appointments');
    expect(mockEqPhone).toHaveBeenCalledWith('business_id', 'biz-1');
    expect(mockEqStatus).toHaveBeenCalledWith('status', 'confirmed');
    expect(mockIs).toHaveBeenCalledWith('reminder_sent_at', null);
    expect(mockGteReminder).toHaveBeenCalledWith('start_time', expect.any(String));
    expect(mockLtReminder).toHaveBeenCalledWith('start_time', expect.any(String));
    expect(result).toEqual([
      {
        id: 'appt-1',
        phoneNumber: '391234567890',
        serviceName: 'Taglio',
        startTime: '2026-08-28T09:00:00+02:00',
      },
    ]);
  });

  it('il confine [inizio, fine) copre esattamente 24 ore, il giorno dopo calcolato con addDaysToDayKey', async () => {
    mockLtReminder.mockResolvedValue({ data: [], error: null });

    await findAppointmentsNeedingReminder('biz-1', '2026-08-28', 'Europe/Rome');

    const startIso = mockGteReminder.mock.calls[0][1];
    const endIso = mockLtReminder.mock.calls[0][1];

    expect(new Date(endIso).getTime() - new Date(startIso).getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('restituisce un array vuoto (non esplode) se la query fallisce', async () => {
    mockLtReminder.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await findAppointmentsNeedingReminder('biz-1', '2026-08-28', 'Europe/Rome');

    expect(result).toEqual([]);
  });
});

describe('markReminderSent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('imposta reminder_sent_at per la riga corretta e restituisce true', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    const saved = await markReminderSent('appt-1');

    expect(saved).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({ reminder_sent_at: expect.any(String) });
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'appt-1');
  });

  it('non esplode se l-aggiornamento fallisce, lo logga e restituisce false', async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const saved = await markReminderSent('appt-1');

    expect(saved).toBe(false);
  });
});

describe('findAppointmentsNeedingHourReminder', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('filtra per salone, confermati, senza promemoria orario gia mandato, e mappa il risultato', async () => {
    mockIs.mockReturnValue({ gte: mockGteHour });
    mockLteHour.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          phone_number: '391234567890',
          service_name: 'Taglio',
          start_time: '2026-08-28T10:00:00+02:00',
        },
      ],
      error: null,
    });

    const now = new Date('2026-08-28T09:00:00.000Z');
    const result = await findAppointmentsNeedingHourReminder('biz-1', now);

    expect(mockFrom).toHaveBeenCalledWith('appointments');
    expect(mockEqPhone).toHaveBeenCalledWith('business_id', 'biz-1');
    expect(mockEqStatus).toHaveBeenCalledWith('status', 'confirmed');
    expect(mockIs).toHaveBeenCalledWith('hour_reminder_sent_at', null);
    expect(mockGteHour).toHaveBeenCalledWith('start_time', expect.any(String));
    expect(mockLteHour).toHaveBeenCalledWith('start_time', expect.any(String));
    expect(result).toEqual([
      {
        id: 'appt-1',
        phoneNumber: '391234567890',
        serviceName: 'Taglio',
        startTime: '2026-08-28T10:00:00+02:00',
      },
    ]);
  });

  it('la finestra e di 20 minuti, da 50 a 70 minuti da adesso', async () => {
    mockIs.mockReturnValue({ gte: mockGteHour });
    mockLteHour.mockResolvedValue({ data: [], error: null });

    const now = new Date('2026-08-28T09:00:00.000Z');
    await findAppointmentsNeedingHourReminder('biz-1', now);

    const windowStart = mockGteHour.mock.calls[0][1];
    const windowEnd = mockLteHour.mock.calls[0][1];

    expect(new Date(windowStart).getTime() - now.getTime()).toBe(50 * 60 * 1000);
    expect(new Date(windowEnd).getTime() - now.getTime()).toBe(70 * 60 * 1000);
  });

  it('restituisce un array vuoto (non esplode) se la query fallisce', async () => {
    mockIs.mockReturnValue({ gte: mockGteHour });
    mockLteHour.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await findAppointmentsNeedingHourReminder('biz-1', new Date('2026-08-28T09:00:00.000Z'));

    expect(result).toEqual([]);
  });
});

describe('markHourReminderSent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('imposta hour_reminder_sent_at per la riga corretta e restituisce true', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    const saved = await markHourReminderSent('appt-1');

    expect(saved).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({ hour_reminder_sent_at: expect.any(String) });
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'appt-1');
  });

  it('non esplode se l-aggiornamento fallisce, lo logga e restituisce false', async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const saved = await markHourReminderSent('appt-1');

    expect(saved).toBe(false);
  });
});

describe('cancelAppointmentRecord', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('imposta lo status a cancelled per la riga corretta e restituisce true', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    const saved = await cancelAppointmentRecord('appt-1');

    expect(saved).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled' }));
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'appt-1');
  });

  it('non esplode se la cancellazione fallisce, lo logga e restituisce false', async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const saved = await cancelAppointmentRecord('appt-1');

    expect(saved).toBe(false);
  });
});

describe('listConfirmedAppointments', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('mappa le righe in camelCase, filtrate per business e status, senza limite di tempo', async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          phone_number: '391234567890',
          client_name: 'Maria Rossi',
          start_time: '2026-08-01T10:00:00+02:00',
          end_time: '2026-08-01T10:30:00+02:00',
        },
      ],
      error: null,
    });

    const result = await listConfirmedAppointments('biz-1');

    expect(mockFrom).toHaveBeenCalledWith('appointments');
    expect(mockEqPhone).toHaveBeenCalledWith('business_id', 'biz-1');
    expect(mockEqStatus).toHaveBeenCalledWith('status', 'confirmed');
    // Nessun .gt() sul tempo: a differenza di findActiveAppointments, qui
    // vogliamo anche lo storico, non solo gli appuntamenti futuri (il
    // filtro "solo da oggi in poi" per l'agenda della dashboard e'
    // responsabilita' di groupUpcomingAppointmentsByDay, non di questa
    // funzione).
    expect(mockGt).not.toHaveBeenCalled();
    expect(result).toEqual([
      {
        id: 'appt-1',
        serviceName: 'Taglio',
        phoneNumber: '391234567890',
        clientName: 'Maria Rossi',
        startTime: '2026-08-01T10:00:00+02:00',
        endTime: '2026-08-01T10:30:00+02:00',
      },
    ]);
  });

  it('restituisce clientName null per prenotazioni vecchie senza nome salvato', async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          phone_number: '391234567890',
          client_name: null,
          start_time: '2026-08-01T10:00:00+02:00',
          end_time: '2026-08-01T10:30:00+02:00',
        },
      ],
      error: null,
    });

    const result = await listConfirmedAppointments('biz-1');

    expect(result[0].clientName).toBeNull();
  });

  it('restituisce un array vuoto se la query fallisce, senza esplodere', async () => {
    mockOrder.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await listConfirmedAppointments('biz-1');

    expect(result).toEqual([]);
  });
});

describe('listTodayAppointments', () => {
  const TIMEZONE = 'Europe/Rome';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('filtra sul range di oggi nel fuso del salone (bug reale corretto: prima non filtrava affatto per data), ordina per start_time crescente, mappando anche created_at/updated_at', async () => {
    mockOrderToday.mockResolvedValue({
      data: [
        {
          id: 'appt-1',
          service_name: 'Taglio',
          phone_number: '391234567890',
          client_name: 'Maria Rossi',
          start_time: '2026-08-01T10:00:00+02:00',
          end_time: '2026-08-01T10:30:00+02:00',
          created_at: '2026-07-30T09:00:00.000Z',
          updated_at: '2026-07-30T09:00:00.000Z',
          status: 'confirmed',
        },
      ],
      error: null,
    });

    const result = await listTodayAppointments('biz-1', TIMEZONE);
    // Ricalcolato indipendentemente con la stessa funzione condivisa: non
    // un valore hardcoded che diventerebbe silenziosamente obsoleto (e
    // sempre verde per il motivo sbagliato) col passare dei giorni.
    const expectedRange = todayRangeIso(TIMEZONE);

    expect(mockFrom).toHaveBeenCalledWith('appointments');
    expect(mockEqPhone).toHaveBeenCalledWith('business_id', 'biz-1');
    expect(mockEqStatus).not.toHaveBeenCalled();
    expect(mockGte).toHaveBeenCalledWith('start_time', expectedRange.startIso);
    expect(mockLt).toHaveBeenCalledWith('start_time', expectedRange.endIso);
    expect(mockOrderToday).toHaveBeenCalledWith('start_time', { ascending: true });
    expect(result).toEqual([
      {
        id: 'appt-1',
        serviceName: 'Taglio',
        phoneNumber: '391234567890',
        clientName: 'Maria Rossi',
        startTime: '2026-08-01T10:00:00+02:00',
        endTime: '2026-08-01T10:30:00+02:00',
        createdAt: '2026-07-30T09:00:00.000Z',
        updatedAt: '2026-07-30T09:00:00.000Z',
        status: 'confirmed',
      },
    ]);
  });

  it('restituisce un array vuoto se la query fallisce, senza esplodere', async () => {
    mockOrderToday.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await listTodayAppointments('biz-1', TIMEZONE);

    expect(result).toEqual([]);
  });
});

describe('groupUpcomingAppointmentsByDay', () => {
  const TIMEZONE = 'Europe/Rome';

  function item(overrides: Partial<AppointmentListItem>): AppointmentListItem {
    return {
      id: 'appt-1',
      serviceName: 'Taglio',
      phoneNumber: '391234567890',
      clientName: null,
      startTime: '2026-08-01T10:00:00+02:00',
      endTime: '2026-08-01T10:30:00+02:00',
      ...overrides,
    };
  }

  it('scarta i giorni passati e mantiene oggi e il futuro', () => {
    const yesterday = new Date(Date.now() - 24 * 3_600_000).toISOString();
    const inTwoHours = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const tomorrow = new Date(Date.now() + 24 * 3_600_000).toISOString();

    const result = groupUpcomingAppointmentsByDay(
      [
        item({ id: 'past', startTime: yesterday }),
        item({ id: 'today', startTime: inTwoHours }),
        item({ id: 'tomorrow', startTime: tomorrow }),
      ],
      TIMEZONE
    );

    const ids = result.flatMap((group) => group.appointments.map((a) => a.id));
    expect(ids).not.toContain('past');
    expect(ids).toEqual(expect.arrayContaining(['today', 'tomorrow']));
  });

  it('raggruppa per giorno crescente e ordina le prenotazioni di ogni giorno per orario crescente', () => {
    const tomorrow = new Date(Date.now() + 24 * 3_600_000);
    const tomorrowLate = new Date(tomorrow.getTime() + 3_600_000).toISOString();
    const tomorrowEarly = tomorrow.toISOString();
    const dayAfter = new Date(Date.now() + 48 * 3_600_000).toISOString();

    const result = groupUpcomingAppointmentsByDay(
      [
        item({ id: 'day2', startTime: dayAfter }),
        item({ id: 'day1-late', startTime: tomorrowLate }),
        item({ id: 'day1-early', startTime: tomorrowEarly }),
      ],
      TIMEZONE
    );

    expect(result).toHaveLength(2);
    expect(result[0].appointments.map((a) => a.id)).toEqual(['day1-early', 'day1-late']);
    expect(result[1].appointments.map((a) => a.id)).toEqual(['day2']);
    expect(result[0].dayKey < result[1].dayKey).toBe(true);
  });

  it('restituisce un array vuoto se non ci sono prenotazioni future', () => {
    const yesterday = new Date(Date.now() - 24 * 3_600_000).toISOString();

    const result = groupUpcomingAppointmentsByDay([item({ startTime: yesterday })], TIMEZONE);

    expect(result).toEqual([]);
  });

  it('bug riprodotto: due prenotazioni con stesso telefono, servizio e orario sono marcate isDuplicate', () => {
    const sharedStart = new Date(Date.now() + 3 * 3_600_000).toISOString();

    const result = groupUpcomingAppointmentsByDay(
      [
        item({ id: 'dup-1', phoneNumber: '391111111111', serviceName: 'Taglio', startTime: sharedStart }),
        item({ id: 'dup-2', phoneNumber: '391111111111', serviceName: 'Taglio', startTime: sharedStart }),
      ],
      TIMEZONE
    );

    const flagged = result.flatMap((g) => g.appointments).map((a) => [a.id, a.isDuplicate]);
    expect(flagged).toEqual(
      expect.arrayContaining([
        ['dup-1', true],
        ['dup-2', true],
      ])
    );
  });

  it('non marca come duplicato un appuntamento senza corrispondenza esatta di telefono+servizio+orario', () => {
    const sharedStart = new Date(Date.now() + 3 * 3_600_000).toISOString();

    const result = groupUpcomingAppointmentsByDay(
      [
        item({ id: 'a1', phoneNumber: '391111111111', serviceName: 'Taglio', startTime: sharedStart }),
        item({ id: 'a2', phoneNumber: '391111111111', serviceName: 'Barba', startTime: sharedStart }),
        item({
          id: 'a3',
          phoneNumber: '392222222222',
          serviceName: 'Taglio',
          startTime: new Date(Date.now() + 4 * 3_600_000).toISOString(),
        }),
      ],
      TIMEZONE
    );

    const flagged = result.flatMap((g) => g.appointments).map((a) => [a.id, a.isDuplicate]);
    expect(flagged).toEqual(
      expect.arrayContaining([
        ['a1', false],
        ['a2', false],
        ['a3', false],
      ])
    );
  });

  it('un duplicato nel passato non fa scattare isDuplicate su una prenotazione futura genuina', () => {
    const pastDuplicateStart = new Date(Date.now() - 3 * 3_600_000).toISOString();
    const futureStart = new Date(Date.now() + 3 * 3_600_000).toISOString();

    const result = groupUpcomingAppointmentsByDay(
      [
        item({ id: 'past', phoneNumber: '391111111111', serviceName: 'Taglio', startTime: pastDuplicateStart }),
        item({ id: 'future', phoneNumber: '391111111111', serviceName: 'Taglio', startTime: futureStart }),
      ],
      TIMEZONE
    );

    const future = result.flatMap((g) => g.appointments).find((a) => a.id === 'future');
    expect(future?.isDuplicate).toBe(false);
  });
});

describe('deleteAppointmentsForPhone', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('elimina tutte le righe per numero di telefono, qualunque sia lo status, e restituisce true', async () => {
    mockDeleteEq.mockResolvedValue({ error: null });

    const ok = await deleteAppointmentsForPhone('391234567890');

    expect(ok).toBe(true);
    expect(mockFrom).toHaveBeenCalledWith('appointments');
    expect(mockDelete).toHaveBeenCalled();
    expect(mockDeleteEq).toHaveBeenCalledWith('phone_number', '391234567890');
  });

  it('restituisce false se la cancellazione fallisce, senza esplodere', async () => {
    mockDeleteEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const ok = await deleteAppointmentsForPhone('391234567890');

    expect(ok).toBe(false);
  });
});
