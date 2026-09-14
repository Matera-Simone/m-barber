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

const mockGetBusiness = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: (...args: unknown[]) => mockGetBusiness(...args),
}));

const mockListServices = jest.fn();
jest.mock('@/lib/services', () => ({
  listServices: (...args: unknown[]) => mockListServices(...args),
}));

const mockRedirect = jest.fn();
mockRedirect.mockImplementation((path: string) => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
jest.mock('next/navigation', () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

// BookingFlow ha i suoi test dedicati (tests/BookingFlow.test.tsx): qui
// basta un doppio client per verificare che la pagina gli passi i dati
// giusti, senza renderizzare davvero le tre schermate.
jest.mock('@/app/account/prenota/BookingFlow', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => (
    <div data-testid="booking-flow">{JSON.stringify(props)}</div>
  ),
}));

// AccountShell (hamburger/drawer/chat) ha i suoi test dedicati
// (tests/AccountShell.test.tsx): qui basta un doppio passthrough, cosi'
// questi test restano concentrati su cosa PrenotaPage passa a BookingFlow,
// non sugli interni della sidebar (che userebbe usePathname, non
// disponibile in questo ambiente di test senza un router reale).
jest.mock('@/app/components/AccountShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import PrenotaPage from '@/app/account/prenota/page';
import { toDayKey, zonedTimeToUtcMillis } from '@/lib/dateFormat';

// Un giorno ben avanti nel futuro (mai uno fisso: questi test vanno letti
// anche a distanza di mesi/anni) a un orario di parete fisso, cosi'
// dayKey e orario sono per costruzione coerenti tra loro nello stesso
// fuso — esattamente quello che PrenotaPage verifica prima di fidarsi del
// deep link.
function futureDayKeyAndTime(timezone: string) {
  const future = new Date(Date.now() + 30 * 24 * 3_600_000);
  const dayKey = toDayKey(future, timezone);
  const timeIso = new Date(zonedTimeToUtcMillis(dayKey, '10:00:00', timezone)).toISOString();
  return { dayKey, timeIso };
}

describe('PrenotaPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('senza una sessione valida reindirizza al login cliente', async () => {
    mockCookieGet.mockReturnValue(undefined);
    mockVerifyClientSessionToken.mockResolvedValue(null);

    await expect(PrenotaPage({ searchParams: {} })).rejects.toThrow('NEXT_REDIRECT:/account/login');

    expect(mockGetBusiness).not.toHaveBeenCalled();
  });

  it('mostra un messaggio onesto se il salone non e raggiungibile', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetBusiness.mockResolvedValue(null);

    render(await PrenotaPage({ searchParams: {} }));

    expect(screen.getByText(/non riesco a caricare la configurazione/i)).toBeInTheDocument();
    expect(mockListServices).not.toHaveBeenCalled();
  });

  it('passa servizi, fuso orario, giorni di chiusura e giorno iniziale a BookingFlow', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetBusiness.mockResolvedValue({
      id: 'biz-1',
      timezone: 'Europe/Rome',
      weeklyHours: {
        1: [], 2: [{ start: '09:00', end: '19:00' }], 3: [{ start: '09:00', end: '19:00' }],
        4: [{ start: '09:00', end: '19:00' }], 5: [{ start: '09:00', end: '19:00' }],
        6: [{ start: '09:00', end: '19:00' }], 7: [],
      },
    });
    mockListServices.mockResolvedValue([
      { id: 'svc-1', name: 'Taglio', durationMinutes: 30, priceEuros: 13, extraField: 'ignorato' },
    ]);

    render(await PrenotaPage({ searchParams: {} }));

    const payload = JSON.parse(screen.getByTestId('booking-flow').textContent ?? '{}');
    expect(payload).toEqual({
      services: [{ id: 'svc-1', name: 'Taglio', durationMinutes: 30, priceEuros: 13 }],
      timezone: 'Europe/Rome',
      closedWeekdays: [1, 7],
      initialDayKey: expect.any(String),
      initialServiceId: null,
      initialTargetDayKey: null,
      initialTargetTime: null,
    });
  });

  it('preseleziona il servizio se ?servizio corrisponde a un id reale ("Prenota di nuovo" dalla home)', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetBusiness.mockResolvedValue({ id: 'biz-1', timezone: 'Europe/Rome', weeklyHours: {} });
    mockListServices.mockResolvedValue([
      { id: 'svc-1', name: 'Taglio', durationMinutes: 30, priceEuros: 13 },
    ]);

    render(await PrenotaPage({ searchParams: { servizio: 'svc-1' } }));

    const payload = JSON.parse(screen.getByTestId('booking-flow').textContent ?? '{}');
    expect(payload.initialServiceId).toBe('svc-1');
  });

  it('ignora un ?servizio che non corrisponde a nessun servizio reale, senza rompere il flusso normale', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetBusiness.mockResolvedValue({ id: 'biz-1', timezone: 'Europe/Rome', weeklyHours: {} });
    mockListServices.mockResolvedValue([
      { id: 'svc-1', name: 'Taglio', durationMinutes: 30, priceEuros: 13 },
    ]);

    render(await PrenotaPage({ searchParams: { servizio: 'servizio-rimosso' } }));

    const payload = JSON.parse(screen.getByTestId('booking-flow').textContent ?? '{}');
    expect(payload.initialServiceId).toBeNull();
  });

  describe('?giorno/?orario (dal link della notifica "si e liberato un posto")', () => {
    beforeEach(() => {
      mockCookieGet.mockReturnValue({ value: 'token-valido' });
      mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
      mockGetBusiness.mockResolvedValue({ id: 'biz-1', timezone: 'Europe/Rome', weeklyHours: {} });
      mockListServices.mockResolvedValue([
        { id: 'svc-1', name: 'Taglio', durationMinutes: 30, priceEuros: 13 },
      ]);
    });

    it('passa giorno e orario a BookingFlow quando sono validi, coerenti tra loro e il servizio e reale', async () => {
      const { dayKey, timeIso } = futureDayKeyAndTime('Europe/Rome');

      render(
        await PrenotaPage({ searchParams: { servizio: 'svc-1', giorno: dayKey, orario: timeIso } })
      );

      const payload = JSON.parse(screen.getByTestId('booking-flow').textContent ?? '{}');
      expect(payload.initialTargetDayKey).toBe(dayKey);
      expect(payload.initialTargetTime).toBe(timeIso);
    });

    it('ignora giorno/orario se il servizio non e reale', async () => {
      const { dayKey, timeIso } = futureDayKeyAndTime('Europe/Rome');

      render(
        await PrenotaPage({
          searchParams: { servizio: 'servizio-rimosso', giorno: dayKey, orario: timeIso },
        })
      );

      const payload = JSON.parse(screen.getByTestId('booking-flow').textContent ?? '{}');
      expect(payload.initialTargetDayKey).toBeNull();
      expect(payload.initialTargetTime).toBeNull();
    });

    it('ignora un giorno con formato non valido', async () => {
      const { timeIso } = futureDayKeyAndTime('Europe/Rome');

      render(
        await PrenotaPage({
          searchParams: { servizio: 'svc-1', giorno: '13-08-2026', orario: timeIso },
        })
      );

      const payload = JSON.parse(screen.getByTestId('booking-flow').textContent ?? '{}');
      expect(payload.initialTargetDayKey).toBeNull();
      expect(payload.initialTargetTime).toBeNull();
    });

    it('ignora un orario non valido', async () => {
      const { dayKey } = futureDayKeyAndTime('Europe/Rome');

      render(
        await PrenotaPage({
          searchParams: { servizio: 'svc-1', giorno: dayKey, orario: 'non-una-data' },
        })
      );

      const payload = JSON.parse(screen.getByTestId('booking-flow').textContent ?? '{}');
      expect(payload.initialTargetDayKey).toBeNull();
      expect(payload.initialTargetTime).toBeNull();
    });

    it('bug da prevenire: ignora la coppia se giorno e orario non sono coerenti tra loro nel fuso del salone', async () => {
      const { dayKey, timeIso } = futureDayKeyAndTime('Europe/Rome');
      // Un giorno diverso da quello a cui l-orario appartiene davvero.
      const wrongDayKey = dayKey.slice(0, -2) + '01';

      render(
        await PrenotaPage({ searchParams: { servizio: 'svc-1', giorno: wrongDayKey, orario: timeIso } })
      );

      const payload = JSON.parse(screen.getByTestId('booking-flow').textContent ?? '{}');
      expect(payload.initialTargetDayKey).toBeNull();
      expect(payload.initialTargetTime).toBeNull();
    });

    it('ignora un giorno nel passato', async () => {
      render(
        await PrenotaPage({
          searchParams: { servizio: 'svc-1', giorno: '2020-01-01', orario: '2020-01-01T09:00:00.000Z' },
        })
      );

      const payload = JSON.parse(screen.getByTestId('booking-flow').textContent ?? '{}');
      expect(payload.initialTargetDayKey).toBeNull();
      expect(payload.initialTargetTime).toBeNull();
    });
  });
});
