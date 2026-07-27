jest.mock('@/lib/supabase', () => {
  const mockOrder = jest.fn();
  const mockEq = jest.fn(() => ({ order: mockOrder }));
  const mockSelect = jest.fn(() => ({ eq: mockEq }));
  const mockInsert = jest.fn();
  const mockUpdateEq = jest.fn();
  const mockUpdate = jest.fn(() => ({ eq: mockUpdateEq }));
  const mockDeleteEq = jest.fn();
  const mockDelete = jest.fn(() => ({ eq: mockDeleteEq }));
  const mockFrom = jest.fn(() => ({
    select: mockSelect,
    insert: mockInsert,
    update: mockUpdate,
    delete: mockDelete,
  }));

  return {
    supabase: { from: mockFrom },
    __mocks: {
      mockFrom,
      mockSelect,
      mockEq,
      mockOrder,
      mockInsert,
      mockUpdate,
      mockUpdateEq,
      mockDelete,
      mockDeleteEq,
    },
  };
});

import { createService, deleteService, listServices, updateService } from '@/lib/services';

const { mockFrom, mockEq, mockOrder, mockInsert, mockUpdate, mockUpdateEq, mockDelete, mockDeleteEq } =
  jest.requireMock('@/lib/supabase').__mocks;

describe('listServices', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('mappa le righe in camelCase, filtrate per business', async () => {
    mockOrder.mockResolvedValue({
      data: [
        { id: 's1', name: 'Barba', duration_minutes: 30 },
        { id: 's2', name: 'Taglio', duration_minutes: 30 },
      ],
      error: null,
    });

    const result = await listServices('biz-1');

    expect(mockFrom).toHaveBeenCalledWith('services');
    expect(mockEq).toHaveBeenCalledWith('business_id', 'biz-1');
    expect(result).toEqual([
      { id: 's1', name: 'Barba', durationMinutes: 30 },
      { id: 's2', name: 'Taglio', durationMinutes: 30 },
    ]);
  });

  it('restituisce un array vuoto se la query fallisce, senza esplodere', async () => {
    mockOrder.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await listServices('biz-1');

    expect(result).toEqual([]);
  });
});

describe('createService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('inserisce la riga collegata al business e restituisce true', async () => {
    mockInsert.mockResolvedValue({ error: null });

    const ok = await createService('biz-1', { name: 'Taglio', durationMinutes: 30 });

    expect(ok).toBe(true);
    expect(mockInsert).toHaveBeenCalledWith({
      business_id: 'biz-1',
      name: 'Taglio',
      duration_minutes: 30,
    });
  });

  it('restituisce false se la scrittura fallisce, senza esplodere', async () => {
    mockInsert.mockResolvedValue({ error: { message: 'connessione persa' } });

    const ok = await createService('biz-1', { name: 'Taglio', durationMinutes: 30 });

    expect(ok).toBe(false);
  });
});

describe('updateService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('aggiorna nome e durata della riga corretta', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    const ok = await updateService('s1', { name: 'Taglio uomo', durationMinutes: 45 });

    expect(ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({ name: 'Taglio uomo', duration_minutes: 45 });
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 's1');
  });

  it('restituisce false se la scrittura fallisce, senza esplodere', async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const ok = await updateService('s1', { name: 'X', durationMinutes: 10 });

    expect(ok).toBe(false);
  });
});

describe('deleteService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('elimina la riga corretta e restituisce true', async () => {
    mockDeleteEq.mockResolvedValue({ error: null });

    const ok = await deleteService('s1');

    expect(ok).toBe(true);
    expect(mockDeleteEq).toHaveBeenCalledWith('id', 's1');
  });

  it('restituisce false se l-eliminazione fallisce, senza esplodere', async () => {
    mockDeleteEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const ok = await deleteService('s1');

    expect(ok).toBe(false);
  });
});
