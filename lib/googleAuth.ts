import { google } from 'googleapis';

// Un solo client OAuth condiviso. Nello scheletro attuale lavoriamo con un
// solo account Google (il tuo, di test) — quando servira supportare piu
// professionisti, il refresh_token verra letto da Supabase invece che da .env.
export function getOAuthClient() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

// Margine di sicurezza prima della scadenza dichiarata da Google: un
// token che scade a meta' di una richiesta lenta e' un fallimento
// peggiore di un refresh fatto qualche minuto prima del necessario.
const ACCESS_TOKEN_SAFETY_MARGIN_MS = 5 * 60_000;

export interface CachedGoogleToken {
  accessToken: string | null;
  expiresAt: string | null;
}

export interface AuthenticatedGoogleClient {
  client: ReturnType<typeof getOAuthClient>;
  // Presente solo se e' avvenuto un vero refresh (cache assente, scaduta,
  // o dentro il margine di sicurezza): il chiamante lo persiste, non lo
  // fa questa funzione — ne' questo modulo ne' lib/calendar.ts sanno
  // nulla di Supabase o di business.id, resta responsabilita' di chi
  // orchestra il turno (askReceptionist).
  refreshedToken?: { accessToken: string; expiresAt: string };
}

/**
 * Restituisce un client OAuth pronto all'uso, riusando il token in cache
 * se ancora valido invece di rifare lo scambio con
 * oauth2.googleapis.com a ogni chiamata — causa concreta di centinaia di
 * millisecondi extra per singola chiamata calendario, verificata in
 * produzione (vedi CLAUDE.md, "Debiti noti"). Se il refresh fallisce
 * (nessun token restituito, es. refresh token revocato), il client torna
 * comunque utilizzabile con le sole credenziali del refresh token: la
 * vera chiamata Calendar fallira' onestamente, intercettata dai
 * try/catch gia' esistenti in lib/calendar.ts — non serve una gestione
 * d'errore diversa qui, e non scriviamo nulla in cache in quel caso.
 */
export async function getAuthenticatedGoogleClient(
  cached: CachedGoogleToken
): Promise<AuthenticatedGoogleClient> {
  const oauth2Client = getOAuthClient();
  const cachedExpiryMs = cached.expiresAt ? new Date(cached.expiresAt).getTime() : 0;
  const isCacheValid =
    !!cached.accessToken && cachedExpiryMs - ACCESS_TOKEN_SAFETY_MARGIN_MS > Date.now();

  if (isCacheValid) {
    oauth2Client.setCredentials({
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
      access_token: cached.accessToken,
      expiry_date: cachedExpiryMs,
    });
    return { client: oauth2Client };
  }

  oauth2Client.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });

  const tokenStart = Date.now();
  await oauth2Client.getAccessToken();
  console.log(
    `[timing] oauth_token fine (${Date.now() - tokenStart}ms) — refresh reale, cache assente o scaduta`
  );

  const { access_token: accessToken, expiry_date: expiryDate } = oauth2Client.credentials;
  if (!accessToken || !expiryDate) {
    return { client: oauth2Client };
  }

  return {
    client: oauth2Client,
    refreshedToken: { accessToken, expiresAt: new Date(expiryDate).toISOString() },
  };
}
