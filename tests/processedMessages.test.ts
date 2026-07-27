jest.mock('@/lib/supabase', () => {
  const mockInsert = jest.fn();
  const mockMaybeSingle = jest.fn();
  const mockLimit = jest.fn(() => ({ maybeSingle: mockMaybeSingle }));
  const mockOrder = jest.fn(() => ({ limit: mockLimit }));
  const mockSelect = jest.fn(() => ({ order: mockOrder }));
  const mockFrom = jest.fn(() => ({ insert: mockInsert, select: mockSelect }));

  return {
    supabase: { from: mockFrom },
    __mocks: { mockFrom, mockInsert, mockSelect, mockOrder, mockLimit, mockMaybeSingle },
  };
});

import { claimMessage, getLastProcessedMessageAt } from '@/lib/processedMessages';

const { mockFrom, mockInsert, mockSelect, mockOrder, mockMaybeSingle } =
  jest.requireMock('@/lib/supabase').__mocks;

describe('claimMessage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce new e scrive la riga se il message_id non era mai stato visto', async () => {
    mockInsert.mockResolvedValue({ error: null });

    const result = await claimMessage('wamid.123');

    expect(result).toBe('new');
    expect(mockFrom).toHaveBeenCalledWith('processed_messages');
    expect(mockInsert).toHaveBeenCalledWith({ message_id: 'wamid.123' });
  });

  it('bug riprodotto: un message_id gia visto (violazione di chiave duplicata) viene riconosciuto come duplicate', async () => {
    mockInsert.mockResolvedValue({ error: { code: '23505', message: 'duplicate key value' } });

    const result = await claimMessage('wamid.123');

    expect(result).toBe('duplicate');
  });

  it('un errore tecnico diverso dalla violazione di unicita restituisce error, non duplicate', async () => {
    mockInsert.mockResolvedValue({ error: { code: '08006', message: 'connessione persa' } });

    const result = await claimMessage('wamid.123');

    expect(result).toBe('error');
  });
});

describe('getLastProcessedMessageAt', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce l-istante del messaggio piu recente', async () => {
    mockMaybeSingle.mockResolvedValue({
      data: { processed_at: '2026-07-27T10:00:00.000Z' },
      error: null,
    });

    const result = await getLastProcessedMessageAt();

    expect(mockFrom).toHaveBeenCalledWith('processed_messages');
    expect(mockSelect).toHaveBeenCalledWith('processed_at');
    expect(mockOrder).toHaveBeenCalledWith('processed_at', { ascending: false });
    expect(result).toBe('2026-07-27T10:00:00.000Z');
  });

  it('restituisce null se non e mai arrivato nessun messaggio', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    const result = await getLastProcessedMessageAt();

    expect(result).toBeNull();
  });

  it('restituisce null se la query fallisce, senza esplodere', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await getLastProcessedMessageAt();

    expect(result).toBeNull();
  });
});
