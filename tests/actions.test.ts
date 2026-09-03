const mockRevalidatePath = jest.fn();
jest.mock('next/cache', () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

const mockGetBusiness = jest.fn();
const mockUpdateAvailability = jest.fn();
const mockUpdateAssistantSettings = jest.fn();
jest.mock('@/lib/businesses', () => ({
  getBusiness: (...args: unknown[]) => mockGetBusiness(...args),
  updateAvailability: (...args: unknown[]) => mockUpdateAvailability(...args),
  updateAssistantSettings: (...args: unknown[]) => mockUpdateAssistantSettings(...args),
}));

const mockCancelAppointmentRecord = jest.fn();
jest.mock('@/lib/appointments', () => ({
  cancelAppointmentRecord: (...args: unknown[]) => mockCancelAppointmentRecord(...args),
}));

const mockLogAppointmentEvent = jest.fn();
jest.mock('@/lib/appointmentEvents', () => ({
  logAppointmentEvent: (...args: unknown[]) => mockLogAppointmentEvent(...args),
}));

const mockCreateService = jest.fn();
const mockUpdateService = jest.fn();
const mockDeleteService = jest.fn();
jest.mock('@/lib/services', () => ({
  createService: (...args: unknown[]) => mockCreateService(...args),
  updateService: (...args: unknown[]) => mockUpdateService(...args),
  deleteService: (...args: unknown[]) => mockDeleteService(...args),
}));

const mockSaveSubscription = jest.fn();
const mockRemoveSubscription = jest.fn();
jest.mock('@/lib/pushSubscriptions', () => ({
  saveSubscription: (...args: unknown[]) => mockSaveSubscription(...args),
  removeSubscription: (...args: unknown[]) => mockRemoveSubscription(...args),
  // Non jest.requireActual: il modulo reale importa anche ./supabase (per
  // le altre funzioni), che fallirebbe a costruirsi senza le env var di
  // Supabase in questo ambiente di test. Reimplementata qui identica,
  // pura e senza dipendenze — la sua validazione ha comunque i suoi
  // stessi test dedicati in tests/pushSubscriptions.test.ts.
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

import {
  createServiceAction,
  deleteServiceAction,
  markAppointmentCancelledAction,
  subscribeToPushAction,
  unsubscribeFromPushAction,
  updateAssistantSettingsAction,
  updateAvailabilityAction,
  updateServiceAction,
} from '@/app/actions';

const OPEN_DAY = { closed: false, window1Start: '09:00', window1End: '19:00', window2Start: '', window2End: '' };
const CLOSED_DAY = { closed: true, window1Start: '', window1End: '', window2Start: '', window2End: '' };
// Lun e Dom chiusi, Mar-Sab aperti 09:00-19:00 senza pausa: la stessa
// configurazione uniforme di prima, ora espressa come 7 giorni.
const VALID_AVAILABILITY_INPUT = {
  days: [CLOSED_DAY, OPEN_DAY, OPEN_DAY, OPEN_DAY, OPEN_DAY, OPEN_DAY, CLOSED_DAY],
};
const EXPECTED_WEEKLY_HOURS = {
  1: [],
  2: [{ start: '09:00', end: '19:00' }],
  3: [{ start: '09:00', end: '19:00' }],
  4: [{ start: '09:00', end: '19:00' }],
  5: [{ start: '09:00', end: '19:00' }],
  6: [{ start: '09:00', end: '19:00' }],
  7: [],
};

const VALID_ASSISTANT_SETTINGS_INPUT = {
  name: 'Barbiere di prova',
  slotGranularityMinutes: 30,
  minNoticeHours: 5,
  ownerPhoneNumber: '+390000000000',
  timezone: 'Europe/Rome',
};

describe('updateAvailabilityAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetBusiness.mockResolvedValue({ id: 'biz-1' });
    mockUpdateAvailability.mockResolvedValue(true);
  });

  it('rifiuta input non validi senza toccare Supabase', async () => {
    const invalidDays = [...VALID_AVAILABILITY_INPUT.days];
    invalidDays[1] = { ...OPEN_DAY, window1Start: '9:00' };
    const result = await updateAvailabilityAction({ days: invalidDays });

    expect(result.success).toBe(false);
    expect(mockUpdateAvailability).not.toHaveBeenCalled();
  });

  it('scrive gli orari validati come weeklyHours e rivalida la pagina', async () => {
    const result = await updateAvailabilityAction(VALID_AVAILABILITY_INPUT);

    expect(result).toEqual({ success: true });
    expect(mockUpdateAvailability).toHaveBeenCalledWith('biz-1', { weeklyHours: EXPECTED_WEEKLY_HOURS });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/');
  });

  it('un giorno chiuso produce una fascia vuota per quel giorno, anche con testo residuo negli orari', async () => {
    const daysWithResidualText = [...VALID_AVAILABILITY_INPUT.days];
    daysWithResidualText[0] = { closed: true, window1Start: '09:00', window1End: '19:00', window2Start: '', window2End: '' };

    await updateAvailabilityAction({ days: daysWithResidualText });

    expect(mockUpdateAvailability).toHaveBeenCalledWith(
      'biz-1',
      expect.objectContaining({ weeklyHours: expect.objectContaining({ 1: [] }) })
    );
  });

  it('una seconda fascia valorizzata (pausa pranzo) produce due finestre per quel giorno', async () => {
    const daysWithBreak = [...VALID_AVAILABILITY_INPUT.days];
    daysWithBreak[1] = {
      closed: false,
      window1Start: '09:00',
      window1End: '13:00',
      window2Start: '15:00',
      window2End: '20:00',
    };

    await updateAvailabilityAction({ days: daysWithBreak });

    expect(mockUpdateAvailability).toHaveBeenCalledWith(
      'biz-1',
      expect.objectContaining({
        weeklyHours: expect.objectContaining({
          2: [
            { start: '09:00', end: '13:00' },
            { start: '15:00', end: '20:00' },
          ],
        }),
      })
    );
  });

  it('risponde onestamente se la configurazione del salone non e raggiungibile', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const result = await updateAvailabilityAction(VALID_AVAILABILITY_INPUT);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockUpdateAvailability).not.toHaveBeenCalled();
  });

  it('risponde onestamente se la scrittura su Supabase fallisce', async () => {
    mockUpdateAvailability.mockResolvedValue(false);

    const result = await updateAvailabilityAction(VALID_AVAILABILITY_INPUT);

    expect(result).toEqual({ success: false, error: expect.any(String) });
  });
});

describe('updateAssistantSettingsAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetBusiness.mockResolvedValue({ id: 'biz-1' });
    mockUpdateAssistantSettings.mockResolvedValue(true);
  });

  it('rifiuta input non validi senza toccare Supabase', async () => {
    const result = await updateAssistantSettingsAction({
      ...VALID_ASSISTANT_SETTINGS_INPUT,
      name: '',
    });

    expect(result.success).toBe(false);
    expect(mockUpdateAssistantSettings).not.toHaveBeenCalled();
  });

  it('scrive i dati validati e rivalida la pagina', async () => {
    const result = await updateAssistantSettingsAction(VALID_ASSISTANT_SETTINGS_INPUT);

    expect(result).toEqual({ success: true });
    expect(mockUpdateAssistantSettings).toHaveBeenCalledWith('biz-1', {
      ...VALID_ASSISTANT_SETTINGS_INPUT,
      ownerPhoneNumber: '+390000000000',
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/');
  });

  it('converte un numero del professionista vuoto in null', async () => {
    await updateAssistantSettingsAction({ ...VALID_ASSISTANT_SETTINGS_INPUT, ownerPhoneNumber: '' });

    expect(mockUpdateAssistantSettings).toHaveBeenCalledWith(
      'biz-1',
      expect.objectContaining({ ownerPhoneNumber: null })
    );
  });

  it('risponde onestamente se la configurazione del salone non e raggiungibile', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const result = await updateAssistantSettingsAction(VALID_ASSISTANT_SETTINGS_INPUT);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockUpdateAssistantSettings).not.toHaveBeenCalled();
  });

  it('risponde onestamente se la scrittura su Supabase fallisce', async () => {
    mockUpdateAssistantSettings.mockResolvedValue(false);

    const result = await updateAssistantSettingsAction(VALID_ASSISTANT_SETTINGS_INPUT);

    expect(result).toEqual({ success: false, error: expect.any(String) });
  });
});

describe('createServiceAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetBusiness.mockResolvedValue({ id: 'biz-1' });
    mockCreateService.mockResolvedValue(true);
  });

  it('valida e crea il servizio collegato al business, poi rivalida', async () => {
    const formData = new FormData();
    formData.set('name', 'Taglio');
    formData.set('durationMinutes', '30');
    formData.set('priceEuros', '13');

    const result = await createServiceAction(formData);

    expect(mockCreateService).toHaveBeenCalledWith('biz-1', {
      name: 'Taglio',
      durationMinutes: 30,
      priceEuros: 13,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/');
    expect(result).toEqual({ success: true });
  });

  it('non scrive nulla se i dati non sono validi, e restituisce l-errore invece di un finto successo', async () => {
    const formData = new FormData();
    formData.set('name', '');
    formData.set('durationMinutes', '30');
    formData.set('priceEuros', '13');

    const result = await createServiceAction(formData);

    expect(mockCreateService).not.toHaveBeenCalled();
    expect(result).toEqual({ success: false, error: expect.any(String) });
  });

  it('bug reale corretto: se il salvataggio fallisce su Supabase, restituisce un errore invece di un finto successo', async () => {
    mockCreateService.mockResolvedValue(false);
    const formData = new FormData();
    formData.set('name', 'Taglio');
    formData.set('durationMinutes', '30');
    formData.set('priceEuros', '13');

    const result = await createServiceAction(formData);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe('updateServiceAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUpdateService.mockResolvedValue(true);
  });

  it('valida e aggiorna il servizio corretto, poi rivalida', async () => {
    const formData = new FormData();
    formData.set('name', 'Taglio uomo');
    formData.set('durationMinutes', '45');
    formData.set('priceEuros', '20');

    const result = await updateServiceAction('s1', formData);

    expect(mockUpdateService).toHaveBeenCalledWith('s1', {
      name: 'Taglio uomo',
      durationMinutes: 45,
      priceEuros: 20,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/');
    expect(result).toEqual({ success: true });
  });

  it('non scrive nulla se i dati non sono validi, e restituisce l-errore invece di un finto successo', async () => {
    const formData = new FormData();
    formData.set('name', 'Taglio');
    formData.set('durationMinutes', '0');
    formData.set('priceEuros', '13');

    const result = await updateServiceAction('s1', formData);

    expect(mockUpdateService).not.toHaveBeenCalled();
    expect(result).toEqual({ success: false, error: expect.any(String) });
  });

  it('bug reale corretto: se il salvataggio fallisce su Supabase, restituisce un errore invece di un finto successo', async () => {
    mockUpdateService.mockResolvedValue(false);
    const formData = new FormData();
    formData.set('name', 'Taglio');
    formData.set('durationMinutes', '30');
    formData.set('priceEuros', '13');

    const result = await updateServiceAction('s1', formData);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe('deleteServiceAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeleteService.mockResolvedValue(true);
  });

  it('elimina il servizio corretto e rivalida', async () => {
    const result = await deleteServiceAction('s1');

    expect(mockDeleteService).toHaveBeenCalledWith('s1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/');
    expect(result).toEqual({ success: true });
  });

  it('bug reale corretto: se la cancellazione fallisce su Supabase, restituisce un errore invece di un finto successo', async () => {
    mockDeleteService.mockResolvedValue(false);

    const result = await deleteServiceAction('s1');

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

const VALID_PUSH_SUBSCRIPTION_JSON = {
  endpoint: 'https://push.example.com/abc',
  keys: { p256dh: 'p', auth: 'a' },
};

describe('subscribeToPushAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetBusiness.mockResolvedValue({ id: 'biz-1' });
    mockSaveSubscription.mockResolvedValue(true);
  });

  it('rifiuta una subscription malformata senza toccare Supabase', async () => {
    const result = await subscribeToPushAction({ endpoint: '' });

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockSaveSubscription).not.toHaveBeenCalled();
  });

  it('salva la subscription valida collegata al business', async () => {
    const result = await subscribeToPushAction(VALID_PUSH_SUBSCRIPTION_JSON);

    expect(result).toEqual({ success: true });
    expect(mockSaveSubscription).toHaveBeenCalledWith('biz-1', {
      endpoint: 'https://push.example.com/abc',
      p256dh: 'p',
      auth: 'a',
    });
  });

  it('risponde onestamente se la configurazione del salone non e raggiungibile', async () => {
    mockGetBusiness.mockResolvedValue(null);

    const result = await subscribeToPushAction(VALID_PUSH_SUBSCRIPTION_JSON);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockSaveSubscription).not.toHaveBeenCalled();
  });

  it('risponde onestamente se la scrittura su Supabase fallisce', async () => {
    mockSaveSubscription.mockResolvedValue(false);

    const result = await subscribeToPushAction(VALID_PUSH_SUBSCRIPTION_JSON);

    expect(result).toEqual({ success: false, error: expect.any(String) });
  });
});

describe('unsubscribeFromPushAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRemoveSubscription.mockResolvedValue(true);
  });

  it('rimuove la subscription per endpoint', async () => {
    const result = await unsubscribeFromPushAction('https://push.example.com/abc');

    expect(result).toEqual({ success: true });
    expect(mockRemoveSubscription).toHaveBeenCalledWith('https://push.example.com/abc');
  });

  it('risponde onestamente se la cancellazione su Supabase fallisce', async () => {
    mockRemoveSubscription.mockResolvedValue(false);

    const result = await unsubscribeFromPushAction('https://push.example.com/abc');

    expect(result).toEqual({ success: false, error: expect.any(String) });
  });
});

describe('markAppointmentCancelledAction', () => {
  const INFO = {
    phoneNumber: '391234567890',
    clientName: 'Mario Rossi',
    serviceName: 'Taglio',
    startTime: '2026-08-11T09:00:00.000Z',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockCancelAppointmentRecord.mockResolvedValue(true);
    mockGetBusiness.mockResolvedValue({ id: 'biz-1' });
  });

  it('segna solo la riga Supabase come cancelled e rivalida, nessuna chiamata a Calendar', async () => {
    const result = await markAppointmentCancelledAction('appt-1', INFO);

    expect(result).toEqual({ success: true });
    expect(mockCancelAppointmentRecord).toHaveBeenCalledWith('appt-1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/');
  });

  it('registra l-evento di cancellazione con actor "admin", per il resoconto', async () => {
    const result = await markAppointmentCancelledAction('appt-1', INFO);

    expect(result).toEqual({ success: true });
    expect(mockLogAppointmentEvent).toHaveBeenCalledWith({
      businessId: 'biz-1',
      eventType: 'cancelled',
      actor: 'admin',
      phoneNumber: '391234567890',
      clientName: 'Mario Rossi',
      serviceName: 'Taglio',
      startTime: '2026-08-11T09:00:00.000Z',
    });
  });

  it('risponde onestamente se la scrittura su Supabase fallisce, senza registrare l-evento', async () => {
    mockCancelAppointmentRecord.mockResolvedValue(false);

    const result = await markAppointmentCancelledAction('appt-1', INFO);

    expect(result).toEqual({ success: false, error: expect.any(String) });
    expect(mockLogAppointmentEvent).not.toHaveBeenCalled();
  });
});
