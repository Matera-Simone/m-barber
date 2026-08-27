const mockFindAppointmentsNeedingReminder = jest.fn();
const mockMarkReminderSent = jest.fn();
jest.mock('@/lib/appointments', () => ({
  findAppointmentsNeedingReminder: (...args: unknown[]) => mockFindAppointmentsNeedingReminder(...args),
  markReminderSent: (...args: unknown[]) => mockMarkReminderSent(...args),
}));

const mockGetBusiness = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: () => mockGetBusiness(),
}));

const mockNotifyClientPush = jest.fn();
jest.mock('@/lib/webPush', () => ({
  notifyClientPush: (...args: unknown[]) => mockNotifyClientPush(...args),
}));

import { NextRequest } from 'next/server';
import { GET } from '@/app/api/cron/appointment-reminders/route';

const ORIGINAL_ENV = { ...process.env };

function makeRequest(authorization?: string): NextRequest {
  return new NextRequest('http://localhost/api/cron/appointment-reminders', {
    headers: authorization ? { authorization } : undefined,
  });
}

describe('GET /api/cron/appointment-reminders', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.CRON_SECRET = 'segreto-di-test';
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it('risponde 401 senza chiamare nulla se manca o e sbagliato il Bearer token', async () => {
    const res = await GET(makeRequest('Bearer sbagliato'));

    expect(res.status).toBe(401);
    expect(mockGetBusiness).not.toHaveBeenCalled();
  });

  it('manda un promemoria per ogni appuntamento di domani e segna reminder_sent_at solo dopo l-invio', async () => {
    mockGetBusiness.mockResolvedValue({ id: 'biz-1', name: 'M-Barber', timezone: 'Europe/Rome' });
    mockFindAppointmentsNeedingReminder.mockResolvedValue([
      { id: 'appt-1', phoneNumber: '391234567890', serviceName: 'Taglio', startTime: '2026-08-29T09:00:00+02:00' },
    ]);
    mockNotifyClientPush.mockResolvedValue(undefined);
    mockMarkReminderSent.mockResolvedValue(true);

    const res = await GET(makeRequest('Bearer segreto-di-test'));

    expect(mockNotifyClientPush).toHaveBeenCalledWith(
      '391234567890',
      expect.objectContaining({ title: expect.any(String), body: expect.stringContaining('Taglio') })
    );
    expect(mockMarkReminderSent).toHaveBeenCalledWith('appt-1');
    expect(await res.json()).toEqual({ dayKey: expect.any(String), total: 1, sent: 1, failed: 0 });
  });

  it('un fallimento su un cliente non blocca gli altri, e non segna il promemoria come mandato', async () => {
    mockGetBusiness.mockResolvedValue({ id: 'biz-1', name: 'M-Barber', timezone: 'Europe/Rome' });
    mockFindAppointmentsNeedingReminder.mockResolvedValue([
      { id: 'appt-1', phoneNumber: '391111111111', serviceName: 'Taglio', startTime: '2026-08-29T09:00:00+02:00' },
      { id: 'appt-2', phoneNumber: '392222222222', serviceName: 'Barba', startTime: '2026-08-29T11:00:00+02:00' },
    ]);
    mockNotifyClientPush.mockRejectedValueOnce(new Error('push fallita')).mockResolvedValueOnce(undefined);
    mockMarkReminderSent.mockResolvedValue(true);

    const res = await GET(makeRequest('Bearer segreto-di-test'));

    expect(mockMarkReminderSent).toHaveBeenCalledTimes(1);
    expect(mockMarkReminderSent).toHaveBeenCalledWith('appt-2');
    expect(await res.json()).toEqual({ dayKey: expect.any(String), total: 2, sent: 1, failed: 1 });
  });

  it('risponde 500 senza esplodere se il salone non e configurato', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const res = await GET(makeRequest('Bearer segreto-di-test'));

    expect(res.status).toBe(500);
    expect(mockFindAppointmentsNeedingReminder).not.toHaveBeenCalled();
  });
});
