jest.mock('@/lib/supabase', () => {
  const mockMaybeSingle = jest.fn();
  const mockEq = jest.fn(() => ({ maybeSingle: mockMaybeSingle }));
  const mockSelect = jest.fn(() => ({ eq: mockEq }));
  const mockUpsert = jest.fn();
  const mockDeleteEq = jest.fn();
  const mockDelete = jest.fn(() => ({ eq: mockDeleteEq }));
  const mockFrom = jest.fn(() => ({ select: mockSelect, upsert: mockUpsert, delete: mockDelete }));

  return {
    supabase: { from: mockFrom },
    __mocks: { mockFrom, mockSelect, mockEq, mockMaybeSingle, mockUpsert, mockDelete, mockDeleteEq },
  };
});

import { deleteClient, getClientName, registerClient, upsertClientName, verifyClientPassword } from '@/lib/clients';

const { mockFrom, mockEq, mockMaybeSingle, mockUpsert, mockDelete, mockDeleteEq } =
  jest.requireMock('@/lib/supabase').__mocks;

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

describe('registerClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('numero mai visto: crea la riga con la password hashata e il nome', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockUpsert.mockResolvedValue({ error: null });

    const result = await registerClient('391234567890', 'segreta123', 'Maria Rossi');

    expect(result).toEqual({ success: true });
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        phone_number: '391234567890',
        name: 'Maria Rossi',
        updated_at: expect.any(String),
      })
    );
    // L-hash non e' la password in chiaro, e bcrypt lo riconosce come
    // proprio (prefisso $2 tipico del formato bcrypt).
    const written = mockUpsert.mock.calls[0][0];
    expect(written.password_hash).not.toBe('segreta123');
    expect(written.password_hash).toMatch(/^\$2[aby]\$/);
  });

  it('numero gia registrato via WhatsApp/chat, senza password: aggiorna la riga con il nome dato ora in registrazione', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { password_hash: null }, error: null });
    mockUpsert.mockResolvedValue({ error: null });

    const result = await registerClient('391234567890', 'segreta123', 'Maria Rossi');

    expect(result).toEqual({ success: true });
    // Il nome dato in registrazione e' piu' autorevole di un eventuale
    // nome dedotto in passato da una conversazione WhatsApp/chat: lo
    // sovrascrive, non lo lascia intatto.
    const written = mockUpsert.mock.calls[0][0];
    expect(written.name).toBe('Maria Rossi');
  });

  it('numero gia registrato con password: fallisce con un messaggio chiaro, non tocca nulla', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { password_hash: '$2b$12$giafinta' }, error: null });

    const result = await registerClient('391234567890', 'segreta123', 'Maria Rossi');

    expect(result).toEqual({ success: false, reason: 'Numero già registrato, prova ad accedere.' });
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('restituisce un errore generico se il controllo iniziale fallisce, senza esplodere', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await registerClient('391234567890', 'segreta123', 'Maria Rossi');

    expect(result).toEqual({ success: false, reason: 'Errore tecnico, riprova.' });
  });

  it('restituisce un errore generico se il salvataggio fallisce, senza esplodere', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockUpsert.mockResolvedValue({ error: { message: 'connessione persa' } });

    const result = await registerClient('391234567890', 'segreta123', 'Maria Rossi');

    expect(result).toEqual({ success: false, reason: 'Errore tecnico, riprova.' });
  });
});

describe('verifyClientPassword', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce true se la password corrisponde all-hash salvato', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    mockUpsert.mockResolvedValue({ error: null });
    await registerClient('391234567890', 'segreta123', 'Maria Rossi');
    const realHash = mockUpsert.mock.calls[0][0].password_hash;

    mockMaybeSingle.mockResolvedValueOnce({ data: { password_hash: realHash }, error: null });

    const ok = await verifyClientPassword('391234567890', 'segreta123');

    expect(ok).toBe(true);
  });

  it('restituisce false se la password non corrisponde', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { password_hash: '$2b$12$hashDiUnAltraPassword' }, error: null });

    const ok = await verifyClientPassword('391234567890', 'segreta123');

    expect(ok).toBe(false);
  });

  it('restituisce false se il numero non esiste, senza rivelarlo nel valore di ritorno', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    const ok = await verifyClientPassword('391234567890', 'segreta123');

    expect(ok).toBe(false);
  });

  it('restituisce false se il numero non ha ancora una password (solo WhatsApp/chat)', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { password_hash: null }, error: null });

    const ok = await verifyClientPassword('391234567890', 'segreta123');

    expect(ok).toBe(false);
  });

  it('restituisce false se la query fallisce, senza esplodere', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const ok = await verifyClientPassword('391234567890', 'segreta123');

    expect(ok).toBe(false);
  });
});

describe('deleteClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('elimina la riga per numero di telefono e restituisce true', async () => {
    mockDeleteEq.mockResolvedValue({ error: null });

    const ok = await deleteClient('391234567890');

    expect(ok).toBe(true);
    expect(mockFrom).toHaveBeenCalledWith('clients');
    expect(mockDelete).toHaveBeenCalled();
    expect(mockDeleteEq).toHaveBeenCalledWith('phone_number', '391234567890');
  });

  it('restituisce false se la cancellazione fallisce, senza esplodere', async () => {
    mockDeleteEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const ok = await deleteClient('391234567890');

    expect(ok).toBe(false);
  });
});
