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

const mockLogoutClientAction = jest.fn();
jest.mock('@/app/account/actions', () => ({
  logoutClientAction: (...args: unknown[]) => mockLogoutClientAction(...args),
}));

const mockRedirect = jest.fn();
mockRedirect.mockImplementation((path: string) => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
jest.mock('next/navigation', () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

// Stesso motivo di AccountPage.test.tsx: qui basta un doppio passthrough,
// non serve un router reale per usePathname.
jest.mock('@/app/components/AccountShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// DeleteAccountButton ha i suoi test dedicati (tests/DeleteAccountButton.test.tsx):
// qui basta un doppio, cosi' questi test restano concentrati sul
// contenuto della pagina profilo.
jest.mock('@/app/components/DeleteAccountButton', () => ({
  __esModule: true,
  default: () => <button type="button">Elimina il mio account</button>,
}));

import ProfiloPage from '@/app/account/profilo/page';

describe('ProfiloPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('redirige al login cliente senza una sessione valida', async () => {
    mockCookieGet.mockReturnValue(undefined);
    mockVerifyClientSessionToken.mockResolvedValue(null);

    await expect(ProfiloPage()).rejects.toThrow('NEXT_REDIRECT:/account/login');
  });

  it('mostra nome e telefono del cliente, e il bottone di eliminazione account', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetClientName.mockResolvedValue('Simone Matera');

    render(await ProfiloPage());

    expect(screen.getByText('Simone Matera')).toBeInTheDocument();
    expect(screen.getByText('+393664571614')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elimina il mio account' })).toBeInTheDocument();
  });

  it('mostra "Non impostato" onestamente se il nome non e ancora noto, senza inventarlo', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetClientName.mockResolvedValue(null);

    render(await ProfiloPage());

    expect(screen.getByText('Non impostato')).toBeInTheDocument();
  });

  it('mostra "Esci", un bottone di submit dentro un form separato (Server Action di logout) — spostato qui dal drawer rimosso', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetClientName.mockResolvedValue('Simone Matera');

    render(await ProfiloPage());

    const exitButton = screen.getByRole('button', { name: 'Esci' });
    expect(exitButton).toHaveAttribute('type', 'submit');
    expect(exitButton.closest('form')).not.toBeNull();
  });
});
