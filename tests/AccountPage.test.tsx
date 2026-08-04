/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

const mockCookieGet = jest.fn();
jest.mock('next/headers', () => ({
  cookies: () => ({ get: mockCookieGet }),
}));

const mockVerifyClientSessionToken = jest.fn();
jest.mock('@/lib/clientSession', () => ({
  CLIENT_SESSION_COOKIE: 'client_session',
  verifyClientSessionToken: (...args: unknown[]) => mockVerifyClientSessionToken(...args),
}));

const mockGetClientName = jest.fn();
jest.mock('@/lib/clients', () => ({
  getClientName: (...args: unknown[]) => mockGetClientName(...args),
}));

const mockRedirect = jest.fn();
mockRedirect.mockImplementation((path: string) => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
jest.mock('next/navigation', () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

// AccountPage e' un Server Component async: e' semplicemente una funzione
// che ritorna una Promise<JSX>, la si puo' awaitare direttamente e
// renderizzare il risultato, senza bisogno delle macchinerie async di React.
import AccountPage from '@/app/account/page';

describe('AccountPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('mostra il nome del cliente se noto, e il numero come conferma della sessione', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetClientName.mockResolvedValue('Simone Matera');

    render(await AccountPage());

    expect(screen.getByText('Ciao, Simone Matera')).toBeInTheDocument();
    expect(screen.getByText(/393664571614/)).toBeInTheDocument();
  });

  it('mostra un saluto generico se il nome non e ancora noto', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetClientName.mockResolvedValue(null);

    render(await AccountPage());

    expect(screen.getByText('Bentornato')).toBeInTheDocument();
  });

  it('bug che deve restare corretto: senza un cookie di sessione valido reindirizza al login cliente, anche se il middleware dovrebbe gia bloccarlo prima', async () => {
    mockCookieGet.mockReturnValue(undefined);
    mockVerifyClientSessionToken.mockResolvedValue(null);

    await expect(AccountPage()).rejects.toThrow('NEXT_REDIRECT:/account/login');

    expect(mockGetClientName).not.toHaveBeenCalled();
  });
});
