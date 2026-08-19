jest.mock('@/lib/supabase', () => {
  const mockInsert = jest.fn();
  const mockLimit = jest.fn();
  const mockOrder = jest.fn(() => ({ limit: mockLimit }));
  const mockEq = jest.fn(() => ({ order: mockOrder }));
  const mockSelect = jest.fn(() => ({ eq: mockEq }));
  const mockDeleteEq = jest.fn();
  const mockDelete = jest.fn(() => ({ eq: mockDeleteEq }));
  const mockFrom = jest.fn(() => ({
    insert: mockInsert,
    select: mockSelect,
    delete: mockDelete,
  }));

  return {
    supabase: { from: mockFrom },
    __mocks: { mockFrom, mockInsert, mockSelect, mockEq, mockOrder, mockLimit, mockDelete, mockDeleteEq },
  };
});

import {
  deleteAppointmentEventsForPhone,
  logAppointmentEvent,
  listRecentAppointmentEvents,
} from '@/lib/appointmentEvents';

const { mockFrom, mockInsert, mockEq, mockOrder, mockLimit, mockDelete, mockDeleteEq } =
  jest.requireMock('@/lib/supabase').__mocks;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('logAppointmentEvent', () => {
  it('inserisce la riga con tutti i campi mappati in snake_case', async () => {
    mockInsert.mockResolvedValue({ error: null });

    await logAppointmentEvent({
      businessId: 'biz-1',
      eventType: 'rescheduled',
      actor: 'client_chat',
      phoneNumber: '391234567890',
      clientName: 'Mario Rossi',
      serviceName: 'Taglio',
      startTime: '2026-08-11T10:00:00.000Z',
      previousStartTime: '2026-08-11T09:00:00.000Z',
    });

    expect(mockFrom).toHaveBeenCalledWith('appointment_events');
    expect(mockInsert).toHaveBeenCalledWith({
      business_id: 'biz-1',
      event_type: 'rescheduled',
      actor: 'client_chat',
      phone_number: '391234567890',
      client_name: 'Mario Rossi',
      service_name: 'Taglio',
      start_time: '2026-08-11T10:00:00.000Z',
      previous_start_time: '2026-08-11T09:00:00.000Z',
    });
  });

  it('previous_start_time e null di default se non passato (creazione/cancellazione)', async () => {
    mockInsert.mockResolvedValue({ error: null });

    await logAppointmentEvent({
      businessId: 'biz-1',
      eventType: 'created',
      actor: 'client_account',
      phoneNumber: '391234567890',
      clientName: null,
      serviceName: 'Taglio',
      startTime: '2026-08-11T10:00:00.000Z',
    });

    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({ previous_start_time: null })
    );
  });

  it('non esplode se il salvataggio fallisce, lo logga soltanto', async () => {
    mockInsert.mockResolvedValue({ error: { message: 'connessione persa' } });

    await expect(
      logAppointmentEvent({
        businessId: 'biz-1',
        eventType: 'cancelled',
        actor: 'admin',
        phoneNumber: '391234567890',
        clientName: null,
        serviceName: 'Taglio',
        startTime: '2026-08-11T10:00:00.000Z',
      })
    ).resolves.toBeUndefined();
  });
});

describe('listRecentAppointmentEvents', () => {
  it('mappa le righe in camelCase, filtrate per business, ordinate dal piu recente e con un tetto massimo', async () => {
    mockLimit.mockResolvedValue({
      data: [
        {
          event_type: 'created',
          actor: 'client_chat',
          phone_number: '391234567890',
          client_name: 'Mario Rossi',
          service_name: 'Taglio',
          start_time: '2026-08-11T10:00:00.000Z',
          previous_start_time: null,
          created_at: '2026-08-01T09:00:00.000Z',
        },
      ],
      error: null,
    });

    const result = await listRecentAppointmentEvents('biz-1');

    expect(mockEq).toHaveBeenCalledWith('business_id', 'biz-1');
    expect(mockOrder).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(mockLimit).toHaveBeenCalledWith(300);
    expect(result).toEqual([
      {
        eventType: 'created',
        actor: 'client_chat',
        phoneNumber: '391234567890',
        clientName: 'Mario Rossi',
        serviceName: 'Taglio',
        startTime: '2026-08-11T10:00:00.000Z',
        previousStartTime: null,
        createdAt: '2026-08-01T09:00:00.000Z',
      },
    ]);
  });

  it('restituisce un array vuoto se la query fallisce, senza esplodere', async () => {
    mockLimit.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await listRecentAppointmentEvents('biz-1');

    expect(result).toEqual([]);
  });
});

describe('deleteAppointmentEventsForPhone', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('elimina tutte le righe per numero di telefono e restituisce true', async () => {
    mockDeleteEq.mockResolvedValue({ error: null });

    const ok = await deleteAppointmentEventsForPhone('391234567890');

    expect(ok).toBe(true);
    expect(mockFrom).toHaveBeenCalledWith('appointment_events');
    expect(mockDelete).toHaveBeenCalled();
    expect(mockDeleteEq).toHaveBeenCalledWith('phone_number', '391234567890');
  });

  it('restituisce false se la cancellazione fallisce, senza esplodere', async () => {
    mockDeleteEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const ok = await deleteAppointmentEventsForPhone('391234567890');

    expect(ok).toBe(false);
  });
});
