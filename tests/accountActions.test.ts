const mockRegisterClient = jest.fn();
const mockVerifyClientPassword = jest.fn();
const mockGetClientName = jest.fn();
const mockDeleteClient = jest.fn();
const mockGeneratePasswordResetCode = jest.fn();
const mockCompletePasswordReset = jest.fn();
const mockUpdateClientEmail = jest.fn();
const mockSetFreedSlotAlertsEnabled = jest.fn();
jest.mock('@/lib/clients', () => ({
  setFreedSlotAlertsEnabled: (...args: unknown[]) => mockSetFreedSlotAlertsEnabled(...args),
  registerClient: (...args: unknown[]) => mockRegisterClient(...args),
  verifyClientPassword: (...args: unknown[]) => mockVerifyClientPassword(...args),
  getClientName: (...args: unknown[]) => mockGetClientName(...args),
  deleteClient: (...args: unknown[]) => mockDeleteClient(...args),
  generatePasswordResetCode: (...args: unknown[]) => mockGeneratePasswordResetCode(...args),
  completePasswordReset: (...args: unknown[]) => mockCompletePasswordReset(...args),
  updateClientEmail: (...args: unknown[]) => mockUpdateClientEmail(...args),
}));

const mockSendPasswordResetEmail = jest.fn();
jest.mock('@/lib/email', () => ({
  sendPasswordResetEmail: (...args: unknown[]) => mockSendPasswordResetEmail(...args),
}));

const mockDeleteConversationSession = jest.fn();
jest.mock('@/lib/ai', () => ({
  deleteConversationSession: (...args: unknown[]) => mockDeleteConversationSession(...args),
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
const mockDeleteAppointmentsForPhone = jest.fn();
jest.mock('@/lib/appointments', () => ({
  findActiveAppointments: (...args: unknown[]) => mockFindActiveAppointments(...args),
  cancelAppointmentRecord: (...args: unknown[]) => mockCancelAppointmentRecord(...args),
  deleteAppointmentsForPhone: (...args: unknown[]) => mockDeleteAppointmentsForPhone(...args),
}));

const mockSaveSubscription = jest.fn();
const mockRemoveSubscription = jest.fn();
jest.mock('@/lib/pushSubscriptions', () => ({
  saveSubscription: (...args: unknown[]) => mockSaveSubscription(...args),
  removeSubscription: (...args: unknown[]) => mockRemoveSubscription(...args),
  // Stesso motivo di tests/actions.test.ts: non jest.requireActual, il
  // modulo reale importa anche ./supabase (per le altre funzioni), che
  // fallirebbe a costruirsi senza le env var di Supabase in questo
  // ambiente di test. Reimplementata qui identica, pura e senza
  // dipendenze — la sua validazione ha comunque i suoi stessi test
  // dedicati in tests/pushSubscriptions.test.ts.
  parsePushSubscriptionJson: (json: unknown) => {
    if (typeof json !== 'object' || json === null) return null;
    const { endpoint, keys } = json as { endpoint?: unknown; keys?: unknown };
    if (typeof endpoint !== 'string' || !endpoint) return null;
    if (typeof keys !== 'object' || keys === null) return null;
    const { p256dh, auth } = keys as { p256dh?: unknown; auth?: unknown };
    if (typeof p256dh !== 'string' || !p256dh) return null;
    if (typeof auth !== 'string' || !auth) return null;
    return { endpoint, p256dh, auth };
  },
}));

const mockLogAppointmentEvent = jest.fn();
const mockDeleteAppointmentEventsForPhone = jest.fn();
jest.mock('@/lib/appointmentEvents', () => ({
  logAppointmentEvent: (...args: unknown[]) => mockLogAppointmentEvent(...args),
  deleteAppointmentEventsForPhone: (...args: unknown[]) => mockDeleteAppointmentEventsForPhone(...args),
}));

const mockGetBusiness = jest.fn();
const mockGetAuthenticatedCalendarForBusiness = jest.fn((..._args: unknown[]) => 'fake-calendar-client');
jest.mock('@/lib/businesses', () => ({
  getBusiness: (...args: unknown[]) => mockGetBusiness(...args),
  getAuthenticatedCalendarForBusiness: (...args: unknown[]) => mockGetAuthenticatedCalendarForBusiness(...args),
}));

const mockCancelAppointment = jest.fn();
jest.mock('@/lib/calendar', () => {
  const { hasEnoughNotice } = jest.requireActual('@/lib/calendar');
  return {
    cancelAppointment: (...args: unknown[]) => mockCancelAppointment(...args),
    hasEnoughNotice,
  };
});

const mockNotifyOwnerPush = jest.fn();
const mockBroadcastFreedSlot = jest.fn();
jest.mock('@/lib/webPush', () => ({
  notifyOwnerPush: (...args: unknown[]) => mockNotifyOwnerPush(...args),
  broadcastFreedSlot: (...args: unknown[]) => mockBroadcastFreedSlot(...args),
}));

import {
  cancelClientAppointmentAction,
  deleteClientAccountAction,
  loginClientAction,
  logoutClientAction,
  registerClientAction,
  requestPasswordResetAction,
  resetClientPasswordAction,
  setFreedSlotAlertsAction,
  subscribeClientToPushAction,
  unsubscribeClientFromPushAction,
  updateClientEmailAction,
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
      email: 'simone@esempio.it',
    });

    expect(result).toEqual({ success: true });
    expect(mockRegisterClient).toHaveBeenCalledWith(
      '393664571614',
      'segreta123',
      'Simone Matera',
      'simone@esempio.it'
    );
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
      email: 'simone@esempio.it',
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

describe('requestPasswordResetAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rifiuta un-email non valida senza chiamare generatePasswordResetCode', async () => {
    const result = await requestPasswordResetAction({ email: 'non-una-email' });

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockGeneratePasswordResetCode).not.toHaveBeenCalled();
  });

  it("se l-email e registrata, genera il codice e lo manda via email", async () => {
    mockGeneratePasswordResetCode.mockResolvedValue('123456');
    mockSendPasswordResetEmail.mockResolvedValue(undefined);

    const result = await requestPasswordResetAction({ email: 'Maria@Esempio.it' });

    expect(result).toEqual({ success: true });
    expect(mockGeneratePasswordResetCode).toHaveBeenCalledWith('maria@esempio.it');
    expect(mockSendPasswordResetEmail).toHaveBeenCalledWith('maria@esempio.it', '123456');
  });

  it("bug da prevenire: se l-email non e registrata, risponde comunque success, senza rivelarlo", async () => {
    mockGeneratePasswordResetCode.mockResolvedValue(null);

    const result = await requestPasswordResetAction({ email: 'maria@esempio.it' });

    expect(result).toEqual({ success: true });
    expect(mockSendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("se l-invio dell-email fallisce, risponde comunque success (mai rivelare il fallimento, stesso principio di notifyOwner)", async () => {
    mockGeneratePasswordResetCode.mockResolvedValue('123456');
    mockSendPasswordResetEmail.mockRejectedValue(new Error('invio fallito'));

    const result = await requestPasswordResetAction({ email: 'maria@esempio.it' });

    expect(result).toEqual({ success: true });
  });
});

describe('resetClientPasswordAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rifiuta un input non valido senza chiamare completePasswordReset', async () => {
    const result = await resetClientPasswordAction({ email: 'non-una-email', code: '1', password: 'corta' });

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockCompletePasswordReset).not.toHaveBeenCalled();
  });

  it('con un codice valido, reimposta la password', async () => {
    mockCompletePasswordReset.mockResolvedValue({ success: true });

    const result = await resetClientPasswordAction({
      email: 'Maria@Esempio.it',
      code: '123456',
      password: 'nuovaPassword123',
    });

    expect(result).toEqual({ success: true });
    expect(mockCompletePasswordReset).toHaveBeenCalledWith('maria@esempio.it', '123456', 'nuovaPassword123');
  });

  it('propaga il motivo del rifiuto se il codice non e valido', async () => {
    mockCompletePasswordReset.mockResolvedValue({ success: false, reason: 'Codice non valido o scaduto.' });

    const result = await resetClientPasswordAction({
      email: 'maria@esempio.it',
      code: '000000',
      password: 'nuovaPassword123',
    });

    expect(result).toEqual({ success: false, error: 'Codice non valido o scaduto.' });
  });
});

describe('updateClientEmailAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rifiuta senza sessione valida, senza chiamare updateClientEmail', async () => {
    mockCookieGet.mockReturnValue(undefined);
    mockVerifyClientSessionToken.mockResolvedValue(null);

    const result = await updateClientEmailAction({ email: 'maria@esempio.it' });

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockUpdateClientEmail).not.toHaveBeenCalled();
  });

  it('rifiuta un-email non valida, senza chiamare updateClientEmail', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });

    const result = await updateClientEmailAction({ email: 'non-una-email' });

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockUpdateClientEmail).not.toHaveBeenCalled();
  });

  it('salva l-email per il numero della sessione, mai un parametro esterno', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockUpdateClientEmail.mockResolvedValue({ success: true });

    const result = await updateClientEmailAction({ email: 'Maria@Esempio.it' });

    expect(result).toEqual({ success: true });
    expect(mockUpdateClientEmail).toHaveBeenCalledWith('393664571614', 'maria@esempio.it');
  });

  it('propaga il motivo del rifiuto se il salvataggio fallisce', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockUpdateClientEmail.mockResolvedValue({
      success: false,
      reason: 'Questa email è già in uso su un altro account.',
    });

    const result = await updateClientEmailAction({ email: 'maria@esempio.it' });

    expect(result).toEqual({ success: false, error: 'Questa email è già in uso su un altro account.' });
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
    // Broadcast a tutti i clienti con le notifiche attive, non solo un
    // avviso al professionista: su richiesta esplicita, chiunque abbia le
    // notifiche attive deve saperlo, per qualunque flusso lo abbia liberato.
    expect(mockBroadcastFreedSlot).toHaveBeenCalledWith(BUSINESS, {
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
    expect(mockBroadcastFreedSlot).not.toHaveBeenCalled();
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

describe('deleteClientAccountAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetBusiness.mockResolvedValue(BUSINESS);
    mockGetClientName.mockResolvedValue('Simone Matera');
    mockFindActiveAppointments.mockResolvedValue([]);
    mockCancelAppointment.mockResolvedValue({ success: true });
    mockDeleteAppointmentEventsForPhone.mockResolvedValue(true);
    mockDeleteAppointmentsForPhone.mockResolvedValue(true);
    mockDeleteConversationSession.mockResolvedValue(true);
    mockDeleteClient.mockResolvedValue(true);
  });

  it('rifiuta senza una sessione cliente valida, senza toccare nulla', async () => {
    mockVerifyClientSessionToken.mockResolvedValue(null);

    const result = await deleteClientAccountAction();

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockGetBusiness).not.toHaveBeenCalled();
    expect(mockDeleteClient).not.toHaveBeenCalled();
  });

  it('risponde onestamente se il salone non e raggiungibile, senza eliminare nulla', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const result = await deleteClientAccountAction();

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockDeleteClient).not.toHaveBeenCalled();
  });

  it('senza prenotazioni attive: elimina eventi, prenotazioni, conversazione e account, poi disconnette e avvisa il professionista', async () => {
    const result = await deleteClientAccountAction();

    expect(result).toEqual({ success: true });
    expect(mockCancelAppointment).not.toHaveBeenCalled();
    expect(mockDeleteAppointmentEventsForPhone).toHaveBeenCalledWith('393664571614');
    expect(mockDeleteAppointmentsForPhone).toHaveBeenCalledWith('393664571614');
    expect(mockDeleteConversationSession).toHaveBeenCalledWith('393664571614');
    expect(mockDeleteClient).toHaveBeenCalledWith('393664571614');
    expect(mockCookieDelete).toHaveBeenCalledWith('client_session');
    expect(mockNotifyOwnerPush).toHaveBeenCalledWith(
      'biz-1',
      expect.objectContaining({
        title: 'Account cliente eliminato',
        body: expect.not.stringContaining('cancellate'),
      })
    );
  });

  it('con una prenotazione attiva: la cancella per davvero su Calendar, registra l-evento, poi elimina tutto il resto', async () => {
    const appointment = activeAppointment();
    mockFindActiveAppointments.mockResolvedValue([appointment]);

    const result = await deleteClientAccountAction();

    expect(result).toEqual({ success: true });
    expect(mockCancelAppointment).toHaveBeenCalledWith('fake-calendar-client', 'evt-1');
    expect(mockLogAppointmentEvent).toHaveBeenCalledWith({
      businessId: 'biz-1',
      eventType: 'cancelled',
      actor: 'client_account',
      phoneNumber: '393664571614',
      clientName: 'Simone Matera',
      serviceName: 'Taglio',
      startTime: appointment.startTime,
    });
    expect(mockDeleteClient).toHaveBeenCalledWith('393664571614');
    expect(mockNotifyOwnerPush).toHaveBeenCalledWith(
      'biz-1',
      expect.objectContaining({ body: expect.stringContaining('cancellate') })
    );
    expect(mockBroadcastFreedSlot).toHaveBeenCalledWith(BUSINESS, {
      serviceName: 'Taglio',
      startTime: appointment.startTime,
    });
  });

  it('bug da prevenire: se la cancellazione reale su Calendar fallisce, non elimina nulla e non disconnette', async () => {
    mockFindActiveAppointments.mockResolvedValue([activeAppointment()]);
    mockCancelAppointment.mockResolvedValue({ success: false, reason: 'errore tecnico' });

    const result = await deleteClientAccountAction();

    expect(result.success).toBe(false);
    expect(mockDeleteAppointmentEventsForPhone).not.toHaveBeenCalled();
    expect(mockDeleteAppointmentsForPhone).not.toHaveBeenCalled();
    expect(mockDeleteConversationSession).not.toHaveBeenCalled();
    expect(mockDeleteClient).not.toHaveBeenCalled();
    expect(mockCookieDelete).not.toHaveBeenCalled();
  });

  it('se una delle cancellazioni collegate fallisce, non elimina l-account e non disconnette', async () => {
    mockDeleteAppointmentsForPhone.mockResolvedValue(false);

    const result = await deleteClientAccountAction();

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockDeleteClient).not.toHaveBeenCalled();
    expect(mockCookieDelete).not.toHaveBeenCalled();
  });

  it('se la cancellazione finale dell-account fallisce, risponde onestamente senza disconnettere', async () => {
    mockDeleteClient.mockResolvedValue(false);

    const result = await deleteClientAccountAction();

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockCookieDelete).not.toHaveBeenCalled();
  });
});

describe('subscribeClientToPushAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rifiuta senza sessione valida, senza chiamare saveSubscription', async () => {
    mockCookieGet.mockReturnValue(undefined);
    mockVerifyClientSessionToken.mockResolvedValue(null);

    const result = await subscribeClientToPushAction({ endpoint: 'https://push.example.com/1' });

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockSaveSubscription).not.toHaveBeenCalled();
  });

  it('rifiuta un payload di iscrizione non valido, senza chiamare saveSubscription', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });

    const result = await subscribeClientToPushAction({ endpoint: '' });

    expect(result).toEqual({ success: false, error: 'Iscrizione non valida.' });
    expect(mockSaveSubscription).not.toHaveBeenCalled();
  });

  it('salva l-iscrizione con il telefono della sessione, mai un parametro esterno', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetBusiness.mockResolvedValue({ id: 'biz-1' });
    mockSaveSubscription.mockResolvedValue(true);

    const result = await subscribeClientToPushAction({
      endpoint: 'https://push.example.com/1',
      keys: { p256dh: 'p', auth: 'a' },
    });

    expect(result).toEqual({ success: true });
    expect(mockSaveSubscription).toHaveBeenCalledWith(
      'biz-1',
      { endpoint: 'https://push.example.com/1', p256dh: 'p', auth: 'a' },
      '393664571614'
    );
  });

  it('restituisce un errore se il salvataggio fallisce, senza esplodere', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockGetBusiness.mockResolvedValue({ id: 'biz-1' });
    mockSaveSubscription.mockResolvedValue(false);

    const result = await subscribeClientToPushAction({
      endpoint: 'https://push.example.com/1',
      keys: { p256dh: 'p', auth: 'a' },
    });

    expect(result).toEqual({ success: false, error: expect.any(String) });
  });
});

describe('setFreedSlotAlertsAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rifiuta senza sessione valida, senza toccare la preferenza', async () => {
    mockCookieGet.mockReturnValue(undefined);
    mockVerifyClientSessionToken.mockResolvedValue(null);

    const result = await setFreedSlotAlertsAction(false);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockSetFreedSlotAlertsEnabled).not.toHaveBeenCalled();
  });

  it('salva la preferenza sul numero della sessione, mai uno passato dal client', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockSetFreedSlotAlertsEnabled.mockResolvedValue(true);

    const result = await setFreedSlotAlertsAction(false);

    expect(result).toEqual({ success: true });
    expect(mockSetFreedSlotAlertsEnabled).toHaveBeenCalledWith('393664571614', false);
  });

  it('restituisce un errore se il salvataggio fallisce', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockSetFreedSlotAlertsEnabled.mockResolvedValue(false);

    const result = await setFreedSlotAlertsAction(true);

    expect(result).toEqual({ success: false, error: expect.any(String) });
  });
});

describe('unsubscribeClientFromPushAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rifiuta senza sessione valida, senza chiamare removeSubscription', async () => {
    mockCookieGet.mockReturnValue(undefined);
    mockVerifyClientSessionToken.mockResolvedValue(null);

    const result = await unsubscribeClientFromPushAction('https://push.example.com/1');

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockRemoveSubscription).not.toHaveBeenCalled();
  });

  it('rimuove l-iscrizione per endpoint', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockRemoveSubscription.mockResolvedValue(true);

    const result = await unsubscribeClientFromPushAction('https://push.example.com/1');

    expect(result).toEqual({ success: true });
    expect(mockRemoveSubscription).toHaveBeenCalledWith('https://push.example.com/1');
  });

  it('restituisce un errore se la rimozione fallisce, senza esplodere', async () => {
    mockCookieGet.mockReturnValue({ value: 'token-valido' });
    mockVerifyClientSessionToken.mockResolvedValue({ phone: '393664571614' });
    mockRemoveSubscription.mockResolvedValue(false);

    const result = await unsubscribeClientFromPushAction('https://push.example.com/1');

    expect(result).toEqual({ success: false, error: expect.any(String) });
  });
});
