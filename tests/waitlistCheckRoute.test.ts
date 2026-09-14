const mockListConfirmedAppointments = jest.fn();
const mockCancelAppointmentRecord = jest.fn();
jest.mock('@/lib/appointments', () => ({
  listConfirmedAppointments: (...args: unknown[]) => mockListConfirmedAppointments(...args),
  cancelAppointmentRecord: (...args: unknown[]) => mockCancelAppointmentRecord(...args),
}));

const mockLogAppointmentEvent = jest.fn();
jest.mock('@/lib/appointmentEvents', () => ({
  logAppointmentEvent: (...args: unknown[]) => mockLogAppointmentEvent(...args),
}));

const mockGetBusiness = jest.fn();
const mockGetAuthenticatedCalendarForBusiness = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: () => mockGetBusiness(),
  getAuthenticatedCalendarForBusiness: (...args: unknown[]) => mockGetAuthenticatedCalendarForBusiness(...args),
}));

const mockCheckAvailability = jest.fn();
jest.mock('@/lib/calendar', () => ({
  checkAvailability: (...args: unknown[]) => mockCheckAvailability(...args),
}));

const mockBroadcastFreedSlot = jest.fn();
jest.mock('@/lib/webPush', () => ({
  broadcastFreedSlot: (...args: unknown[]) => mockBroadcastFreedSlot(...args),
}));

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/cron/waitlist-check/route';

const ORIGINAL_ENV = { ...process.env };

function makeRequest(authorization?: string): NextRequest {
  return new NextRequest('http://localhost/api/cron/waitlist-check', {
    headers: authorization ? { authorization } : undefined,
  });
}

const BUSINESS = { id: 'biz-1', name: 'M-Barber', timezone: 'Europe/Rome' };

function appointment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'appt-1',
    serviceName: 'Taglio',
    phoneNumber: '391234567890',
    clientName: 'Mario Rossi',
    startTime: new Date(Date.now() + 48 * 3_600_000).toISOString(),
    endTime: new Date(Date.now() + 48.5 * 3_600_000).toISOString(),
    ...overrides,
  };
}

describe('POST /api/cron/waitlist-check (controllo slot liberati)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.CRON_SECRET = 'segreto-di-test';
    mockGetAuthenticatedCalendarForBusiness.mockResolvedValue('fake-calendar-client');
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it('risponde 401 senza chiamare nulla se manca o e sbagliato il Bearer token', async () => {
    const res = await POST(makeRequest('Bearer sbagliato'));

    expect(res.status).toBe(401);
    expect(mockGetBusiness).not.toHaveBeenCalled();
  });

  it('risponde 500 senza esplodere se il salone non e configurato', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const res = await POST(makeRequest('Bearer segreto-di-test'));

    expect(res.status).toBe(500);
    expect(mockListConfirmedAppointments).not.toHaveBeenCalled();
  });

  it('non costruisce nemmeno il client Calendar se non ci sono appuntamenti confermati futuri', async () => {
    mockGetBusiness.mockResolvedValue(BUSINESS);
    mockListConfirmedAppointments.mockResolvedValue([]);

    const res = await POST(makeRequest('Bearer segreto-di-test'));

    expect(mockGetAuthenticatedCalendarForBusiness).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({ total: 0, freed: 0, failed: 0 });
  });

  it('ignora gli appuntamenti confermati gia passati', async () => {
    mockGetBusiness.mockResolvedValue(BUSINESS);
    mockListConfirmedAppointments.mockResolvedValue([
      appointment({ startTime: new Date(Date.now() - 3_600_000).toISOString() }),
    ]);

    const res = await POST(makeRequest('Bearer segreto-di-test'));

    expect(mockGetAuthenticatedCalendarForBusiness).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({ total: 0, freed: 0, failed: 0 });
  });

  it('se lo slot risulta ancora occupato su Calendar, non tocca nulla e non avvisa nessuno', async () => {
    mockGetBusiness.mockResolvedValue(BUSINESS);
    mockListConfirmedAppointments.mockResolvedValue([appointment()]);
    mockCheckAvailability.mockResolvedValue({ available: false, busy: [{ start: 'x', end: 'y' }] });

    const res = await POST(makeRequest('Bearer segreto-di-test'));

    expect(mockCancelAppointmentRecord).not.toHaveBeenCalled();
    expect(mockBroadcastFreedSlot).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({ total: 1, freed: 0, failed: 0 });
  });

  it('bug reale corretto (il punto cieco documentato): uno slot ancora "confermato" da noi ma libero su Calendar viene allineato e trasmesso in broadcast', async () => {
    mockGetBusiness.mockResolvedValue(BUSINESS);
    const appt = appointment();
    mockListConfirmedAppointments.mockResolvedValue([appt]);
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    mockCancelAppointmentRecord.mockResolvedValue(true);
    mockBroadcastFreedSlot.mockResolvedValue(undefined);

    const res = await POST(makeRequest('Bearer segreto-di-test'));

    expect(mockCheckAvailability).toHaveBeenCalledWith('fake-calendar-client', appt.startTime, appt.endTime);
    // Allineato alla realta': cancellato per davvero anche da noi, non
    // lasciato "confermato" a vita.
    expect(mockCancelAppointmentRecord).toHaveBeenCalledWith('appt-1');
    expect(mockLogAppointmentEvent).toHaveBeenCalledWith({
      businessId: 'biz-1',
      eventType: 'cancelled',
      actor: 'admin',
      phoneNumber: '391234567890',
      clientName: 'Mario Rossi',
      serviceName: 'Taglio',
      startTime: appt.startTime,
    });
    expect(mockBroadcastFreedSlot).toHaveBeenCalledWith(BUSINESS, {
      serviceName: 'Taglio',
      startTime: appt.startTime,
    });
    expect(await res.json()).toEqual({ total: 1, freed: 1, failed: 0 });
  });

  it('un fallimento su un appuntamento non blocca il controllo degli altri', async () => {
    mockGetBusiness.mockResolvedValue(BUSINESS);
    const first = appointment({ id: 'appt-1' });
    const second = appointment({ id: 'appt-2', phoneNumber: '392222222222' });
    mockListConfirmedAppointments.mockResolvedValue([first, second]);
    mockCheckAvailability
      .mockRejectedValueOnce(new Error('Calendar non raggiungibile'))
      .mockResolvedValueOnce({ available: true, busy: [] });
    mockCancelAppointmentRecord.mockResolvedValue(true);

    const res = await POST(makeRequest('Bearer segreto-di-test'));

    expect(mockCancelAppointmentRecord).toHaveBeenCalledTimes(1);
    expect(mockCancelAppointmentRecord).toHaveBeenCalledWith('appt-2');
    expect(await res.json()).toEqual({ total: 2, freed: 1, failed: 1 });
  });
});
