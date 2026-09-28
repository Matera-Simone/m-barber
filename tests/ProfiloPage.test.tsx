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
const mockGetClientEmail = jest.fn();
jest.mock('@/lib/clients', () => ({
  getClientName: (...args: unknown[]) => mockGetClientName(...args),
  getClientEmail: (...args: unknown[]) => mockGetClientEmail(...args),
  getFreedSlotAlertsEnabled: (...args: unknown[]) => mockGetFreedSlotAlertsEnabled(...args),
}));
const mockGetFreedSlotAlertsEnabled = jest.fn();

// FreedSlotAlertCard ha i suoi test dedicati (tests/FreedSlotAlertCard.test.tsx):
// qui basta un doppio che mostri la preferenza iniziale ricevuta.
jest.mock('@/app/components/FreedSlotAlertCard', () => ({
  __esModule: true,
  default: ({ initialAlertsEnabled }: { initialAlertsEnabled: boolean }) => (
    <div data-testid="freed-slot-alert-card" data-enabled={String(initialAlertsEnabled)} />
  ),
}));

const mockLogoutClientAction = jest.fn();
const mockSubscribeClientToPushAction = jest.fn();
const mockUnsubscribeClientFromPushAction = jest.fn();
jest.mock('@/app/account/actions', () => ({
  logoutClientAction: (...args: unknown[]) => mockLogoutClientAction(...args),
  subscribeClientToPushAction: (...args: unknown[]) => mockSubscribeClientToPushAction(...args),
  unsubscribeClientFromPushAction: (...args: unknown[]) => mockUnsubscribeClientFromPushAction(...args),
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

// PushNotificationToggle ha i suoi test dedicati (tests/PushNotificationToggle.test.tsx):
// qui basta un doppio che mostri quali action ha ricevuto, cosi' questi
// test restano concentrati sul contenuto della pagina profilo.
jest.mock('@/app/components/PushNotificationToggle', () => ({
  __esModule: true,
  default: ({ subscribeAction, unsubscribeAction }: { subscribeAction: unknown; unsubscribeAction: unknown }) => (
    <div data-testid="push-toggle" data-has-actions={Boolean(subscribeAction && unsubscribeAction)} />
  ),
}));

// EmailSettingsForm ha i suoi test dedicati altrove: qui basta un doppio
// che mostri l-email iniziale ricevuta, stesso principio degli altri.
jest.mock('@/app/components/EmailSettingsForm', () => ({
  __esModule: true,
  default: ({ initialEmail }: { initialEmail: string | null }) => (
    <div data-testid="email-form" data-initial-email={initialEmail ?? ''} />
  ),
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
    mockGetClientEmail.mockResolvedValue('simone@esempio.it');

    render(await ProfiloPage());

    expect(screen.getByText('Simone Matera')).toBeInTheDocument();
    expect(screen.getByText('+393664571614')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elimina il mio account' })).toBeInTheDocument();
  });

  it('mostra "Non impostato" onestamente se il nome non e ancora noto, senza inventarlo', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetClientName.mockResolvedValue(null);
    mockGetClientEmail.mockResolvedValue(null);

    render(await ProfiloPage());

    expect(screen.getByText('Non impostato')).toBeInTheDocument();
  });

  it('mostra "Esci", un bottone di submit dentro un form separato (Server Action di logout) — spostato qui dal drawer rimosso', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetClientName.mockResolvedValue('Simone Matera');
    mockGetClientEmail.mockResolvedValue('simone@esempio.it');

    render(await ProfiloPage());

    const exitButton = screen.getByRole('button', { name: 'Esci' });
    expect(exitButton).toHaveAttribute('type', 'submit');
    expect(exitButton.closest('form')).not.toBeNull();
  });

  it('mostra la sezione Notifiche, passando le Server Action del cliente (non quelle admin)', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetClientName.mockResolvedValue('Simone Matera');
    mockGetClientEmail.mockResolvedValue('simone@esempio.it');

    render(await ProfiloPage());

    expect(screen.getByText('Notifiche')).toBeInTheDocument();
    // Bug reale corretto: il testo menzionava solo il promemoria del
    // giorno prima, ma il sistema manda anche quello un'ora prima
    // (vedi appointment-hour-reminder) — la copia non lo diceva.
    expect(screen.getByText(/il giorno prima e un'ora prima del tuo/)).toBeInTheDocument();
    const toggle = screen.getByTestId('push-toggle');
    expect(toggle).toHaveAttribute('data-has-actions', 'true');
  });

  it('mostra la sezione Email di recupero, passando l-email gia salvata al form', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetClientName.mockResolvedValue('Simone Matera');
    mockGetClientEmail.mockResolvedValue('simone@esempio.it');

    render(await ProfiloPage());

    expect(screen.getByText('Email di recupero')).toBeInTheDocument();
    const form = screen.getByTestId('email-form');
    expect(form).toHaveAttribute('data-initial-email', 'simone@esempio.it');
  });

  it('bug da prevenire: se l-email non e ancora stata salvata, il form riceve null (non inventa un valore)', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetClientName.mockResolvedValue('Simone Matera');
    mockGetClientEmail.mockResolvedValue(null);

    render(await ProfiloPage());

    const form = screen.getByTestId('email-form');
    expect(form).toHaveAttribute('data-initial-email', '');
  });

  it('richiesta del professionista: la card "si e liberato un posto" sta nel profilo, con la preferenza reale del cliente', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetClientName.mockResolvedValue('Simone Matera');
    mockGetClientEmail.mockResolvedValue('simone@esempio.it');
    mockGetFreedSlotAlertsEnabled.mockResolvedValue(false);

    render(await ProfiloPage());

    expect(screen.getByTestId('freed-slot-alert-card')).toHaveAttribute('data-enabled', 'false');
    expect(mockGetFreedSlotAlertsEnabled).toHaveBeenCalledWith('393664571614');
  });
});
