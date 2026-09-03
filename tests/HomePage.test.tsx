/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

const mockGetBusiness = jest.fn();
const mockUpdateGoogleTokenCache = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: (...args: unknown[]) => mockGetBusiness(...args),
  updateGoogleTokenCache: (...args: unknown[]) => mockUpdateGoogleTokenCache(...args),
}));

const mockGetAuthenticatedGoogleClient = jest.fn();
jest.mock('@/lib/googleAuth', () => ({
  getAuthenticatedGoogleClient: (...args: unknown[]) => mockGetAuthenticatedGoogleClient(...args),
}));

const CALENDAR_URL = 'https://calendar.google.com/calendar/r';
const mockBuildCalendarClient = jest.fn((_client: unknown) => ({}));
const mockGetGoogleCalendarUrl = jest.fn(() => CALENDAR_URL);
jest.mock('@/lib/calendar', () => ({
  buildCalendarClient: (client: unknown) => mockBuildCalendarClient(client),
  getGoogleCalendarUrl: () => mockGetGoogleCalendarUrl(),
}));

const mockListConfirmedAppointments = jest.fn();
const mockListTodayAppointments = jest.fn();
const mockGroupUpcomingAppointmentsByDay = jest.fn();
jest.mock('@/lib/appointments', () => ({
  listConfirmedAppointments: (...args: unknown[]) => mockListConfirmedAppointments(...args),
  listTodayAppointments: (...args: unknown[]) => mockListTodayAppointments(...args),
  groupUpcomingAppointmentsByDay: (...args: unknown[]) => mockGroupUpcomingAppointmentsByDay(...args),
}));

const mockListServices = jest.fn();
jest.mock('@/lib/services', () => ({
  listServices: (...args: unknown[]) => mockListServices(...args),
}));

const mockGetSystemStatus = jest.fn();
jest.mock('@/lib/systemStatus', () => ({
  getSystemStatus: (...args: unknown[]) => mockGetSystemStatus(...args),
}));

const mockSubscribeToPushAction = jest.fn();
const mockUnsubscribeFromPushAction = jest.fn();
jest.mock('@/app/actions', () => ({
  subscribeToPushAction: (...args: unknown[]) => mockSubscribeToPushAction(...args),
  unsubscribeFromPushAction: (...args: unknown[]) => mockUnsubscribeFromPushAction(...args),
}));

// Stesso motivo di AccountPage.test.tsx: qui basta un doppio passthrough,
// non serve un router reale per usePathname (AdminSidebar).
jest.mock('@/app/components/AdminShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// RecentAppointments ha i suoi test dedicati (tests/RecentAppointments.test.tsx,
// incluse le sezioni "Prossimo appuntamento"/KPI/timeline che ora possiede):
// qui basta un doppio che mostri quali prop ha ricevuto, cosi' questi test
// restano concentrati sul contenuto della pagina (header, stato, footer).
jest.mock('@/app/components/RecentAppointments', () => ({
  __esModule: true,
  default: ({
    initialItems,
    timezone,
    businessId,
    services,
    calendarUrl,
    initialNowMs,
  }: {
    initialItems: unknown[];
    timezone: string;
    businessId: string;
    services: unknown[];
    calendarUrl: string;
    initialNowMs: number;
  }) => (
    <div
      data-testid="recent-appointments"
      data-items-count={initialItems.length}
      data-timezone={timezone}
      data-business-id={businessId}
      data-services-count={services.length}
      data-calendar-url={calendarUrl}
      data-has-now-ms={typeof initialNowMs === 'number'}
    />
  ),
}));

// Stesso principio di ProfiloPage.test.tsx: PushNotificationToggle ha i
// suoi test dedicati, qui basta un doppio che mostri le action ricevute.
jest.mock('@/app/components/PushNotificationToggle', () => ({
  __esModule: true,
  default: ({ subscribeAction, unsubscribeAction }: { subscribeAction: unknown; unsubscribeAction: unknown }) => (
    <div data-testid="push-toggle" data-has-actions={Boolean(subscribeAction && unsubscribeAction)} />
  ),
}));

import Home from '@/app/page';

const BUSINESS = {
  id: 'biz-1',
  name: 'M-Barber',
  timezone: 'Europe/Rome',
  googleAccessToken: 'token',
  googleAccessTokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
};

describe('Home (dashboard admin)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetBusiness.mockResolvedValue(BUSINESS);
    mockGetAuthenticatedGoogleClient.mockResolvedValue({ client: {}, refreshedToken: null });
    mockListConfirmedAppointments.mockResolvedValue([]);
    mockListTodayAppointments.mockResolvedValue([]);
    mockGroupUpcomingAppointmentsByDay.mockReturnValue([]);
    mockListServices.mockResolvedValue([]);
    mockGetSystemStatus.mockResolvedValue({ calendarConnected: true });
  });

  it('bug che deve restare corretto: mostra un errore onesto se il business non si carica, niente dati inventati', async () => {
    mockGetBusiness.mockResolvedValue(null);

    render(await Home());

    expect(mockListConfirmedAppointments).not.toHaveBeenCalled();
    expect(screen.getByText(/Non riesco a caricare/)).toBeInTheDocument();
  });

  it('il titolo "Configurazione del salone" e la sua descrizione sono spariti dalla dashboard', async () => {
    render(await Home());

    expect(screen.queryByText('Configurazione del salone')).not.toBeInTheDocument();
    expect(screen.queryByText(/Queste impostazioni guidano/)).not.toBeInTheDocument();
  });

  it('saluta con il nome del salone, mostrando la data di oggi', async () => {
    render(await Home());

    expect(screen.getByRole('heading', { name: /Buon(giorno|asera), M-Barber/ })).toBeInTheDocument();
  });

  it('"+ Nuovo appuntamento" e- il CTA primario, apre Google Calendar in una nuova scheda', async () => {
    render(await Home());

    const cta = screen.getByRole('link', { name: '+ Nuovo appuntamento' });
    expect(cta).toHaveAttribute('href', CALENDAR_URL);
    expect(cta).toHaveAttribute('target', '_blank');
  });

  it('passa a RecentAppointments tutti i dati reali (nessuno inventato)', async () => {
    mockListTodayAppointments.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
    mockListServices.mockResolvedValue([{ id: 'svc-1', name: 'Taglio', durationMinutes: 30, priceEuros: 13 }]);

    render(await Home());

    const widget = screen.getByTestId('recent-appointments');
    expect(widget).toHaveAttribute('data-items-count', '2');
    expect(widget).toHaveAttribute('data-timezone', 'Europe/Rome');
    expect(widget).toHaveAttribute('data-business-id', 'biz-1');
    expect(widget).toHaveAttribute('data-services-count', '1');
    expect(widget).toHaveAttribute('data-calendar-url', CALENDAR_URL);
    expect(widget).toHaveAttribute('data-has-now-ms', 'true');
  });

  it('Google Calendar sincronizzato: solo un indicatore discreto, nessun banner invasivo', async () => {
    mockGetSystemStatus.mockResolvedValue({ calendarConnected: true });

    render(await Home());

    expect(screen.getByText('Sincronizzato')).toBeInTheDocument();
    expect(screen.queryByText(/non è sincronizzato/)).not.toBeInTheDocument();
  });

  it('bug reale prevenuto: un vero errore di sincronizzazione diventa evidente, non un pallino discreto', async () => {
    mockGetSystemStatus.mockResolvedValue({ calendarConnected: false });

    render(await Home());

    expect(screen.queryByText('Sincronizzato')).not.toBeInTheDocument();
    expect(screen.getByText(/Google Calendar non è sincronizzato/)).toBeInTheDocument();
  });

  it('bug reale prevenuto: nessun riferimento all-assistente WhatsApp in dashboard (canale ancora in sandbox, non operativo)', async () => {
    render(await Home());

    expect(screen.queryByText(/Assistente WhatsApp/)).not.toBeInTheDocument();
  });
});
