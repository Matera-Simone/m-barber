import { createClientSessionToken, verifyClientSessionToken } from '@/lib/clientSession';

const ORIGINAL_SECRET = process.env.CLIENT_SESSION_SECRET;

describe('clientSession', () => {
  beforeEach(() => {
    process.env.CLIENT_SESSION_SECRET = 'segreto-di-test-non-usare-in-produzione';
  });

  afterEach(() => {
    if (ORIGINAL_SECRET === undefined) {
      delete process.env.CLIENT_SESSION_SECRET;
    } else {
      process.env.CLIENT_SESSION_SECRET = ORIGINAL_SECRET;
    }
  });

  it('un token appena creato si verifica correttamente e restituisce lo stesso numero', async () => {
    const token = await createClientSessionToken('393664571614');

    const result = await verifyClientSessionToken(token);

    expect(result).toEqual({ phone: '393664571614' });
  });

  it('un token manomesso (firma non corrispondente) viene rifiutato', async () => {
    const token = await createClientSessionToken('393664571614');
    const [payload, signature] = token.split('.');
    // Cambia un carattere a META' firma (non l'ultimo): l'ultimo carattere
    // di un base64url la cui lunghezza in bit non e' multipla di 6 codifica
    // solo i bit residui — test intermittente riprodotto, in cui A<->B
    // sull'ultimo carattere a volte non cambiava affatto i byte decodificati
    // della firma, lasciandola valida per puro caso. A meta' stringa non
    // c'e' questo rischio.
    const midIndex = Math.floor(signature.length / 2);
    const midChar = signature[midIndex];
    const tampered =
      signature.slice(0, midIndex) + (midChar === 'A' ? 'B' : 'A') + signature.slice(midIndex + 1);

    const result = await verifyClientSessionToken(`${payload}.${tampered}`);

    expect(result).toBeNull();
  });

  it('un token con il payload manomesso (numero diverso da quello firmato) viene rifiutato', async () => {
    const tokenForOther = await createClientSessionToken('390000000000');
    const tokenForTarget = await createClientSessionToken('393664571614');
    const [, signatureForTarget] = tokenForTarget.split('.');
    const [payloadForOther] = tokenForOther.split('.');

    // Payload di un numero, firma di un altro: non deve mai passare.
    const result = await verifyClientSessionToken(`${payloadForOther}.${signatureForTarget}`);

    expect(result).toBeNull();
  });

  it('un token scaduto viene rifiutato', async () => {
    const nowSpy = jest.spyOn(Date, 'now');
    nowSpy.mockReturnValue(1_000_000_000_000); // "adesso", al momento della creazione
    const token = await createClientSessionToken('393664571614');

    nowSpy.mockReturnValue(1_000_000_000_000 + 31 * 24 * 60 * 60 * 1000); // 31 giorni dopo
    const result = await verifyClientSessionToken(token);

    nowSpy.mockRestore();
    expect(result).toBeNull();
  });

  it('un token firmato con un segreto diverso viene rifiutato', async () => {
    const token = await createClientSessionToken('393664571614');

    process.env.CLIENT_SESSION_SECRET = 'un-altro-segreto-completamente-diverso';
    const result = await verifyClientSessionToken(token);

    expect(result).toBeNull();
  });

  it('un token malformato (senza il separatore) non fa esplodere la verifica', async () => {
    const result = await verifyClientSessionToken('non-e-un-token-valido');

    expect(result).toBeNull();
  });

  it('createClientSessionToken lancia un errore chiaro se il segreto non e configurato', async () => {
    delete process.env.CLIENT_SESSION_SECRET;

    await expect(createClientSessionToken('393664571614')).rejects.toThrow(
      'CLIENT_SESSION_SECRET non configurata.'
    );
  });
});
