const mockRegisterClient = jest.fn();
const mockVerifyClientPassword = jest.fn();
jest.mock('@/lib/clients', () => ({
  registerClient: (...args: unknown[]) => mockRegisterClient(...args),
  verifyClientPassword: (...args: unknown[]) => mockVerifyClientPassword(...args),
}));

const mockCreateClientSessionToken = jest.fn();
jest.mock('@/lib/clientSession', () => ({
  CLIENT_SESSION_COOKIE: 'client_session',
  createClientSessionToken: (...args: unknown[]) => mockCreateClientSessionToken(...args),
}));

const mockCookieSet = jest.fn();
const mockCookieDelete = jest.fn();
jest.mock('next/headers', () => ({
  cookies: () => ({ set: mockCookieSet, delete: mockCookieDelete }),
}));

// Stesso motivo di tests/loginActions.test.ts: redirect() lancia un errore
// speciale in Next.js per interrompere il rendering.
const mockRedirect = jest.fn();
mockRedirect.mockImplementation((path: string) => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
jest.mock('next/navigation', () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

import { loginClientAction, logoutClientAction, registerClientAction } from '@/app/account/actions';

describe('registerClientAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateClientSessionToken.mockResolvedValue('token-di-sessione');
  });

  it('rifiuta input non validi senza chiamare registerClient', async () => {
    const result = await registerClientAction({ phone: '123', password: 'corta' });

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockRegisterClient).not.toHaveBeenCalled();
  });

  it('su successo imposta il cookie di sessione e restituisce success:true', async () => {
    mockRegisterClient.mockResolvedValue({ success: true });

    const result = await registerClientAction({
      phone: '366 4571614',
      password: 'segreta123',
      name: 'Simone Matera',
    });

    expect(result).toEqual({ success: true });
    expect(mockRegisterClient).toHaveBeenCalledWith('393664571614', 'segreta123', 'Simone Matera');
    expect(mockCreateClientSessionToken).toHaveBeenCalledWith('393664571614');
    expect(mockCookieSet).toHaveBeenCalledWith(
      'client_session',
      'token-di-sessione',
      expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/' })
    );
  });

  it('propaga il messaggio di errore se registerClient fallisce, senza impostare nessun cookie', async () => {
    mockRegisterClient.mockResolvedValue({
      success: false,
      reason: 'Numero già registrato, prova ad accedere.',
    });

    const result = await registerClientAction({
      phone: '3664571614',
      password: 'segreta123',
      name: 'Simone Matera',
    });

    expect(result).toEqual({ success: false, error: 'Numero già registrato, prova ad accedere.' });
    expect(mockCookieSet).not.toHaveBeenCalled();
  });
});

describe('loginClientAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateClientSessionToken.mockResolvedValue('token-di-sessione');
  });

  it('rifiuta input non validi senza chiamare verifyClientPassword', async () => {
    const result = await loginClientAction({ phone: '123', password: 'corta' });

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockVerifyClientPassword).not.toHaveBeenCalled();
  });

  it('su password corretta imposta il cookie di sessione', async () => {
    mockVerifyClientPassword.mockResolvedValue(true);

    const result = await loginClientAction({ phone: '366 4571614', password: 'segreta123' });

    expect(result).toEqual({ success: true });
    expect(mockCookieSet).toHaveBeenCalledWith('client_session', 'token-di-sessione', expect.anything());
  });

  it('su password sbagliata risponde con un messaggio generico, nessun cookie', async () => {
    mockVerifyClientPassword.mockResolvedValue(false);

    const result = await loginClientAction({ phone: '3664571614', password: 'sbagliata123' });

    expect(result).toEqual({ success: false, error: 'Numero o password non corretti.' });
    expect(mockCookieSet).not.toHaveBeenCalled();
  });
});

describe('logoutClientAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('elimina il cookie di sessione e redirige al login cliente', async () => {
    await expect(logoutClientAction()).rejects.toThrow('NEXT_REDIRECT:/account/login');

    expect(mockCookieDelete).toHaveBeenCalledWith('client_session');
  });
});
