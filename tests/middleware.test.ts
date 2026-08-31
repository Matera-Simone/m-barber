const mockGetUser = jest.fn();
const mockCreateServerClient = jest.fn();
mockCreateServerClient.mockReturnValue({
  auth: { getUser: mockGetUser },
});
jest.mock('@supabase/ssr', () => ({
  createServerClient: (...args: unknown[]) => mockCreateServerClient(...args),
}));

const mockVerifyClientSessionToken = jest.fn();
jest.mock('@/lib/clientSession', () => ({
  CLIENT_SESSION_COOKIE: 'client_session',
  verifyClientSessionToken: (...args: unknown[]) => mockVerifyClientSessionToken(...args),
}));

import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';

function makeRequest(path: string, cookie?: string): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie } : undefined,
  });
}

describe('middleware', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('bug che deve restare corretto: reindirizza a /login se non autenticato su un percorso protetto', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await middleware(makeRequest('/'));

    expect(res.headers.get('location')).toBe('http://localhost:3000/login');
  });

  it('non reindirizza /login stesso quando non autenticato (altrimenti loop infinito)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await middleware(makeRequest('/login'));

    expect(res.headers.get('location')).toBeNull();
  });

  it('non reindirizza il webhook WhatsApp anche senza sessione (Meta non fa login)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await middleware(makeRequest('/api/whatsapp/webhook'));

    expect(res.headers.get('location')).toBeNull();
  });

  it('non reindirizza il manifest PWA anche senza sessione (il browser deve poterlo leggere per proporre l-installazione)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await middleware(makeRequest('/manifest.webmanifest'));

    expect(res.headers.get('location')).toBeNull();
  });

  it('non reindirizza le icone della PWA anche senza sessione', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res192 = await middleware(makeRequest('/icon-192.png'));
    const res512 = await middleware(makeRequest('/icon-512.png'));

    expect(res192.headers.get('location')).toBeNull();
    expect(res512.headers.get('location')).toBeNull();
  });

  it('bug reale corretto: non reindirizza le immagini dei servizi (public/services/*) anche senza sessione', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await middleware(makeRequest('/services/taglio.png'));

    expect(res.headers.get('location')).toBeNull();
  });

  it('non reindirizza /sw.js anche senza sessione (deve registrarsi anche per un cliente non autenticato)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await middleware(makeRequest('/sw.js'));

    expect(res.headers.get('location')).toBeNull();
  });

  it('non reindirizza /offline.html anche senza sessione (precaricata dal service worker all-installazione)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await middleware(makeRequest('/offline.html'));

    expect(res.headers.get('location')).toBeNull();
  });

  it('non reindirizza /.well-known/assetlinks.json anche senza sessione (verificato da Google Play, non da un browser con login)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await middleware(makeRequest('/.well-known/assetlinks.json'));

    expect(res.headers.get('location')).toBeNull();
  });

  it('non reindirizza /screenshots/* anche senza sessione (elencati nel manifest /account, letti dal browser/store)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await middleware(makeRequest('/screenshots/scelta-servizio.png'));

    expect(res.headers.get('location')).toBeNull();
  });

  it('non reindirizza /privacy anche senza sessione (link pubblico, richiesto per Google Play)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await middleware(makeRequest('/privacy'));

    expect(res.headers.get('location')).toBeNull();
  });

  it('bug reale corretto (incidente 28/08/2026): i percorsi statici pubblici saltano del tutto Supabase, mai una dipendenza da getUser', async () => {
    const res = await middleware(makeRequest('/icon-192.png'));

    expect(res.headers.get('location')).toBeNull();
    expect(mockCreateServerClient).not.toHaveBeenCalled();
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it('bug reale corretto (incidente 28/08/2026): se Supabase non risponde in tempo, tratta come non autenticato invece di restare appeso', async () => {
    jest.useFakeTimers();
    // Mai risolta ne' rifiutata: simula esattamente il blocco reale (una
    // richiesta a Supabase che non torna mai), non un errore esplicito.
    mockGetUser.mockReturnValue(new Promise(() => {}));

    const resultPromise = middleware(makeRequest('/'));
    await jest.advanceTimersByTimeAsync(8000);
    const res = await resultPromise;

    expect(res.headers.get('location')).toBe('http://localhost:3000/login');
    jest.useRealTimers();
  });

  it('lascia passare un percorso protetto se autenticato', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } } });

    const res = await middleware(makeRequest('/impostazioni'));

    expect(res.headers.get('location')).toBeNull();
  });

  it('reindirizza da /login alla home se gia autenticato', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } } });

    const res = await middleware(makeRequest('/login'));

    expect(res.headers.get('location')).toBe('http://localhost:3000/');
  });

  describe('area cliente (/account)', () => {
    it('reindirizza a /account/login se senza sessione cliente, senza mai toccare la sessione admin', async () => {
      const res = await middleware(makeRequest('/account'));

      expect(res.headers.get('location')).toBe('http://localhost:3000/account/login');
      // Bug che deve restare corretto: l-area cliente e' un ramo separato,
      // il controllo admin (Supabase Auth) non deve nemmeno essere
      // interrogato per un percorso /account.
      expect(mockGetUser).not.toHaveBeenCalled();
    });

    it('non reindirizza /account/login stesso senza sessione (altrimenti loop infinito)', async () => {
      const res = await middleware(makeRequest('/account/login'));

      expect(res.headers.get('location')).toBeNull();
    });

    it('non reindirizza /account/registrati senza sessione', async () => {
      const res = await middleware(makeRequest('/account/registrati'));

      expect(res.headers.get('location')).toBeNull();
    });

    it('non reindirizza /account/recupera-password senza sessione', async () => {
      const res = await middleware(makeRequest('/account/recupera-password'));

      expect(res.headers.get('location')).toBeNull();
    });

    it('reindirizza da /account/recupera-password ad /account se gia con una sessione cliente valida', async () => {
      mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });

      const res = await middleware(makeRequest('/account/recupera-password', 'client_session=token-valido'));

      expect(res.headers.get('location')).toBe('http://localhost:3000/account');
    });

    it('bug reale corretto: non reindirizza il manifest PWA di /account senza sessione (altrimenti l-installazione fallirebbe anche da /account/login)', async () => {
      const res = await middleware(makeRequest('/account/manifest.webmanifest'));

      expect(res.headers.get('location')).toBeNull();
    });

    it('lascia passare /account con un cookie di sessione cliente valido', async () => {
      mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });

      const res = await middleware(makeRequest('/account', 'client_session=token-valido'));

      expect(res.headers.get('location')).toBeNull();
      expect(mockVerifyClientSessionToken).toHaveBeenCalledWith('token-valido');
    });

    it('un cookie di sessione cliente non valido conta come non autenticato', async () => {
      mockVerifyClientSessionToken.mockResolvedValue(null);

      const res = await middleware(makeRequest('/account', 'client_session=token-scaduto'));

      expect(res.headers.get('location')).toBe('http://localhost:3000/account/login');
    });

    it('reindirizza da /account/login ad /account se gia con una sessione cliente valida', async () => {
      mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });

      const res = await middleware(makeRequest('/account/login', 'client_session=token-valido'));

      expect(res.headers.get('location')).toBe('http://localhost:3000/account');
    });

    it('bug reale corretto: non reindirizza il manifest PWA di /account anche con una sessione cliente valida (altrimenti l-installazione fallisce proprio quando il cliente e gia loggato)', async () => {
      mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });

      const res = await middleware(makeRequest('/account/manifest.webmanifest', 'client_session=token-valido'));

      expect(res.headers.get('location')).toBeNull();
    });

    it('una sessione admin valida non basta per entrare nell-area cliente (i due controlli sono indipendenti)', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
      mockVerifyClientSessionToken.mockResolvedValue(null);

      const res = await middleware(makeRequest('/account'));

      expect(res.headers.get('location')).toBe('http://localhost:3000/account/login');
    });
  });

  it('una sessione cliente valida non basta per entrare nella dashboard admin (i due controlli sono indipendenti)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });

    const res = await middleware(makeRequest('/', 'client_session=token-valido'));

    expect(res.headers.get('location')).toBe('http://localhost:3000/login');
  });
});
