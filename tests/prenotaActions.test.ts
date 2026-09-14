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
const mockGetAuthenticatedCalendarForBusiness = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: (...args: unknown[]) => mockGetBusiness(...args),
  getAuthenticatedCalendarForBusiness: (...args: unknown[]) => mockGetAuthenticatedCalendarForBusiness(...args),
}));

const mockListServices = jest.fn();
jest.mock('@/lib/services', () => ({
  listServices: (...args: unknown[]) => mockListServices(...args),
}));

const mockCheckAvailability = jest.fn();
const mockCheckDayAvailability = jest.fn();
const mockCheckMonthAvailability = jest.fn();
const mockBookAppointment = jest.fn();
jest.mock('@/lib/calendar', () => {
  const { hasEnoughNotice, addMinutesIso } = jest.requireActual('@/lib/calendar');
  return {
    checkAvailability: (...args: unknown[]) => mockCheckAvailability(...args),
    checkDayAvailability: (...args: unknown[]) => mockCheckDayAvailability(...args),
    checkMonthAvailability: (...args: unknown[]) => mockCheckMonthAvailability(...args),
    bookAppointment: (...args: unknown[]) => mockBookAppointment(...args),
    hasEnoughNotice,
    addMinutesIso,
  };
});

const mockGetClientName = jest.fn();
jest.mock('@/lib/clients', () => ({
  getClientName: (...args: unknown[]) => mockGetClientName(...args),
}));

const mockInsertAppointment = jest.fn();
const mockHasActiveAppointmentOnDay = jest.fn();
jest.mock('@/lib/appointments', () => ({
  insertAppointment: (...args: unknown[]) => mockInsertAppointment(...args),
  hasActiveAppointmentOnDay: (...args: unknown[]) => mockHasActiveAppointmentOnDay(...args),
}));

const mockLogAppointmentEvent = jest.fn();
jest.mock('@/lib/appointmentEvents', () => ({
  logAppointmentEvent: (...args: unknown[]) => mockLogAppointmentEvent(...args),
}));

const mockNotifyOwnerPush = jest.fn();
jest.mock('@/lib/webPush', () => ({
  notifyOwnerPush: (...args: unknown[]) => mockNotifyOwnerPush(...args),
}));

import {
  confirmBookingAction,
  getDayAvailabilityAction,
  getMonthAvailabilityAction,
} from '@/app/account/prenota/actions';

const BUSINESS = {
  id: 'biz-1',
  name: 'Barbiere di prova',
  weeklyHours: {
    1: [], 2: [{ start: '09:00', end: '19:00' }], 3: [{ start: '09:00', end: '19:00' }],
    4: [{ start: '09:00', end: '19:00' }], 5: [{ start: '09:00', end: '19:00' }],
    6: [{ start: '09:00', end: '19:00' }], 7: [],
  },
  timezone: 'Europe/Rome',
  slotGranularityMinutes: 30,
  ownerPhoneNumber: '+390000000000',
  minNoticeHours: 5,
  googleAccessToken: 'cached-token',
  googleAccessTokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
};

const SERVICE = { id: 'svc-1', name: 'Taglio', durationMinutes: 30 };

const FAR_FUTURE_START = new Date(Date.now() + 48 * 3_600_000).toISOString();

beforeEach(() => {
  jest.clearAllMocks();
  mockCookieGet.mockReturnValue({ value: 'un-token' });
  mockVerifyClientSessionToken.mockResolvedValue({ phone: '393331234567' });
  mockGetBusiness.mockResolvedValue(BUSINESS);
  mockListServices.mockResolvedValue([SERVICE]);
  mockGetAuthenticatedCalendarForBusiness.mockResolvedValue('fake-calendar-client');
  mockHasActiveAppointmentOnDay.mockResolvedValue(false);
});

describe('getDayAvailabilityAction', () => {
  it('rifiuta senza una sessione cliente valida, senza toccare il calendario', async () => {
    mockVerifyClientSessionToken.mockResolvedValue(null);

    const result = await getDayAvailabilityAction('svc-1', '2026-08-13');

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockGetBusiness).not.toHaveBeenCalled();
  });

  it('risponde onestamente se il salone non e raggiungibile', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const result = await getDayAvailabilityAction('svc-1', '2026-08-13');

    expect(result).toEqual({ success: false, error: expect.any(String) });
  });

  it('rifiuta un servizio non trovato senza chiamare il calendario', async () => {
    const result = await getDayAvailabilityAction('svc-inesistente', '2026-08-13');

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockGetAuthenticatedCalendarForBusiness).not.toHaveBeenCalled();
  });

  it('chiama checkDayAvailability con il client autenticato, la data e il servizio risolto', async () => {
    mockCheckDayAvailability.mockResolvedValue({ hasAvailability: true, freeSlots: ['2026-08-13T09:00:00.000Z'] });

    const result = await getDayAvailabilityAction('svc-1', '2026-08-13');

    expect(mockGetAuthenticatedCalendarForBusiness).toHaveBeenCalledWith(BUSINESS);
    expect(mockCheckDayAvailability).toHaveBeenCalledWith(
      'fake-calendar-client',
      '2026-08-13',
      SERVICE,
      BUSINESS,
      Number.POSITIVE_INFINITY
    );
    expect(result).toEqual({
      success: true,
      hasAvailability: true,
      freeSlots: ['2026-08-13T09:00:00.000Z'],
    });
  });
});

describe('getMonthAvailabilityAction', () => {
  it('rifiuta senza una sessione cliente valida, senza toccare il calendario', async () => {
    mockVerifyClientSessionToken.mockResolvedValue(null);

    const result = await getMonthAvailabilityAction('svc-1', '2026-08', '2026-08-13');

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockGetBusiness).not.toHaveBeenCalled();
  });

  it('risponde onestamente se il salone non e raggiungibile', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const result = await getMonthAvailabilityAction('svc-1', '2026-08', '2026-08-13');

    expect(result).toEqual({ success: false, error: expect.any(String) });
  });

  it('rifiuta un servizio non trovato senza chiamare il calendario', async () => {
    const result = await getMonthAvailabilityAction('svc-inesistente', '2026-08', '2026-08-13');

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockGetAuthenticatedCalendarForBusiness).not.toHaveBeenCalled();
  });

  it('chiama checkMonthAvailability con il client autenticato, il mese e il servizio risolto, e converte il Set in array', async () => {
    mockCheckMonthAvailability.mockResolvedValue(new Set(['2026-08-14', '2026-08-15']));

    const result = await getMonthAvailabilityAction('svc-1', '2026-08', '2026-08-13');

    expect(mockCheckMonthAvailability).toHaveBeenCalledWith(
      'fake-calendar-client',
      '2026-08',
      '2026-08-13',
      SERVICE,
      BUSINESS
    );
    expect(result).toEqual({
      success: true,
      availableDayKeys: ['2026-08-14', '2026-08-15'],
    });
  });

});

describe('confirmBookingAction', () => {
  it('rifiuta senza una sessione cliente valida, senza toccare il calendario', async () => {
    mockVerifyClientSessionToken.mockResolvedValue(null);

    const result = await confirmBookingAction('svc-1', FAR_FUTURE_START);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockGetBusiness).not.toHaveBeenCalled();
  });

  it('rifiuta un servizio non trovato senza chiamare il calendario', async () => {
    const result = await confirmBookingAction('svc-inesistente', FAR_FUTURE_START);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockGetAuthenticatedCalendarForBusiness).not.toHaveBeenCalled();
  });

  it('rifiuta uno slot con preavviso insufficiente senza scrivere nulla', async () => {
    const tooSoon = new Date(Date.now() + 2 * 3_600_000).toISOString();

    const result = await confirmBookingAction('svc-1', tooSoon);

    expect(result).toEqual({ success: false, error: expect.stringContaining('preavviso') });
    expect(mockGetAuthenticatedCalendarForBusiness).not.toHaveBeenCalled();
  });

  it('bug da prevenire: uno slot appena occupato viene rifiutato invece di scrivere comunque (stessa prevenzione doppie prenotazioni del motore)', async () => {
    mockCheckAvailability.mockResolvedValue({ available: false, busy: [] });

    const result = await confirmBookingAction('svc-1', FAR_FUTURE_START);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockBookAppointment).not.toHaveBeenCalled();
  });

  it('bug corretto: rifiuta una seconda prenotazione lo stesso giorno per lo stesso cliente, senza nemmeno interrogare il calendario', async () => {
    mockHasActiveAppointmentOnDay.mockResolvedValue(true);

    const result = await confirmBookingAction('svc-1', FAR_FUTURE_START);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockGetAuthenticatedCalendarForBusiness).not.toHaveBeenCalled();
    expect(mockCheckAvailability).not.toHaveBeenCalled();
    expect(mockBookAppointment).not.toHaveBeenCalled();
  });

  it('prenota davvero, salva la riga in appointments e avvisa il professionista con successo pieno', async () => {
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-1' });
    mockInsertAppointment.mockResolvedValue(true);
    mockGetClientName.mockResolvedValue('Mario Rossi');

    const result = await confirmBookingAction('svc-1', FAR_FUTURE_START);

    expect(mockBookAppointment).toHaveBeenCalledWith(
      'fake-calendar-client',
      FAR_FUTURE_START,
      expect.any(String),
      'Taglio - Mario Rossi',
      expect.stringContaining('393331234567')
    );
    expect(mockInsertAppointment).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 'biz-1',
        phoneNumber: '393331234567',
        serviceName: 'Taglio',
        calendarEventId: 'evt-1',
        clientName: 'Mario Rossi',
      })
    );
    expect(mockLogAppointmentEvent).toHaveBeenCalledWith({
      businessId: 'biz-1',
      eventType: 'created',
      actor: 'client_account',
      phoneNumber: '393331234567',
      clientName: 'Mario Rossi',
      serviceName: 'Taglio',
      startTime: FAR_FUTURE_START,
    });
    expect(mockNotifyOwnerPush).toHaveBeenCalledTimes(1);
    const [businessId, ownerMessage] = mockNotifyOwnerPush.mock.calls[0];
    expect(businessId).toBe('biz-1');
    expect(ownerMessage.title).not.toMatch(/attenzione/i);
    expect(result).toEqual({ success: true, service: 'Taglio', dateTime: expect.any(String) });
  });

  it('usa il numero di telefono nel titolo se il nome del cliente non e ancora noto', async () => {
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-2' });
    mockInsertAppointment.mockResolvedValue(true);
    mockGetClientName.mockResolvedValue(null);

    await confirmBookingAction('svc-1', FAR_FUTURE_START);

    expect(mockBookAppointment).toHaveBeenCalledWith(
      'fake-calendar-client',
      FAR_FUTURE_START,
      expect.any(String),
      'Taglio - +393331234567',
      expect.any(String)
    );
  });

  it('non scrive appointments se la scrittura sul calendario fallisce, e non avvisa il professionista', async () => {
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    mockBookAppointment.mockResolvedValue({ success: false, reason: 'errore tecnico' });

    const result = await confirmBookingAction('svc-1', FAR_FUTURE_START);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockInsertAppointment).not.toHaveBeenCalled();
    expect(mockNotifyOwnerPush).not.toHaveBeenCalled();
  });

  it('avvisa il professionista con un messaggio distinto (ATTENZIONE) se il calendario riesce ma il salvataggio fallisce, pur restituendo successo al cliente', async () => {
    mockCheckAvailability.mockResolvedValue({ available: true, busy: [] });
    mockBookAppointment.mockResolvedValue({ success: true, eventId: 'evt-orfano' });
    mockInsertAppointment.mockResolvedValue(false);
    mockGetClientName.mockResolvedValue('Mario Rossi');

    const result = await confirmBookingAction('svc-1', FAR_FUTURE_START);

    expect(result.success).toBe(true);
    expect(mockNotifyOwnerPush).toHaveBeenCalledTimes(1);
    const [, ownerMessage] = mockNotifyOwnerPush.mock.calls[0];
    expect(ownerMessage.title).toMatch(/attenzione/i);
    expect(ownerMessage.body).toMatch(/non salvato nel sistema/i);
  });
});
