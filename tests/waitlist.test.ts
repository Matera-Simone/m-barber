// Stesso principio di tests/appointments.test.ts: i mock del chain
// Supabase sono cablati direttamente nella factory (non con
// .mockReturnValue nei singoli test), cosi' jest.clearAllMocks() nel
// beforeEach non li disfa — ogni test imposta solo il risultato del mock
// terminale del percorso che gli interessa.
jest.mock('@/lib/supabase', () => {
  const mockInsert = jest.fn();

  // findActiveWaitlistEntry: .select(cols).eq(phone).eq(serviceId).eq(startTime).eq('active').maybeSingle()
  const mockMaybeSingle = jest.fn();
  const mockEqActiveStatus = jest.fn(() => ({ maybeSingle: mockMaybeSingle }));
  const mockEqStartTimeExact = jest.fn(() => ({ eq: mockEqActiveStatus }));
  const mockEqServiceId = jest.fn(() => ({ eq: mockEqStartTimeExact }));

  // findVisibleWaitlistEntries: .select(cols).eq(phone).in(status[]).gt(startTime).order(...)
  const mockOrder = jest.fn();
  const mockGtVisible = jest.fn(() => ({ order: mockOrder }));
  const mockIn = jest.fn(() => ({ gt: mockGtVisible }));

  // findActiveWaitlistEntriesForBusiness: .select(cols).eq(businessId).eq('active').gt(startTime)
  const mockGtBusiness = jest.fn();
  const mockEqBusinessStatus = jest.fn(() => ({ gt: mockGtBusiness }));

  // Primo .eq() dopo .select(): tre percorsi diversi possono seguire, tutti
  // con la stessa forma di chiamata (.select(cols).eq(colonna, valore)) ma
  // una colonna diversa come primo argomento — findActiveWaitlistEntry e
  // findVisibleWaitlistEntries partono da 'phone_number',
  // findActiveWaitlistEntriesForBusiness da 'business_id'. Un solo mock
  // condiviso che sceglie la continuazione in base alla colonna, non in
  // base a quale test gira per primo (fragile, dipendente dall'ordine).
  const mockEqFirst = jest.fn((column: string) =>
    column === 'business_id' ? { eq: mockEqBusinessStatus } : { eq: mockEqServiceId, in: mockIn }
  );

  const mockSelect = jest.fn(() => ({ eq: mockEqFirst }));

  const mockUpdateEq = jest.fn();
  const mockUpdate = jest.fn(() => ({ eq: mockUpdateEq }));

  // cancelWaitlistEntry: .delete().eq(id).eq(phone) — due .eq() in fila.
  const mockDeleteEqPhone = jest.fn();
  const mockDeleteEqId = jest.fn(() => ({ eq: mockDeleteEqPhone }));
  const mockDelete = jest.fn(() => ({ eq: mockDeleteEqId }));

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
      mockSelect,
      mockEqFirst,
      mockEqServiceId,
      mockEqStartTimeExact,
      mockEqActiveStatus,
      mockMaybeSingle,
      mockIn,
      mockGtVisible,
      mockOrder,
      mockEqBusinessStatus,
      mockGtBusiness,
      mockUpdate,
      mockUpdateEq,
      mockDelete,
      mockDeleteEqId,
      mockDeleteEqPhone,
    },
  };
});

import {
  cancelWaitlistEntry,
  deleteWaitlistEntriesForPhone,
  findActiveWaitlistEntry,
  findActiveWaitlistEntriesForBusiness,
  findVisibleWaitlistEntries,
  insertWaitlistEntry,
  markWaitlistEntryNotified,
} from '@/lib/waitlist';

const {
  mockInsert,
  mockSelect,
  mockEqFirst,
  mockEqServiceId,
  mockEqStartTimeExact,
  mockEqActiveStatus,
  mockMaybeSingle,
  mockIn,
  mockGtVisible,
  mockOrder,
  mockGtBusiness,
  mockUpdateEq,
  mockDeleteEqId,
  mockDeleteEqPhone,
} = jest.requireMock('@/lib/supabase').__mocks;

const ROW = {
  id: 'wl-1',
  phone_number: '393331234567',
  client_name: 'Mario Rossi',
  service_id: 'svc-1',
  service_name: 'Taglio',
  duration_minutes: 30,
  start_time: '2026-08-01T10:00:00.000Z',
  status: 'active' as const,
  created_at: '2026-07-20T08:00:00.000Z',
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('insertWaitlistEntry', () => {
  it('salva la richiesta e restituisce true', async () => {
    mockInsert.mockResolvedValue({ error: null });

    const result = await insertWaitlistEntry({
      businessId: 'biz-1',
      phoneNumber: '393331234567',
      clientName: 'Mario Rossi',
      serviceId: 'svc-1',
      serviceName: 'Taglio',
      durationMinutes: 30,
      startTime: '2026-08-01T10:00:00.000Z',
    });

    expect(result).toBe(true);
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: 'biz-1',
        phone_number: '393331234567',
        service_id: 'svc-1',
        status: 'active',
      })
    );
  });

  it('restituisce false se Supabase risponde con un errore', async () => {
    mockInsert.mockResolvedValue({ error: { message: 'connessione persa' } });

    const result = await insertWaitlistEntry({
      businessId: 'biz-1',
      phoneNumber: '393331234567',
      clientName: null,
      serviceId: 'svc-1',
      serviceName: 'Taglio',
      durationMinutes: 30,
      startTime: '2026-08-01T10:00:00.000Z',
    });

    expect(result).toBe(false);
  });
});

describe('findActiveWaitlistEntry', () => {
  it('restituisce la richiesta attiva esistente, mappata dallo snake_case', async () => {
    mockMaybeSingle.mockResolvedValue({ data: ROW, error: null });

    const result = await findActiveWaitlistEntry('393331234567', 'svc-1', '2026-08-01T10:00:00.000Z');

    expect(result).toEqual({
      id: 'wl-1',
      phoneNumber: '393331234567',
      clientName: 'Mario Rossi',
      serviceId: 'svc-1',
      serviceName: 'Taglio',
      durationMinutes: 30,
      startTime: '2026-08-01T10:00:00.000Z',
      status: 'active',
      createdAt: '2026-07-20T08:00:00.000Z',
    });
  });

  it('restituisce null se non esiste nessuna richiesta attiva corrispondente', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    const result = await findActiveWaitlistEntry('393331234567', 'svc-1', '2026-08-01T10:00:00.000Z');

    expect(result).toBeNull();
  });

  it('restituisce null (non lancia) se Supabase risponde con un errore', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: { message: 'giu' } });

    const result = await findActiveWaitlistEntry('393331234567', 'svc-1', '2026-08-01T10:00:00.000Z');

    expect(result).toBeNull();
  });
});

describe('findVisibleWaitlistEntries', () => {
  it('restituisce le richieste attive e quelle gia notificate, mai quelle passate', async () => {
    mockOrder.mockResolvedValue({ data: [ROW], error: null });

    const result = await findVisibleWaitlistEntries('393331234567');

    expect(mockIn).toHaveBeenCalledWith('status', ['active', 'notified']);
    expect(result).toEqual([expect.objectContaining({ id: 'wl-1', status: 'active' })]);
  });

  it('restituisce un array vuoto se Supabase risponde con un errore', async () => {
    mockOrder.mockResolvedValue({ data: null, error: { message: 'giu' } });

    const result = await findVisibleWaitlistEntries('393331234567');

    expect(result).toEqual([]);
  });
});

describe('findActiveWaitlistEntriesForBusiness', () => {
  it('restituisce solo le richieste ancora attive del salone', async () => {
    mockGtBusiness.mockResolvedValue({ data: [ROW], error: null });

    const result = await findActiveWaitlistEntriesForBusiness('biz-1');

    expect(result).toEqual([expect.objectContaining({ id: 'wl-1' })]);
  });

  it('restituisce un array vuoto se Supabase risponde con un errore', async () => {
    mockGtBusiness.mockResolvedValue({ data: null, error: { message: 'giu' } });

    const result = await findActiveWaitlistEntriesForBusiness('biz-1');

    expect(result).toEqual([]);
  });
});

describe('markWaitlistEntryNotified', () => {
  it('segna la richiesta come notificata e restituisce true', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    const result = await markWaitlistEntryNotified('wl-1');

    expect(result).toBe(true);
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'wl-1');
  });

  it('restituisce false se Supabase risponde con un errore', async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: 'giu' } });

    const result = await markWaitlistEntryNotified('wl-1');

    expect(result).toBe(false);
  });
});

describe('cancelWaitlistEntry', () => {
  it('cancella solo se id e numero di telefono combaciano insieme', async () => {
    mockDeleteEqPhone.mockResolvedValue({ error: null });

    const result = await cancelWaitlistEntry('wl-1', '393331234567');

    expect(result).toBe(true);
    expect(mockDeleteEqId).toHaveBeenCalledWith('id', 'wl-1');
    expect(mockDeleteEqPhone).toHaveBeenCalledWith('phone_number', '393331234567');
  });

  it('restituisce false se Supabase risponde con un errore', async () => {
    mockDeleteEqPhone.mockResolvedValue({ error: { message: 'giu' } });

    const result = await cancelWaitlistEntry('wl-1', '393331234567');

    expect(result).toBe(false);
  });
});

describe('deleteWaitlistEntriesForPhone', () => {
  // mockDeleteEqId e' condiviso con cancelWaitlistEntry sopra, dove invece
  // e' un anello intermedio della catena (non il terminale): .mockResolvedValueOnce,
  // non .mockResolvedValue, cosi' l'override vale solo per la singola
  // chiamata di questo test e non "avvelena" il comportamento di default
  // (restituire {eq: mockDeleteEqPhone}) usato da cancelWaitlistEntry.
  it('cancella tutte le richieste del cliente e restituisce true', async () => {
    mockDeleteEqId.mockResolvedValueOnce({ error: null });

    const result = await deleteWaitlistEntriesForPhone('393331234567');

    expect(result).toBe(true);
  });

  it('restituisce false se Supabase risponde con un errore', async () => {
    mockDeleteEqId.mockResolvedValueOnce({ error: { message: 'giu' } });

    const result = await deleteWaitlistEntriesForPhone('393331234567');

    expect(result).toBe(false);
  });
});
