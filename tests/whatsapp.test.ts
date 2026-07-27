import { checkWhatsAppConnection, parseIncomingMessage } from '@/lib/whatsapp';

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
