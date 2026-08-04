// Sessione cliente minimale, distinta apposta dalla sessione admin
// (Supabase Auth, cookie sb-*): un token firmato HMAC-SHA256, verificabile
// sia nel middleware (Edge runtime, nessun crypto di Node disponibile lì)
// sia nelle Server Action (Node runtime) con lo stesso identico codice —
// solo Web Crypto API (crypto.subtle, btoa/atob), nessuna libreria JWT in
// più: bastava questo per il bisogno reale (firma + scadenza), una
// libreria dedicata sarebbe stata solo peso in più.
export const CLIENT_SESSION_COOKIE = 'client_session';
const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 giorni

interface ClientSessionPayload {
  phone: string;
  exp: number;
}

function toBase64Url(binary: string): string {
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): string {
  return atob(value.replace(/-/g, '+').replace(/_/g, '/'));
}

function bufferToBinaryString(buf: ArrayBuffer): string {
  return String.fromCharCode(...new Uint8Array(buf));
}

async function getSigningKey(): Promise<CryptoKey> {
  const secret = process.env.CLIENT_SESSION_SECRET;
  if (!secret) {
    // Fallire rumorosamente qui invece di firmare con una chiave vuota o
    // prevedibile: un token "valido" firmato senza un vero segreto
    // sarebbe peggio di nessuna sessione.
    throw new Error('CLIENT_SESSION_SECRET non configurata.');
  }
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

// phone e' gia' normalizzato (normalizePhone) da chi chiama: qui non si
// ripete quella validazione.
export async function createClientSessionToken(phone: string): Promise<string> {
  const payload: ClientSessionPayload = { phone, exp: Date.now() + SESSION_DURATION_MS };
  const payloadEncoded = toBase64Url(JSON.stringify(payload));
  const key = await getSigningKey();
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadEncoded));
  return `${payloadEncoded}.${toBase64Url(bufferToBinaryString(signature))}`;
}

/**
 * null per qualunque token non valido — firma sbagliata, scaduto, o
 * malformato: il chiamante (middleware o pagina) tratta tutti questi casi
 * allo stesso modo, "nessuna sessione", senza distinguere il motivo
 * esatto (stesso principio dei messaggi di errore generici del login).
 */
export async function verifyClientSessionToken(token: string): Promise<{ phone: string } | null> {
  const [payloadEncoded, signatureEncoded] = token.split('.');
  if (!payloadEncoded || !signatureEncoded) return null;

  try {
    const key = await getSigningKey();
    const signatureBytes = Uint8Array.from(fromBase64Url(signatureEncoded), (c) => c.charCodeAt(0));
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      signatureBytes,
      new TextEncoder().encode(payloadEncoded)
    );
    if (!valid) return null;

    const payload = JSON.parse(fromBase64Url(payloadEncoded)) as ClientSessionPayload;
    if (typeof payload.phone !== 'string' || typeof payload.exp !== 'number') return null;
    if (Date.now() > payload.exp) return null;

    return { phone: payload.phone };
  } catch {
    return null;
  }
}
