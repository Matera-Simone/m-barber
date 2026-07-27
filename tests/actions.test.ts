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

const mockCreateService = jest.fn();
const mockUpdateService = jest.fn();
const mockDeleteService = jest.fn();
jest.mock('@/lib/services', () => ({
  createService: (...args: unknown[]) => mockCreateService(...args),
  updateService: (...args: unknown[]) => mockUpdateService(...args),
  deleteService: (...args: unknown[]) => mockDeleteService(...args),
}));

import {
  createServiceAction,
  deleteServiceAction,
  updateAssistantSettingsAction,
  updateAvailabilityAction,
  updateServiceAction,
} from '@/app/actions';

const VALID_AVAILABILITY_INPUT = {
  opensAt: '09:00',
  closesAt: '19:00',
  breakStart: '',
  breakEnd: '',
  closedWeekdays: [1, 7],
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
    const result = await updateAvailabilityAction({ ...VALID_AVAILABILITY_INPUT, opensAt: '9:00' });

    expect(result.success).toBe(false);
    expect(mockUpdateAvailability).not.toHaveBeenCalled();
  });

  it('scrive i dati validati e rivalida la pagina', async () => {
    const result = await updateAvailabilityAction(VALID_AVAILABILITY_INPUT);

    expect(result).toEqual({ success: true });
    expect(mockUpdateAvailability).toHaveBeenCalledWith('biz-1', {
      ...VALID_AVAILABILITY_INPUT,
      breakStart: null,
      breakEnd: null,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/');
  });

  it('converte una pausa pranzo vuota in breakStart/breakEnd null', async () => {
    await updateAvailabilityAction(VALID_AVAILABILITY_INPUT);

    expect(mockUpdateAvailability).toHaveBeenCalledWith(
      'biz-1',
      expect.objectContaining({ breakStart: null, breakEnd: null })
    );
  });

  it('passa la pausa pranzo valorizzata cosi com-e, senza convertirla', async () => {
    await updateAvailabilityAction({
      ...VALID_AVAILABILITY_INPUT,
      breakStart: '13:00',
      breakEnd: '15:00',
    });

    expect(mockUpdateAvailability).toHaveBeenCalledWith(
      'biz-1',
      expect.objectContaining({ breakStart: '13:00', breakEnd: '15:00' })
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

    await createServiceAction(formData);

    expect(mockCreateService).toHaveBeenCalledWith('biz-1', { name: 'Taglio', durationMinutes: 30 });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/');
  });

  it('non scrive nulla se i dati non sono validi', async () => {
    const formData = new FormData();
    formData.set('name', '');
    formData.set('durationMinutes', '30');

    await createServiceAction(formData);

    expect(mockCreateService).not.toHaveBeenCalled();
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

    await updateServiceAction('s1', formData);

    expect(mockUpdateService).toHaveBeenCalledWith('s1', { name: 'Taglio uomo', durationMinutes: 45 });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/');
  });

  it('non scrive nulla se i dati non sono validi', async () => {
    const formData = new FormData();
    formData.set('name', 'Taglio');
    formData.set('durationMinutes', '0');

    await updateServiceAction('s1', formData);

    expect(mockUpdateService).not.toHaveBeenCalled();
  });
});

describe('deleteServiceAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeleteService.mockResolvedValue(true);
  });

  it('elimina il servizio corretto e rivalida', async () => {
    await deleteServiceAction('s1');

    expect(mockDeleteService).toHaveBeenCalledWith('s1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/');
  });
});
