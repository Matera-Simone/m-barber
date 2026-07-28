const mockCookiesGetAll = jest.fn();
const mockCookiesSet = jest.fn();
jest.mock('next/headers', () => ({
  cookies: jest.fn(() => ({
    getAll: mockCookiesGetAll,
    set: mockCookiesSet,
  })),
}));

const mockCreateServerClient = jest.fn();
jest.mock('@supabase/ssr', () => ({
  createServerClient: (...args: unknown[]) => mockCreateServerClient(...args),
}));

import { createSupabaseServerClient } from '@/lib/supabaseAuth';

describe('createSupabaseServerClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  });

  it('crea il client con url e anon key dalle env var (mai la service role key)', () => {
    createSupabaseServerClient();

    expect(mockCreateServerClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'anon-key',
      expect.objectContaining({ cookies: expect.any(Object) })
    );
  });

  it('getAll legge i cookie della richiesta corrente', () => {
    mockCookiesGetAll.mockReturnValue([{ name: 'sb-token', value: 'x' }]);

    createSupabaseServerClient();
    const { cookies: cookieHandlers } = mockCreateServerClient.mock.calls[0][2];

    expect(cookieHandlers.getAll()).toEqual([{ name: 'sb-token', value: 'x' }]);
  });

  it('setAll scrive ogni cookie tramite il cookie store', () => {
    createSupabaseServerClient();
    const { cookies: cookieHandlers } = mockCreateServerClient.mock.calls[0][2];

    cookieHandlers.setAll([{ name: 'sb-token', value: 'y', options: { path: '/' } }]);

    expect(mockCookiesSet).toHaveBeenCalledWith('sb-token', 'y', { path: '/' });
  });

  it('setAll non esplode se il cookie store lancia (chiamato da un Server Component)', () => {
    mockCookiesSet.mockImplementation(() => {
      throw new Error('Cookies can only be modified in a Server Action or Route Handler');
    });

    createSupabaseServerClient();
    const { cookies: cookieHandlers } = mockCreateServerClient.mock.calls[0][2];

    expect(() =>
      cookieHandlers.setAll([{ name: 'sb-token', value: 'y', options: {} }])
    ).not.toThrow();
  });
});
