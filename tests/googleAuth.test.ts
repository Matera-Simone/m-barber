// FakeOAuth2 imita solo cio' che getAuthenticatedGoogleClient usa
// davvero: setCredentials (che scrive su credentials) e getAccessToken
// (che, come il vero OAuth2Client di googleapis, aggiorna credentials
// come effetto collaterale quando rinnova per davvero). nextRefreshResult
// e' controllato da ogni test per simulare un refresh riuscito o fallito.
let nextRefreshResult: { accessToken?: string; expiryDate?: number } = {};
const mockGetAccessToken = jest.fn();

class FakeOAuth2 {
  credentials: Record<string, unknown> = {};
  setCredentials(creds: Record<string, unknown>) {
    Object.assign(this.credentials, creds);
  }
  async getAccessToken() {
    mockGetAccessToken();
    if (nextRefreshResult.accessToken) {
      this.credentials.access_token = nextRefreshResult.accessToken;
      this.credentials.expiry_date = nextRefreshResult.expiryDate;
    }
    return { token: nextRefreshResult.accessToken ?? null };
  }
}

jest.mock('googleapis', () => ({
  google: {
    auth: { OAuth2: jest.fn().mockImplementation(() => new FakeOAuth2()) },
    calendar: jest.fn(),
  },
}));

import { getAuthenticatedGoogleClient } from '@/lib/googleAuth';

describe('getAuthenticatedGoogleClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    nextRefreshResult = {};
  });

  it('riusa il token in cache se ancora valido, senza rifare il refresh', async () => {
    const farFuture = new Date(Date.now() + 30 * 60_000).toISOString(); // 30 minuti nel futuro

    const result = await getAuthenticatedGoogleClient({
      accessToken: 'token-in-cache',
      expiresAt: farFuture,
    });

    expect(mockGetAccessToken).not.toHaveBeenCalled();
    expect(result.refreshedToken).toBeUndefined();
    expect(result.client.credentials.access_token).toBe('token-in-cache');
  });

  it('bug che avrebbe potuto riprodursi: un token che scade entro il margine di sicurezza (5 minuti) non e trattato come valido', async () => {
    const almostExpired = new Date(Date.now() + 2 * 60_000).toISOString(); // 2 minuti nel futuro
    nextRefreshResult = {
      accessToken: 'token-rinnovato',
      expiryDate: Date.now() + 3600_000,
    };

    const result = await getAuthenticatedGoogleClient({
      accessToken: 'token-quasi-scaduto',
      expiresAt: almostExpired,
    });

    expect(mockGetAccessToken).toHaveBeenCalledTimes(1);
    expect(result.refreshedToken?.accessToken).toBe('token-rinnovato');
  });

  it('rinnova per davvero se non esiste nessuna cache', async () => {
    nextRefreshResult = {
      accessToken: 'primo-token',
      expiryDate: Date.now() + 3600_000,
    };

    const result = await getAuthenticatedGoogleClient({ accessToken: null, expiresAt: null });

    expect(mockGetAccessToken).toHaveBeenCalledTimes(1);
    expect(result.refreshedToken).toEqual({
      accessToken: 'primo-token',
      expiresAt: new Date(nextRefreshResult.expiryDate!).toISOString(),
    });
  });

  it('rinnova per davvero se la cache e gia scaduta', async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    nextRefreshResult = {
      accessToken: 'token-nuovo',
      expiryDate: Date.now() + 3600_000,
    };

    const result = await getAuthenticatedGoogleClient({ accessToken: 'token-vecchio', expiresAt: past });

    expect(mockGetAccessToken).toHaveBeenCalledTimes(1);
    expect(result.refreshedToken?.accessToken).toBe('token-nuovo');
  });

  it('un refresh fallito non restituisce nulla da persistere, ma il client resta utilizzabile', async () => {
    // nextRefreshResult resta vuoto: simula un refresh che non produce un
    // token (es. refresh token revocato) — comportamento reale confermato
    // di getAccessToken in quel caso, non un errore lanciato qui.
    const result = await getAuthenticatedGoogleClient({ accessToken: null, expiresAt: null });

    expect(mockGetAccessToken).toHaveBeenCalledTimes(1);
    expect(result.refreshedToken).toBeUndefined();
    expect(result.client).toBeDefined();
  });
});
