const mockRegisterClient = jest.fn();
const mockVerifyClientPassword = jest.fn();
const mockGetClientName = jest.fn();
jest.mock('@/lib/clients', () => ({
  registerClient: (...args: unknown[]) => mockRegisterClient(...args),
  verifyClientPassword: (...args: unknown[]) => mockVerifyClientPassword(...args),
  getClientName: (...args: unknown[]) => mockGetClientName(...args),
}));

const mockCreateClientSessionToken = jest.fn();
const mockVerifyClientSessionToken = jest.fn();
jest.mock('@/lib/clientSession', () => ({
  CLIENT_SESSION_COOKIE: 'client_session',
  createClientSessionToken: (...args: unknown[]) => mockCreateClientSessionToken(...args),
  verifyClientSessionToken: (...args: unknown[]) => mockVerifyClientSessionToken(...args),
}));

const mockCookieGet = jest.fn();
const mockCookieSet = jest.fn();
const mockCookieDelete = jest.fn();
jest.mock('next/headers', () => ({
  cookies: () => ({ get: mockCookieGet, set: mockCookieSet, delete: mockCookieDelete }),
}));

// Stesso motivo di tests/loginActions.test.ts: redirect() lancia un errore
// speciale in Next.js per interrompere il rendering.
const mockRedirect = jest.fn();
mockRedirect.mockImplementation((path: string) => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
jest.mock('next/navigation', () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

const mockFindActiveAppointments = jest.fn();
const mockCancelAppointmentRecord = jest.fn();
jest.mock('@/lib/appointments', () => ({
  findActiveAppointments: (...args: unknown[]) => mockFindActiveAppointments(...args),
  cancelAppointmentRecord: (...args: unknown[]) => mockCancelAppointmentRecord(...args),
}));

const mockLogAppointmentEvent = jest.fn();
jest.mock('@/lib/appointmentEvents', () => ({
  logAppointmentEvent: (...args: unknown[]) => mockLogAppointmentEvent(...args),
}));

const mockGetBusiness = jest.fn();
const mockUpdateGoogleTokenCache = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: (...args: unknown[]) => mockGetBusiness(...args),
  updateGoogleTokenCache: (...args: unknown[]) => mockUpdateGoogleTokenCache(...args),
}));

const mockBuildCalendarClient = jest.fn((..._args: unknown[]) => 'fake-calendar-client');
const mockCancelAppointment = jest.fn();
jest.mock('@/lib/calendar', () => {
  const { hasEnoughNotice } = jest.requireActual('@/lib/calendar');
  return {
    buildCalendarClient: (...args: unknown[]) => mockBuildCalendarClient(...args),
    cancelAppointment: (...args: unknown[]) => mockCancelAppointment(...args),
    hasEnoughNotice,
  };
});

const mockGetAuthenticatedGoogleClient = jest.fn();
jest.mock('@/lib/googleAuth', () => ({
  getAuthenticatedGoogleClient: (...args: unknown[]) => mockGetAuthenticatedGoogleClient(...args),
}));

const mockNotifyOwnerPush = jest.fn();
jest.mock('@/lib/webPush', () => ({
  notifyOwnerPush: (...args: unknown[]) => mockNotifyOwnerPush(...args),
}));

import {
  cancelClientAppointmentAction,
  loginClientAction,
  logoutClientAction,
  registerClientAction,
} from '@/app/account/actions';

describe('registerClientAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateClientSessionToken.mockResolvedValue('token-di-sessione');
  });

  it('rifiuta input non validi senza chiamare registerClient', async () => {
    const result = await registerClientAction({ phone: '123', password: 'corta' });

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockRegisterClient).not.toHaveBeenCalled();
  });

  it('su successo imposta il cookie di sessione e restituisce success:true', async () => {
    mockRegisterClient.mockResolvedValue({ success: true });

    const result = await registerClientAction({
      phone: '366 4571614',
      password: 'segreta123',
      name: 'Simone Matera',
    });

    expect(result).toEqual({ success: true });
    expect(mockRegisterClient).toHaveBeenCalledWith('393664571614', 'segreta123', 'Simone Matera');
    expect(mockCreateClientSessionToken).toHaveBeenCalledWith('393664571614');
    expect(mockCookieSet).toHaveBeenCalledWith(
      'client_session',
      'token-di-sessione',
      expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/' })
    );
  });

  it('propaga il messaggio di errore se registerClient fallisce, senza impostare nessun cookie', async () => {
    mockRegisterClient.mockResolvedValue({
      success: false,
      reason: 'Numero già registrato, prova ad accedere.',
    });

    const result = await registerClientAction({
      phone: '3664571614',
      password: 'segreta123',
      name: 'Simone Matera',
    });

    expect(result).toEqual({ success: false, error: 'Numero già registrato, prova ad accedere.' });
    expect(mockCookieSet).not.toHaveBeenCalled();
  });
});

describe('loginClientAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateClientSessionToken.mockResolvedValue('token-di-sessione');
  });

  it('rifiuta input non validi senza chiamare verifyClientPassword', async () => {
    const result = await loginClientAction({ phone: '123', password: 'corta' });

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockVerifyClientPassword).not.toHaveBeenCalled();
  });

  it('su password corretta imposta il cookie di sessione', async () => {
    mockVerifyClientPassword.mockResolvedValue(true);

    const result = await loginClientAction({ phone: '366 4571614', password: 'segreta123' });

    expect(result).toEqual({ success: true });
    expect(mockCookieSet).toHaveBeenCalledWith('client_session', 'token-di-sessione', expect.anything());
  });

  it('su password sbagliata risponde con un messaggio generico, nessun cookie', async () => {
    mockVerifyClientPassword.mockResolvedValue(false);

    const result = await loginClientAction({ phone: '3664571614', password: 'sbagliata123' });

    expect(result).toEqual({ success: false, error: 'Numero o password non corretti.' });
    expect(mockCookieSet).not.toHaveBeenCalled();
  });
});

describe('logoutClientAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('elimina il cookie di sessione e redirige al login cliente', async () => {
    await expect(logoutClientAction()).rejects.toThrow('NEXT_REDIRECT:/account/login');

    expect(mockCookieDelete).toHaveBeenCalledWith('client_session');
  });
});

const BUSINESS = {
  id: 'biz-1',
  timezone: 'Europe/Rome',
  minNoticeHours: 5,
  googleAccessToken: 'cached-token',
  googleAccessTokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
};

function activeAppointment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'appt-1',
    serviceName: 'Taglio',
    durationMinutes: 30,
    calendarEventId: 'evt-1',
    startTime: new Date(Date.now() + 48 * 3_600_000).toISOString(),
    ...overrides,
  };
}

describe('cancelClientAppointmentAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetBusiness.mockResolvedValue(BUSINESS);
    mockFindActiveAppointments.mockResolvedValue([activeAppointment()]);
    mockGetAuthenticatedGoogleClient.mockResolvedValue({ client: 'fake-oauth-client' });
    mockCancelAppointment.mockResolvedValue({ success: true });
    mockCancelAppointmentRecord.mockResolvedValue(true);
    mockGetClientName.mockResolvedValue('Simone Matera');
  });

  it('rifiuta senza una sessione cliente valida, senza toccare Calendar', async () => {
    mockVerifyClientSessionToken.mockResolvedValue(null);

    const result = await cancelClientAppointmentAction('appt-1');

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockGetBusiness).not.toHaveBeenCalled();
  });

  it('risponde onestamente se il salone non e raggiungibile', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const result = await cancelClientAppointmentAction('appt-1');

    expect(result).toEqual({ success: false, error: expect.any(String) });
  });

  it('bug da prevenire: un id che non appartiene a questo numero (o inesistente) risulta onestamente non trovato, nessuna cancellazione', async () => {
    const result = await cancelClientAppointmentAction('appt-di-un-altro-cliente');

    expect(result).toEqual({ success: false, error: 'Prenotazione non trovata.' });
    expect(mockCancelAppointment).not.toHaveBeenCalled();
  });

  it('rifiuta con meno del preavviso minimo, senza cancellare nulla', async () => {
    mockFindActiveAppointments.mockResolvedValue([
      activeAppointment({ startTime: new Date(Date.now() + 2 * 3_600_000).toISOString() }),
    ]);

    const result = await cancelClientAppointmentAction('appt-1');

    expect(result.success).toBe(false);
    expect(result.success === false && result.error).toMatch(/anticipo/i);
    expect(mockCancelAppointment).not.toHaveBeenCalled();
  });

  it('cancella davvero su Calendar e Supabase, poi avvisa il professionista via push', async () => {
    const appointment = activeAppointment();
    mockFindActiveAppointments.mockResolvedValue([appointment]);

    const result = await cancelClientAppointmentAction('appt-1');

    expect(result).toEqual({ success: true });
    expect(mockCancelAppointment).toHaveBeenCalledWith('fake-calendar-client', 'evt-1');
    expect(mockCancelAppointmentRecord).toHaveBeenCalledWith('appt-1');
    expect(mockNotifyOwnerPush).toHaveBeenCalledWith(
      'biz-1',
      expect.objectContaining({
        title: 'Prenotazione cancellata',
        body: expect.stringContaining('Simone Matera'),
      })
    );
    // Per il resoconto admin: actor 'client_account'.
    expect(mockLogAppointmentEvent).toHaveBeenCalledWith({
      businessId: 'biz-1',
      eventType: 'cancelled',
      actor: 'client_account',
      phoneNumber: '393664571614',
      clientName: 'Simone Matera',
      serviceName: 'Taglio',
      startTime: appointment.startTime,
    });
  });

  it('non cancella la riga su Supabase se la scrittura sul calendario fallisce, e non avvisa nessuno', async () => {
    mockCancelAppointment.mockResolvedValue({ success: false, reason: 'errore tecnico' });

    const result = await cancelClientAppointmentAction('appt-1');

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockCancelAppointmentRecord).not.toHaveBeenCalled();
    expect(mockNotifyOwnerPush).not.toHaveBeenCalled();
  });

  it('se il calendario riesce ma il salvataggio Supabase fallisce, avvisa il professionista con un messaggio ATTENZIONE distinto, pur restituendo successo al cliente', async () => {
    mockCancelAppointmentRecord.mockResolvedValue(false);
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const result = await cancelClientAppointmentAction('appt-1');

    expect(result).toEqual({ success: true });
    expect(mockNotifyOwnerPush).toHaveBeenCalledWith(
      'biz-1',
      expect.objectContaining({ title: expect.stringContaining('ATTENZIONE') })
    );
    errorSpy.mockRestore();
  });
});
