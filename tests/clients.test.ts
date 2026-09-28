jest.mock('@/lib/supabase', () => {
  const mockMaybeSingle = jest.fn();
  const mockEq = jest.fn(() => ({ maybeSingle: mockMaybeSingle }));
  const mockSelect = jest.fn(() => ({ eq: mockEq }));
  const mockUpsert = jest.fn();
  const mockDeleteEq = jest.fn();
  const mockDelete = jest.fn(() => ({ eq: mockDeleteEq }));
  const mockUpdateEq = jest.fn();
  const mockUpdate = jest.fn(() => ({ eq: mockUpdateEq }));
  const mockFrom = jest.fn(() => ({
    select: mockSelect,
    upsert: mockUpsert,
    delete: mockDelete,
    update: mockUpdate,
  }));

  return {
    supabase: { from: mockFrom },
    __mocks: {
      mockFrom,
      mockSelect,
      mockEq,
      mockMaybeSingle,
      mockUpsert,
      mockDelete,
      mockDeleteEq,
      mockUpdate,
      mockUpdateEq,
    },
  };
});

import {
  completePasswordReset,
  deleteClient,
  generatePasswordResetCode,
  getClientEmail,
  getClientName,
  getFreedSlotAlertsEnabled,
  listPhonesWithFreedSlotAlertsDisabled,
  registerClient,
  setFreedSlotAlertsEnabled,
  updateClientEmail,
  upsertClientName,
  verifyClientPassword,
} from '@/lib/clients';

const { mockFrom, mockEq, mockMaybeSingle, mockUpsert, mockDelete, mockDeleteEq, mockUpdate, mockUpdateEq } =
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

describe('getClientEmail', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce l-email se la riga esiste ed e valorizzata', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { email: 'maria@esempio.it' }, error: null });

    const result = await getClientEmail('391234567890');

    expect(mockFrom).toHaveBeenCalledWith('clients');
    expect(mockEq).toHaveBeenCalledWith('phone_number', '391234567890');
    expect(result).toBe('maria@esempio.it');
  });

  it('restituisce null se la riga non ha ancora un-email (registrato prima che diventasse obbligatoria)', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { email: null }, error: null });

    const result = await getClientEmail('391234567890');

    expect(result).toBeNull();
  });

  it('restituisce null se la query fallisce, senza esplodere', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await getClientEmail('391234567890');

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

  it('numero mai visto: crea la riga con la password hashata, il nome e l-email', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockUpsert.mockResolvedValue({ error: null });

    const result = await registerClient('391234567890', 'segreta123', 'Maria Rossi', 'maria@esempio.it');

    expect(result).toEqual({ success: true });
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        phone_number: '391234567890',
        name: 'Maria Rossi',
        email: 'maria@esempio.it',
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

    const result = await registerClient('391234567890', 'segreta123', 'Maria Rossi', 'maria@esempio.it');

    expect(result).toEqual({ success: true });
    // Il nome dato in registrazione e' piu' autorevole di un eventuale
    // nome dedotto in passato da una conversazione WhatsApp/chat: lo
    // sovrascrive, non lo lascia intatto.
    const written = mockUpsert.mock.calls[0][0];
    expect(written.name).toBe('Maria Rossi');
  });

  it('numero gia registrato con password: fallisce con un messaggio chiaro, non tocca nulla', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { password_hash: '$2b$12$giafinta' }, error: null });

    const result = await registerClient('391234567890', 'segreta123', 'Maria Rossi', 'maria@esempio.it');

    expect(result).toEqual({ success: false, reason: 'Numero già registrato, prova ad accedere.' });
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('restituisce un errore generico se il controllo iniziale fallisce, senza esplodere', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await registerClient('391234567890', 'segreta123', 'Maria Rossi', 'maria@esempio.it');

    expect(result).toEqual({ success: false, reason: 'Errore tecnico, riprova.' });
  });

  it('restituisce un errore generico se il salvataggio fallisce, senza esplodere', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockUpsert.mockResolvedValue({ error: { message: 'connessione persa' } });

    const result = await registerClient('391234567890', 'segreta123', 'Maria Rossi', 'maria@esempio.it');

    expect(result).toEqual({ success: false, reason: 'Errore tecnico, riprova.' });
  });

  it('email gia in uso su un altro account: messaggio chiaro invece di quello generico', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockUpsert.mockResolvedValue({ error: { code: '23505', message: 'duplicate key value' } });

    const result = await registerClient('391234567890', 'segreta123', 'Maria Rossi', 'maria@esempio.it');

    expect(result).toEqual({ success: false, reason: 'Questa email è già in uso su un altro account.' });
  });
});

describe('verifyClientPassword', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('restituisce true se la password corrisponde all-hash salvato', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    mockUpsert.mockResolvedValue({ error: null });
    await registerClient('391234567890', 'segreta123', 'Maria Rossi', 'maria@esempio.it');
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

describe('preferenza "avvisami quando si libera un posto"', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('getFreedSlotAlertsEnabled legge la colonna, con default true se la riga non c-e', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: { freed_slot_alerts: false }, error: null });
    expect(await getFreedSlotAlertsEnabled('391234567890')).toBe(false);

    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect(await getFreedSlotAlertsEnabled('391234567890')).toBe(true);
  });

  it('setFreedSlotAlertsEnabled aggiorna solo la riga di quel numero', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    const ok = await setFreedSlotAlertsEnabled('391234567890', false);

    expect(ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ freed_slot_alerts: false }));
    expect(mockUpdateEq).toHaveBeenCalledWith('phone_number', '391234567890');
  });

  it('listPhonesWithFreedSlotAlertsDisabled restituisce i numeri che hanno disattivato', async () => {
    mockEq.mockReturnValueOnce(Promise.resolve({ data: [{ phone_number: '391111111111' }], error: null }));

    const phones = await listPhonesWithFreedSlotAlertsDisabled();

    expect(phones).toEqual(new Set(['391111111111']));
    expect(mockEq).toHaveBeenCalledWith('freed_slot_alerts', false);
  });

  it('bug da prevenire: se la lettura fallisce restituisce null, mai un insieme vuoto (che vorrebbe dire "avvisa tutti")', async () => {
    jest.spyOn(console, 'error').mockImplementationOnce(() => {});
    mockEq.mockReturnValueOnce(Promise.resolve({ data: null, error: { message: 'column does not exist' } }));

    expect(await listPhonesWithFreedSlotAlertsDisabled()).toBeNull();
  });
});

describe('generatePasswordResetCode', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('genera un codice a 6 cifre e lo salva hashato con scadenza, se l-email ha gia una password', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { password_hash: '$2b$12$hashEsistente' }, error: null });
    mockUpdateEq.mockResolvedValue({ error: null });

    const code = await generatePasswordResetCode('maria@esempio.it');

    expect(code).toMatch(/^\d{6}$/);
    expect(mockFrom).toHaveBeenCalledWith('clients');
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        reset_code_hash: expect.any(String),
        reset_code_expires_at: expect.any(String),
      })
    );
    expect(mockUpdateEq).toHaveBeenCalledWith('email', 'maria@esempio.it');
  });

  it('restituisce null se l-email non e associata a nessun account, senza rivelarlo', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    const code = await generatePasswordResetCode('maria@esempio.it');

    expect(code).toBeNull();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('restituisce null se l-account non ha ancora una password (solo WhatsApp/chat)', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { password_hash: null }, error: null });

    const code = await generatePasswordResetCode('maria@esempio.it');

    expect(code).toBeNull();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('bug reale corretto: un-email non trovata lascia una traccia nei log (mascherata), non piu un silenzio totale', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    await generatePasswordResetCode('maria@esempio.it');

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('ma***@esempio.it'));
    expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('maria@esempio.it'));
    warnSpy.mockRestore();
  });

  it('restituisce null e logga l-errore se la lettura da Supabase fallisce', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockMaybeSingle.mockResolvedValue({ data: null, error: { message: 'JWT issued at future' } });

    const code = await generatePasswordResetCode('maria@esempio.it');

    expect(code).toBeNull();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('restituisce null se il salvataggio fallisce, senza esplodere', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { password_hash: '$2b$12$hashEsistente' }, error: null });
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const code = await generatePasswordResetCode('maria@esempio.it');

    expect(code).toBeNull();
  });
});

describe('completePasswordReset', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('con un codice corretto e non scaduto, aggiorna la password e cancella il codice', async () => {
    const bcrypt = require('bcryptjs');
    const codeHash = await bcrypt.hash('123456', 12);
    const futureExpiry = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    mockMaybeSingle.mockResolvedValue({
      data: { reset_code_hash: codeHash, reset_code_expires_at: futureExpiry },
      error: null,
    });
    mockUpdateEq.mockResolvedValue({ error: null });

    const result = await completePasswordReset('maria@esempio.it', '123456', 'nuovaPassword123');

    expect(result).toEqual({ success: true });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        password_hash: expect.any(String),
        reset_code_hash: null,
        reset_code_expires_at: null,
      })
    );
    expect(mockUpdateEq).toHaveBeenCalledWith('email', 'maria@esempio.it');
  });

  it('rifiuta un codice sbagliato, senza toccare la password', async () => {
    const bcrypt = require('bcryptjs');
    const codeHash = await bcrypt.hash('123456', 12);
    const futureExpiry = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    mockMaybeSingle.mockResolvedValue({
      data: { reset_code_hash: codeHash, reset_code_expires_at: futureExpiry },
      error: null,
    });

    const result = await completePasswordReset('maria@esempio.it', '000000', 'nuovaPassword123');

    expect(result).toEqual({ success: false, reason: expect.any(String) });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('rifiuta un codice scaduto, anche se corretto', async () => {
    const bcrypt = require('bcryptjs');
    const codeHash = await bcrypt.hash('123456', 12);
    const pastExpiry = new Date(Date.now() - 60 * 1000).toISOString();
    mockMaybeSingle.mockResolvedValue({
      data: { reset_code_hash: codeHash, reset_code_expires_at: pastExpiry },
      error: null,
    });

    const result = await completePasswordReset('maria@esempio.it', '123456', 'nuovaPassword123');

    expect(result).toEqual({ success: false, reason: expect.stringContaining('scaduto') });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('rifiuta se non e mai stato richiesto nessun codice', async () => {
    mockMaybeSingle.mockResolvedValue({
      data: { reset_code_hash: null, reset_code_expires_at: null },
      error: null,
    });

    const result = await completePasswordReset('maria@esempio.it', '123456', 'nuovaPassword123');

    expect(result).toEqual({ success: false, reason: expect.any(String) });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('restituisce un errore se il salvataggio finale fallisce, senza esplodere', async () => {
    const bcrypt = require('bcryptjs');
    const codeHash = await bcrypt.hash('123456', 12);
    const futureExpiry = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    mockMaybeSingle.mockResolvedValue({
      data: { reset_code_hash: codeHash, reset_code_expires_at: futureExpiry },
      error: null,
    });
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const result = await completePasswordReset('maria@esempio.it', '123456', 'nuovaPassword123');

    expect(result).toEqual({ success: false, reason: expect.any(String) });
  });
});

describe('updateClientEmail', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('aggiorna l-email per il numero corretto e restituisce true', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    const result = await updateClientEmail('391234567890', 'maria@esempio.it');

    expect(result).toEqual({ success: true });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'maria@esempio.it', updated_at: expect.any(String) })
    );
    expect(mockUpdateEq).toHaveBeenCalledWith('phone_number', '391234567890');
  });

  it('email gia in uso su un altro account: messaggio chiaro invece di quello generico', async () => {
    mockUpdateEq.mockResolvedValue({ error: { code: '23505', message: 'duplicate key value' } });

    const result = await updateClientEmail('391234567890', 'maria@esempio.it');

    expect(result).toEqual({ success: false, reason: 'Questa email è già in uso su un altro account.' });
  });

  it('restituisce un errore generico se il salvataggio fallisce per un altro motivo, senza esplodere', async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const result = await updateClientEmail('391234567890', 'maria@esempio.it');

    expect(result).toEqual({ success: false, reason: 'Errore tecnico, riprova.' });
  });
});
