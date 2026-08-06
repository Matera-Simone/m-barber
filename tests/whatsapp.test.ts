import {
  checkWhatsAppConnection,
  isNotifyOwnerEnabled,
  notifyOwner,
  parseIncomingMessage,
} from '@/lib/whatsapp';

describe('parseIncomingMessage', () => {
  it('estrae numero, testo e id da un messaggio di testo valido', () => {
    const body = {
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: '391234567890',
                    id: 'wamid.HBgLM...',
                    type: 'text',
                    text: { body: 'Ciao, sei libero domani?' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    expect(parseIncomingMessage(body)).toEqual({
      from: '391234567890',
      text: 'Ciao, sei libero domani?',
      id: 'wamid.HBgLM...',
    });
  });

  it('ignora messaggi non testuali (es. immagini)', () => {
    const body = {
      entry: [
        { changes: [{ value: { messages: [{ from: '391234567890', type: 'image' }] } }] },
      ],
    };

    expect(parseIncomingMessage(body)).toBeNull();
  });

  it('gestisce webhook senza messaggi, es. un aggiornamento di stato', () => {
    const body = {
      entry: [{ changes: [{ value: { statuses: [{ status: 'delivered' }] } }] }],
    };

    expect(parseIncomingMessage(body)).toBeNull();
  });

  it('non esplode con un payload vuoto o malformato', () => {
    expect(parseIncomingMessage({})).toBeNull();
    expect(parseIncomingMessage(null)).toBeNull();
  });
});

describe('checkWhatsAppConnection', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('restituisce true se la Graph API risponde con successo (token e numero validi)', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true });

    const result = await checkWhatsAppConnection();

    expect(result).toBe(true);
  });

  it('bug che deve restare corretto: restituisce false se il token e scaduto o revocato, non solo se manca la env var', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401 });

    const result = await checkWhatsAppConnection();

    expect(result).toBe(false);
  });

  it('restituisce false se la richiesta fallisce tecnicamente (rete irraggiungibile), senza esplodere', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('network error'));

    const result = await checkWhatsAppConnection();

    expect(result).toBe(false);
  });
});

describe('isNotifyOwnerEnabled', () => {
  const originalValue = process.env.NOTIFY_OWNER_ENABLED;

  afterEach(() => {
    if (originalValue === undefined) {
      delete process.env.NOTIFY_OWNER_ENABLED;
    } else {
      process.env.NOTIFY_OWNER_ENABLED = originalValue;
    }
  });

  it('e attivo solo con il valore esatto "true" — whitelist, non blacklist', () => {
    process.env.NOTIFY_OWNER_ENABLED = 'true';
    expect(isNotifyOwnerEnabled()).toBe(true);
  });

  it.each(['false', 'TRUE', '1', 'yes', ''])(
    'resta disattivo con qualunque altro valore (%s)',
    (value) => {
      process.env.NOTIFY_OWNER_ENABLED = value;
      expect(isNotifyOwnerEnabled()).toBe(false);
    }
  );

  it('resta disattivo di default se la env var non e impostata', () => {
    delete process.env.NOTIFY_OWNER_ENABLED;
    expect(isNotifyOwnerEnabled()).toBe(false);
  });
});

describe('notifyOwner', () => {
  const originalFetch = global.fetch;
  const originalValue = process.env.NOTIFY_OWNER_ENABLED;

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalValue === undefined) {
      delete process.env.NOTIFY_OWNER_ENABLED;
    } else {
      process.env.NOTIFY_OWNER_ENABLED = originalValue;
    }
  });

  it('non invia nulla se il salone non ha un numero del professionista configurato', async () => {
    process.env.NOTIFY_OWNER_ENABLED = 'true';
    global.fetch = jest.fn();

    await notifyOwner({ ownerPhoneNumber: null }, 'Nuova prenotazione');

    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('non invia nulla e solo logga se NOTIFY_OWNER_ENABLED non e attivo (default)', async () => {
    delete process.env.NOTIFY_OWNER_ENABLED;
    global.fetch = jest.fn();
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await notifyOwner({ ownerPhoneNumber: '+390000000000' }, 'Nuova prenotazione');

    expect(global.fetch).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('NOTIFY_OWNER_ENABLED'));
    warnSpy.mockRestore();
  });

  it('invia davvero il messaggio quando attivo e un numero e configurato', async () => {
    process.env.NOTIFY_OWNER_ENABLED = 'true';
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({}) });

    await notifyOwner({ ownerPhoneNumber: '+390000000000' }, 'Nuova prenotazione: Mario Rossi');

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [, options] = (global.fetch as jest.Mock).mock.calls[0];
    const body = JSON.parse(options.body);
    expect(body.to).toBe('+390000000000');
    expect(body.text.body).toBe('Nuova prenotazione: Mario Rossi');
  });

  it('non fa esplodere il turno se l-invio fallisce tecnicamente, solo un log', async () => {
    process.env.NOTIFY_OWNER_ENABLED = 'true';
    global.fetch = jest.fn().mockRejectedValue(new Error('network error'));
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      notifyOwner({ ownerPhoneNumber: '+390000000000' }, 'Nuova prenotazione')
    ).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
