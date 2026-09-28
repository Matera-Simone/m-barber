const mockCookieGet = jest.fn();
jest.mock('next/headers', () => ({
  cookies: () => ({ get: mockCookieGet }),
}));

const mockVerifyClientSessionToken = jest.fn();
jest.mock('@/lib/clientSession', () => ({
  CLIENT_SESSION_COOKIE: 'client_session',
  verifyClientSessionToken: (...args: unknown[]) => mockVerifyClientSessionToken(...args),
}));

const mockFindActiveAppointments = jest.fn();
jest.mock('@/lib/appointments', () => ({
  findActiveAppointments: (...args: unknown[]) => mockFindActiveAppointments(...args),
}));

const mockGetBusiness = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: (...args: unknown[]) => mockGetBusiness(...args),
}));

import { GET } from '@/app/account/calendario/[id]/route';

const APPOINTMENT = {
  id: 'appt-1',
  serviceName: 'Taglio',
  durationMinutes: 30,
  calendarEventId: 'evt-1',
  startTime: '2026-10-02T13:30:00.000Z',
};

function call(id: string) {
  return GET(new Request(`http://localhost/account/calendario/${id}`), { params: { id } });
}

describe('GET /account/calendario/[id]', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockFindActiveAppointments.mockResolvedValue([APPOINTMENT]);
    mockGetBusiness.mockResolvedValue({ id: 'biz-1', name: 'M-Barber', timezone: 'Europe/Rome' });
  });

  it('senza sessione valida risponde 401, senza leggere appuntamenti', async () => {
    mockCookieGet.mockReturnValue(undefined);
    mockVerifyClientSessionToken.mockResolvedValue(null);

    const response = await call('appt-1');

    expect(response.status).toBe(401);
    expect(mockFindActiveAppointments).not.toHaveBeenCalled();
  });

  it('bug da prevenire: l-id di un appuntamento non di questo cliente risponde 404, mai i dati di un altro', async () => {
    const response = await call('appt-di-un-altro');

    expect(response.status).toBe(404);
    expect(mockFindActiveAppointments).toHaveBeenCalledWith('393664571614');
  });

  it('restituisce il file .ics dell-appuntamento del cliente, mai in cache', async () => {
    const response = await call('appt-1');
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/calendar');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(body).toContain('SUMMARY:Taglio · M-Barber');
    expect(body).toContain('DTSTART:20261002T133000Z');
    expect(body).toContain('LOCATION:M-Barber');
  });

  it('senza salone raggiungibile non inventa un nome: titolo solo col servizio, nessuna location', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const body = await (await call('appt-1')).text();

    expect(body).toContain('SUMMARY:Taglio\r\n');
    expect(body).not.toContain('LOCATION:');
  });
});
