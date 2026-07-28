const mockGetUser = jest.fn();
const mockCreateServerClient = jest.fn();
mockCreateServerClient.mockReturnValue({
  auth: { getUser: mockGetUser },
});
jest.mock('@supabase/ssr', () => ({
  createServerClient: (...args: unknown[]) => mockCreateServerClient(...args),
}));

import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';

function makeRequest(path: string): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`);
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
});
