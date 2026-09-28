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
const mockGetClientEmail = jest.fn();
jest.mock('@/lib/clients', () => ({
  getClientName: (...args: unknown[]) => mockGetClientName(...args),
  getClientEmail: (...args: unknown[]) => mockGetClientEmail(...args),
}));

const mockGetBusiness = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: (...args: unknown[]) => mockGetBusiness(...args),
}));

const mockFindActiveAppointments = jest.fn();
const mockFindPastAppointments = jest.fn();
jest.mock('@/lib/appointments', () => ({
  findActiveAppointments: (...args: unknown[]) => mockFindActiveAppointments(...args),
  findPastAppointments: (...args: unknown[]) => mockFindPastAppointments(...args),
}));

const mockListServices = jest.fn();
jest.mock('@/lib/services', () => ({
  listServices: (...args: unknown[]) => mockListServices(...args),
}));

// Le Server Action del cliente non servono qui: un doppio basta a far
// risolvere un eventuale import (anche transitivo) senza tirare dentro
// lib/pushSubscriptions/lib/supabase.
jest.mock('@/app/account/actions', () => ({
  subscribeClientToPushAction: jest.fn(),
  unsubscribeClientFromPushAction: jest.fn(),
}));

const mockRedirect = jest.fn();
mockRedirect.mockImplementation((path: string) => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
jest.mock('next/navigation', () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

// AccountShell (hamburger/drawer/bottom nav) ha i suoi test dedicati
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

// FreedSlotAlertCard ha i suoi test dedicati (tests/FreedSlotAlertCard.test.tsx),
// che coprono gia' il boilerplate del Push API (browser non supportato,
// permesso negato, iscrizione, errori): qui basta un doppio, cosi' questi
// test restano concentrati sul contenuto della dashboard.
jest.mock('@/app/components/FreedSlotAlertCard', () => ({
  __esModule: true,
  default: () => <div data-testid="freed-slot-alert-card" />,
}));

// Il form dentro MissingEmailCard (EmailSettingsForm) importa la Server
// Action di aggiornamento email: qui conta solo se la card compare o no.
jest.mock('@/app/components/MissingEmailCard', () => ({
  __esModule: true,
  default: () => <div data-testid="missing-email-card" />,
}));

// AccountPage e' un Server Component async: e' semplicemente una funzione
// che ritorna una Promise<JSX>, la si puo' awaitare direttamente e
// renderizzare il risultato, senza bisogno delle macchinerie async di React.
import AccountPage from '@/app/account/page';

const TIMEZONE = 'Europe/Rome';
const BUSINESS = { id: 'biz-1', name: 'M-Barber', timezone: TIMEZONE };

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
    mockGetClientEmail.mockResolvedValue('maria@esempio.it');
    mockFindActiveAppointments.mockResolvedValue([]);
    mockFindPastAppointments.mockResolvedValue([]);
    mockListServices.mockResolvedValue([]);
  });

  it('bug che deve restare corretto: senza un cookie di sessione valido reindirizza al login cliente', async () => {
    mockCookieGet.mockReturnValue(undefined);
    mockVerifyClientSessionToken.mockResolvedValue(null);

    await expect(AccountPage()).rejects.toThrow('NEXT_REDIRECT:/account/login');

    expect(mockGetClientName).not.toHaveBeenCalled();
    expect(mockFindActiveAppointments).not.toHaveBeenCalled();
  });

  it('mostra solo il primo nome del cliente se noto, senza mostrare informazioni tecniche (telefono)', async () => {
    mockGetClientName.mockResolvedValue('Simone Matera');

    render(await AccountPage());

    expect(screen.getByRole('heading', { name: /^Ciao Simone/ })).toBeInTheDocument();
    expect(screen.queryByText(/Matera/)).not.toBeInTheDocument();
    expect(screen.queryByText(/393664571614/)).not.toBeInTheDocument();
  });

  it('mostra il nome del salone nel sottotitolo, dato reale non inventato', async () => {
    render(await AccountPage());

    expect(screen.getByText('Bentornato da M-Barber')).toBeInTheDocument();
  });

  it('mostra un saluto generico (nessun nome) se il nome del cliente non e ancora noto', async () => {
    render(await AccountPage());

    expect(screen.getByRole('heading', { name: 'Ciao \u{1F44B}' })).toBeInTheDocument();
  });

  it('bug reale prevenuto: senza business non inventa un nome del salone, ricade su un sottotitolo generico', async () => {
    mockGetBusiness.mockResolvedValue(null);
    mockFindActiveAppointments.mockResolvedValue([appointment({ serviceName: 'Taglio' })]);

    render(await AccountPage());

    expect(screen.getByText('Bentornato')).toBeInTheDocument();
    expect(screen.queryByText(/Bentornato da/)).not.toBeInTheDocument();
  });

  it('stato vuoto: nessuna prenotazione mostra la CTA per prenotare', async () => {
    render(await AccountPage());

    expect(screen.getByText('Non hai ancora appuntamenti.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Prenota il tuo prossimo taglio/ })).toHaveAttribute(
      'href',
      '/account/prenota'
    );
    expect(screen.queryByText('Altri appuntamenti')).not.toBeInTheDocument();
  });

  it('con una sola prenotazione mostra la card "Prossimo appuntamento", nessuna sezione "Altri appuntamenti"', async () => {
    mockFindActiveAppointments.mockResolvedValue([appointment({ serviceName: 'Taglio' })]);

    render(await AccountPage());

    expect(screen.getByText('Prossimo appuntamento')).toBeInTheDocument();
    expect(screen.getByText('Taglio')).toBeInTheDocument();
    expect(screen.queryByText('Altri appuntamenti')).not.toBeInTheDocument();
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

    const list = screen.getByText('Altri appuntamenti').closest('section');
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

  it('mostra "Tra N giorni" se il prossimo appuntamento e oltre domani', async () => {
    mockFindActiveAppointments.mockResolvedValue([
      appointment({ startTime: new Date(Date.now() + 240 * 3_600_000).toISOString() }),
    ]);

    render(await AccountPage());

    expect(screen.queryByText('Oggi')).not.toBeInTheDocument();
    expect(screen.queryByText('Domani')).not.toBeInTheDocument();
    expect(screen.getByText(/^Tra \d+ giorni$/)).toBeInTheDocument();
  });

  it('non inventa dati del salone se non e raggiungibile: usa comunque le prenotazioni reali con un fuso di default', async () => {
    mockGetBusiness.mockResolvedValue(null);
    mockFindActiveAppointments.mockResolvedValue([appointment({ serviceName: 'Taglio' })]);

    render(await AccountPage());

    expect(screen.getByText('Taglio')).toBeInTheDocument();
    // Senza business non c'e' un business.id: i servizi non vengono
    // nemmeno interrogati, mai inventati (principio 5).
    expect(mockListServices).not.toHaveBeenCalled();
  });

  it('"Prenota di nuovo": propone i servizi usati piu di recente, con link diretto alla prenotazione', async () => {
    mockFindPastAppointments.mockResolvedValue([
      appointment({ id: 'past-1', serviceName: 'Barba', startTime: '2026-01-01T10:00:00Z' }),
    ]);
    mockListServices.mockResolvedValue([
      { id: 'svc-barba', name: 'Barba', durationMinutes: 20, priceEuros: 15 },
      { id: 'svc-taglio', name: 'Taglio', durationMinutes: 30, priceEuros: 20 },
    ]);

    render(await AccountPage());

    expect(screen.getByText('Prenota di nuovo')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Barba/ });
    expect(link).toHaveAttribute('href', '/account/prenota?servizio=svc-barba');
  });

  it('bug reale corretto: "Prenota di nuovo" mostra l-intero catalogo, nessun servizio escluso dal limite fisso di prima', async () => {
    mockFindPastAppointments.mockResolvedValue([
      appointment({ id: 'past-1', serviceName: 'Taglio', startTime: '2026-01-01T10:00:00Z' }),
    ]);
    mockListServices.mockResolvedValue([
      { id: 'svc-barba', name: 'Barba', durationMinutes: 20, priceEuros: 15 },
      { id: 'svc-shampoo-taglio', name: 'Shampoo e Taglio', durationMinutes: 45, priceEuros: 14 },
      { id: 'svc-taglio', name: 'Taglio', durationMinutes: 30, priceEuros: 13 },
      { id: 'svc-taglio-barba', name: 'Taglio e Barba', durationMinutes: 40, priceEuros: 25 },
    ]);

    render(await AccountPage());

    // Prima del fix, il quarto servizio in ordine (qui "Taglio e Barba")
    // restava sempre fuori: il limite era fisso a 2 card, indipendente
    // da quanti servizi avesse davvero il catalogo.
    expect(screen.getByRole('link', { name: /Taglio e Barba/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Barba/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Shampoo e Taglio/ })).toBeInTheDocument();
  });

  it('bug reale corretto: catalogo vuoto mostra un messaggio onesto, non una sezione assente', async () => {
    render(await AccountPage());

    expect(screen.getByText('Prenota di nuovo')).toBeInTheDocument();
    expect(screen.getByText('Nessun servizio disponibile al momento.')).toBeInTheDocument();
  });

  it('"Ultimo appuntamento": mostra l-ultima prenotazione passata con una CTA che riusa lo stesso servizio', async () => {
    mockFindPastAppointments.mockResolvedValue([
      appointment({ id: 'past-1', serviceName: 'Taglio', startTime: '2026-01-15T10:30:00Z' }),
    ]);
    mockListServices.mockResolvedValue([
      { id: 'svc-taglio', name: 'Taglio', durationMinutes: 30, priceEuros: 20 },
    ]);

    render(await AccountPage());

    expect(screen.getByText('Ultimo appuntamento')).toBeInTheDocument();
    const section = screen.getByText('Ultimo appuntamento').closest('section');
    expect(section!.textContent).toContain('Taglio');
    const cta = screen.getByRole('link', { name: /Prenota di nuovo/ });
    expect(cta).toHaveAttribute('href', '/account/prenota?servizio=svc-taglio');
  });

  it('"Ultimo appuntamento": se il servizio non esiste piu nel catalogo, la CTA ricade sul flusso normale', async () => {
    mockFindPastAppointments.mockResolvedValue([
      appointment({ id: 'past-1', serviceName: 'Servizio rimosso', startTime: '2026-01-15T10:30:00Z' }),
    ]);
    mockListServices.mockResolvedValue([]);

    render(await AccountPage());

    const cta = screen.getByRole('link', { name: /Prenota di nuovo/ });
    expect(cta).toHaveAttribute('href', '/account/prenota');
  });

  it('senza storico passato, non mostra "Ultimo appuntamento"', async () => {
    render(await AccountPage());

    expect(screen.queryByText('Ultimo appuntamento')).not.toBeInTheDocument();
  });

  it('richiesta del professionista: la card "si e liberato un posto" non sta piu in Home (spostata nel profilo)', async () => {
    render(await AccountPage());

    expect(screen.queryByTestId('freed-slot-alert-card')).not.toBeInTheDocument();
  });

  it('bug reale prevenuto: senza email mostra l-avviso per aggiungerla, prima che il cliente dimentichi la password', async () => {
    mockGetClientEmail.mockResolvedValue(null);

    render(await AccountPage());

    expect(screen.getByTestId('missing-email-card')).toBeInTheDocument();
    expect(mockGetClientEmail).toHaveBeenCalledWith('393664571614');
  });

  it('il biglietto del prossimo appuntamento offre "Aggiungi al calendario" verso il file .ics di quell-appuntamento', async () => {
    mockFindActiveAppointments.mockResolvedValue([appointment({ id: 'appt-42' })]);

    render(await AccountPage());

    expect(screen.getByRole('link', { name: /aggiungi al calendario/i })).toHaveAttribute(
      'href',
      '/account/calendario/appt-42'
    );
    expect(screen.getByRole('timer')).toBeInTheDocument();
  });

  it('con l-email gia impostata non mostra l-avviso', async () => {
    render(await AccountPage());

    expect(screen.queryByTestId('missing-email-card')).not.toBeInTheDocument();
  });
});
