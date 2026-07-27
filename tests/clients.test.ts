jest.mock('@/lib/supabase', () => {
  const mockMaybeSingle = jest.fn();
  const mockEq = jest.fn(() => ({ maybeSingle: mockMaybeSingle }));
  const mockSelect = jest.fn(() => ({ eq: mockEq }));
  const mockUpsert = jest.fn();
  const mockFrom = jest.fn(() => ({ select: mockSelect, upsert: mockUpsert }));

  return {
    supabase: { from: mockFrom },
    __mocks: { mockFrom, mockSelect, mockEq, mockMaybeSingle, mockUpsert },
  };
});

import { getClientName, upsertClientName } from '@/lib/clients';

const { mockFrom, mockEq, mockMaybeSingle, mockUpsert } = jest.requireMock('@/lib/supabase').__mocks;

describe('getClientName', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce il nome se la riga esiste ed e valorizzata', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { name: 'Maria Rossi' }, error: null });

    const result = await getClientName('391234567890');

    expect(mockFrom).toHaveBeenCalledWith('clients');
    expect(mockEq).toHaveBeenCalledWith('phone_number', '391234567890');
    expect(result).toBe('Maria Rossi');
  });

  it('restituisce null se non esiste nessuna riga per il numero', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    const result = await getClientName('391234567890');

    expect(result).toBeNull();
  });

  it('restituisce null se la riga esiste ma il nome non e ancora stato dato', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { name: null }, error: null });

    const result = await getClientName('391234567890');

    expect(result).toBeNull();
  });

  it('restituisce null se la query fallisce, senza esplodere', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await getClientName('391234567890');

    expect(result).toBeNull();
  });
});

describe('upsertClientName', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('scrive phone_number, nome e updated_at, e restituisce true', async () => {
    mockUpsert.mockResolvedValue({ error: null });

    const ok = await upsertClientName('391234567890', 'Maria Rossi');

    expect(ok).toBe(true);
    expect(mockFrom).toHaveBeenCalledWith('clients');
    expect(mockUpsert).toHaveBeenCalledWith({
      phone_number: '391234567890',
      name: 'Maria Rossi',
      updated_at: expect.any(String),
    });
  });

  it('restituisce false se la scrittura fallisce, senza esplodere', async () => {
    mockUpsert.mockResolvedValue({ error: { message: 'connessione persa' } });

    const ok = await upsertClientName('391234567890', 'Maria Rossi');

    expect(ok).toBe(false);
  });
});
