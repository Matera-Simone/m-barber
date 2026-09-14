const mockFindActiveWaitlistEntriesForBusiness = jest.fn();
const mockMarkWaitlistEntryNotified = jest.fn();
jest.mock('@/lib/waitlist', () => ({
  findActiveWaitlistEntriesForBusiness: (...args: unknown[]) => mockFindActiveWaitlistEntriesForBusiness(...args),
  markWaitlistEntryNotified: (...args: unknown[]) => mockMarkWaitlistEntryNotified(...args),
}));

const mockGetBusiness = jest.fn();
const mockGetAuthenticatedCalendarForBusiness = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: () => mockGetBusiness(),
  getAuthenticatedCalendarForBusiness: (...args: unknown[]) => mockGetAuthenticatedCalendarForBusiness(...args),
}));

const mockCheckAvailability = jest.fn();
jest.mock('@/lib/calendar', () => {
  const { addMinutesIso } = jest.requireActual('@/lib/calendar');
  return {
    checkAvailability: (...args: unknown[]) => mockCheckAvailability(...args),
    addMinutesIso,
  };
});

const mockNotifyClientPush = jest.fn();
jest.mock('@/lib/webPush', () => ({
  notifyClientPush: (...args: unknown[]) => mockNotifyClientPush(...args),
}));

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/cron/waitlist-check/route';

const ORIGINAL_ENV = { ...process.env };

function makeRequest(authorization?: string): NextRequest {
  return new NextRequest('http://localhost/api/cron/waitlist-check', {
    headers: authorization ? { authorization } : undefined,
  });
}

const ENTRY = {
  id: 'wl-1',
  phoneNumber: '391234567890',
  clientName: 'Mario Rossi',
  serviceId: 'svc-1',
  serviceName: 'Taglio',
  durationMinutes: 30,
  startTime: '2026-08-28T10:00:00+02:00',
  status: 'active' as const,
  createdAt: '2026-08-20T08:00:00.000Z',
};

describe('POST /api/cron/waitlist-check', () => {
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
    expect(mockFindActiveWaitlistEntriesForBusiness).not.toHaveBeenCalled();
  });

  it('non costruisce nemmeno il client Calendar se non ci sono richieste attive', async () => {
    mockGetBusiness.mockResolvedValue({ id: 'biz-1', name: 'M-Barber', timezone: 'Europe/Rome' });
    mockFindActiveWaitlistEntriesForBusiness.mockResolvedValue([]);

    const res = await POST(makeRequest('Bearer segreto-di-test'));

    expect(mockGetAuthenticatedCalendarForBusiness).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({ total: 0, notified: 0, failed: 0 });
  });

  it('avvisa il cliente e segna la richiesta come notificata solo se lo slot risulta davvero libero', async () => {
    mockGetBusiness.mockResolvedValue({ id: 'biz-1', name: 'M-Barber', timezone: 'Europe/Rome' });
    mockFindActiveWaitlistEntriesForBusiness.mockResolvedValue([ENTRY]);
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    mockNotifyClientPush.mockResolvedValue(undefined);
    mockMarkWaitlistEntryNotified.mockResolvedValue(true);

    const res = await POST(makeRequest('Bearer segreto-di-test'));

    expect(mockCheckAvailability).toHaveBeenCalledWith(
      'fake-calendar-client',
      ENTRY.startTime,
      expect.any(String)
    );
    expect(mockNotifyClientPush).toHaveBeenCalledWith(
      '391234567890',
      expect.objectContaining({
        title: expect.any(String),
        body: expect.stringContaining('Taglio'),
        // Giorno e orario nel link: BookingFlow apre gia' su questo slot
        // preciso e lo seleziona da solo se ancora libero (vedi il
        // commento nel route handler).
        url: `/account/prenota?servizio=svc-1&giorno=2026-08-28&orario=${encodeURIComponent(ENTRY.startTime)}`,
      })
    );
    expect(mockMarkWaitlistEntryNotified).toHaveBeenCalledWith('wl-1');
    expect(await res.json()).toEqual({ total: 1, notified: 1, failed: 0 });
  });

  it('non avvisa nessuno e non segna nulla se lo slot risulta ancora occupato', async () => {
    mockGetBusiness.mockResolvedValue({ id: 'biz-1', name: 'M-Barber', timezone: 'Europe/Rome' });
    mockFindActiveWaitlistEntriesForBusiness.mockResolvedValue([ENTRY]);
    mockCheckAvailability.mockResolvedValue({ available: false, busy: [{ start: 'x', end: 'y' }] });

    const res = await POST(makeRequest('Bearer segreto-di-test'));

    expect(mockNotifyClientPush).not.toHaveBeenCalled();
    expect(mockMarkWaitlistEntryNotified).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({ total: 1, notified: 0, failed: 0 });
  });

  it('un fallimento su una richiesta non blocca le altre', async () => {
    mockGetBusiness.mockResolvedValue({ id: 'biz-1', name: 'M-Barber', timezone: 'Europe/Rome' });
    const secondEntry = { ...ENTRY, id: 'wl-2', phoneNumber: '392222222222' };
    mockFindActiveWaitlistEntriesForBusiness.mockResolvedValue([ENTRY, secondEntry]);
    mockCheckAvailability
      .mockResolvedValueOnce({ available: true, busy: [] })
      .mockResolvedValueOnce({ available: true, busy: [] });
    mockNotifyClientPush.mockRejectedValueOnce(new Error('push fallita')).mockResolvedValueOnce(undefined);
    mockMarkWaitlistEntryNotified.mockResolvedValue(true);

    const res = await POST(makeRequest('Bearer segreto-di-test'));

    expect(mockMarkWaitlistEntryNotified).toHaveBeenCalledTimes(1);
    expect(mockMarkWaitlistEntryNotified).toHaveBeenCalledWith('wl-2');
    expect(await res.json()).toEqual({ total: 2, notified: 1, failed: 1 });
  });
});
