/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { toDayKey, zonedTimeToUtcMillis } from '@/lib/dateFormat';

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

const mockGetBusiness = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: (...args: unknown[]) => mockGetBusiness(...args),
}));

const mockFindActiveAppointments = jest.fn();
jest.mock('@/lib/appointments', () => ({
  findActiveAppointments: (...args: unknown[]) => mockFindActiveAppointments(...args),
}));

const mockRedirect = jest.fn();
mockRedirect.mockImplementation((path: string) => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
jest.mock('next/navigation', () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

// AccountShell (hamburger/drawer/chat) ha i suoi test dedicati
// (tests/AccountShell.test.tsx): qui basta un doppio passthrough, cosi'
// questi test restano concentrati sul contenuto della dashboard, non
// sugli interni della sidebar (che tra l'altro userebbe usePathname,
// non disponibile in questo ambiente di test senza un router reale).
jest.mock('@/app/components/AccountShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// AppointmentCancelButton ha i suoi test dedicati (tests/AppointmentCancelButton.test.tsx):
// qui basta un doppio con l'id visibile, cosi' questi test restano
// concentrati sul contenuto della dashboard. Il vero componente importa
// (transitivamente) lib/supabase, che senza le env var di Supabase
// fallirebbe a costruirsi in questo ambiente di test.
jest.mock('@/app/components/AppointmentCancelButton', () => ({
  __esModule: true,
  default: ({ appointmentId }: { appointmentId: string }) => (
    <button type="button" aria-label={`Cancella prenotazione ${appointmentId}`} />
  ),
}));

// AccountPage e' un Server Component async: e' semplicemente una funzione
// che ritorna una Promise<JSX>, la si puo' awaitare direttamente e
// renderizzare il risultato, senza bisogno delle macchinerie async di React.
import AccountPage from '@/app/account/page';

const TIMEZONE = 'Europe/Rome';
const BUSINESS = { timezone: TIMEZONE };

function appointment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'appt-1',
    serviceName: 'Taglio',
    durationMinutes: 30,
    calendarEventId: 'evt-1',
    startTime: new Date(Date.now() + 48 * 3_600_000).toISOString(),
    ...overrides,
  };
}

// Istante sicuro (20:00 locali) nel giorno di oggi/domani nel fuso del
// salone: evita la fragilita' di un semplice "+24h" su un timestamp, che
// vicino alla mezzanotte locale potrebbe scivolare sul giorno sbagliato.
function todayAt20(): string {
  const todayKey = toDayKey(new Date(), TIMEZONE);
  return new Date(zonedTimeToUtcMillis(todayKey, '20:00:00', TIMEZONE)).toISOString();
}

function tomorrowAt20(): string {
  const todayKey = toDayKey(new Date(), TIMEZONE);
  const [year, month, day] = todayKey.split('-').map(Number);
  const tomorrow = new Date(Date.UTC(year, month - 1, day));
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const tomorrowKey = tomorrow.toISOString().slice(0, 10);
  return new Date(zonedTimeToUtcMillis(tomorrowKey, '20:00:00', TIMEZONE)).toISOString();
}

describe('AccountPage (dashboard cliente)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetBusiness.mockResolvedValue(BUSINESS);
    mockGetClientName.mockResolvedValue(null);
    mockFindActiveAppointments.mockResolvedValue([]);
  });

  it('bug che deve restare corretto: senza un cookie di sessione valido reindirizza al login cliente', async () => {
    mockCookieGet.mockReturnValue(undefined);
    mockVerifyClientSessionToken.mockResolvedValue(null);

    await expect(AccountPage()).rejects.toThrow('NEXT_REDIRECT:/account/login');

    expect(mockGetClientName).not.toHaveBeenCalled();
    expect(mockFindActiveAppointments).not.toHaveBeenCalled();
  });

  it('mostra il nome del cliente se noto, e il numero come conferma della sessione', async () => {
    mockGetClientName.mockResolvedValue('Simone Matera');

    render(await AccountPage());

    expect(screen.getByText('Ciao, Simone Matera')).toBeInTheDocument();
    expect(screen.getByText(/393664571614/)).toBeInTheDocument();
  });

  it('mostra un saluto generico se il nome non e ancora noto', async () => {
    render(await AccountPage());

    expect(screen.getByText('Bentornato')).toBeInTheDocument();
  });

  it('stato vuoto: nessuna prenotazione mostra la CTA per prenotare, nessuna sezione appuntamenti', async () => {
    render(await AccountPage());

    expect(screen.getByText(/non hai ancora nessuna prenotazione/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Prenota' })).toHaveAttribute('href', '/account/prenota');
    expect(screen.queryByText('Prossimo appuntamento')).not.toBeInTheDocument();
    expect(screen.queryByText('Prenotazioni')).not.toBeInTheDocument();
  });

  it('con una sola prenotazione mostra solo la card "Prossimo appuntamento", nessuna sezione "Prenotazioni"', async () => {
    mockFindActiveAppointments.mockResolvedValue([appointment({ serviceName: 'Taglio' })]);

    render(await AccountPage());

    expect(screen.getByText('Prossimo appuntamento')).toBeInTheDocument();
    expect(screen.getByText('Taglio')).toBeInTheDocument();
    expect(screen.queryByText('Prenotazioni')).not.toBeInTheDocument();
  });

  it('bug da prevenire: con piu prenotazioni la prima cronologicamente e sempre quella in evidenza, non l-ultima dell-array', async () => {
    // findActiveAppointments ordina gia' per start_time crescente lato
    // Supabase: qui il mock rispetta lo stesso ordine (il piu' vicino nel
    // tempo per primo), esattamente come la query reale restituirebbe.
    mockFindActiveAppointments.mockResolvedValue([
      appointment({
        id: 'appt-vicino',
        serviceName: 'Barba',
        startTime: new Date(Date.now() + 24 * 3_600_000).toISOString(),
      }),
      appointment({
        id: 'appt-lontano',
        serviceName: 'Taglio e barba',
        startTime: new Date(Date.now() + 240 * 3_600_000).toISOString(),
      }),
    ]);

    render(await AccountPage());

    const featured = screen.getByText('Prossimo appuntamento').closest('section');
    expect(featured).not.toBeNull();
    expect(featured!.textContent).toContain('Barba');

    const list = screen.getByText('Prenotazioni').closest('section');
    expect(list).not.toBeNull();
    expect(list!.textContent).toContain('Taglio e barba');
    expect(list!.textContent).not.toContain('Barba');
  });

  it('mostra il badge "Oggi" se il prossimo appuntamento e nel giorno corrente (fuso del salone)', async () => {
    mockFindActiveAppointments.mockResolvedValue([appointment({ startTime: todayAt20() })]);

    render(await AccountPage());

    expect(screen.getByText('Oggi')).toBeInTheDocument();
  });

  it('mostra il badge "Domani" se il prossimo appuntamento e nel giorno successivo (fuso del salone)', async () => {
    mockFindActiveAppointments.mockResolvedValue([appointment({ startTime: tomorrowAt20() })]);

    render(await AccountPage());

    expect(screen.getByText('Domani')).toBeInTheDocument();
  });

  it('non mostra nessun badge se il prossimo appuntamento e oltre domani', async () => {
    mockFindActiveAppointments.mockResolvedValue([
      appointment({ startTime: new Date(Date.now() + 240 * 3_600_000).toISOString() }),
    ]);

    render(await AccountPage());

    expect(screen.queryByText('Oggi')).not.toBeInTheDocument();
    expect(screen.queryByText('Domani')).not.toBeInTheDocument();
  });

  it('non inventa dati del salone se non e raggiungibile: usa comunque le prenotazioni reali con un fuso di default', async () => {
    mockGetBusiness.mockResolvedValue(null);
    mockFindActiveAppointments.mockResolvedValue([appointment({ serviceName: 'Taglio' })]);

    render(await AccountPage());

    expect(screen.getByText('Taglio')).toBeInTheDocument();
  });
});
