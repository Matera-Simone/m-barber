jest.mock('@/lib/supabase', () => {
  const mockMaybeSingle = jest.fn();
  const mockLimit = jest.fn(() => ({ maybeSingle: mockMaybeSingle }));
  const mockSelect = jest.fn(() => ({ limit: mockLimit }));
  const mockUpdateEq = jest.fn();
  const mockUpdate = jest.fn(() => ({ eq: mockUpdateEq }));
  const mockFrom = jest.fn(() => ({ select: mockSelect, update: mockUpdate }));

  return {
    supabase: { from: mockFrom },
    __mocks: { mockFrom, mockSelect, mockLimit, mockMaybeSingle, mockUpdate, mockUpdateEq },
  };
});

const mockGetAuthenticatedGoogleClient = jest.fn();
jest.mock('@/lib/googleAuth', () => ({
  getAuthenticatedGoogleClient: (...args: unknown[]) => mockGetAuthenticatedGoogleClient(...args),
}));

const mockBuildCalendarClient = jest.fn((..._args: unknown[]) => 'fake-calendar-client');
jest.mock('@/lib/calendar', () => ({
  buildCalendarClient: (...args: unknown[]) => mockBuildCalendarClient(...args),
}));

import {
  getAuthenticatedCalendarForBusiness,
  getBusiness,
  updateAssistantSettings,
  updateAvailability,
  updateGoogleTokenCache,
  type BusinessRecord,
} from '@/lib/businesses';
import type { WeeklyHours } from '@/lib/weeklyHours';

const RAW_WEEKLY_HOURS = { '1': [], '2': [['09:00', '13:00'], ['15:00', '20:00']], '3': [], '4': [], '5': [], '6': [['08:00', '13:30']], '7': [] };
const PARSED_WEEKLY_HOURS: WeeklyHours = {
  1: [], 2: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '20:00' }],
  3: [], 4: [], 5: [], 6: [{ start: '08:00', end: '13:30' }], 7: [],
};

const { mockFrom, mockMaybeSingle, mockUpdate, mockUpdateEq } =
  jest.requireMock('@/lib/supabase').__mocks;

describe('getBusiness', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('mappa la riga in camelCase se trovata, weekly_hours incluso', async () => {
    mockMaybeSingle.mockResolvedValue({
      data: {
        id: 'biz-1',
        name: 'Barbiere di prova',
        weekly_hours: RAW_WEEKLY_HOURS,
        timezone: 'Europe/Rome',
        slot_granularity_minutes: 30,
        owner_phone_number: '+390000000000',
        min_notice_hours: 5,
        google_access_token: 'token-in-cache',
        google_access_token_expires_at: '2026-07-30T16:00:00.000Z',
      },
      error: null,
    });

    const result = await getBusiness();

    expect(mockFrom).toHaveBeenCalledWith('businesses');
    expect(result).toEqual({
      id: 'biz-1',
      name: 'Barbiere di prova',
      weeklyHours: PARSED_WEEKLY_HOURS,
      timezone: 'Europe/Rome',
      slotGranularityMinutes: 30,
      ownerPhoneNumber: '+390000000000',
      minNoticeHours: 5,
      googleAccessToken: 'token-in-cache',
      googleAccessTokenExpiresAt: '2026-07-30T16:00:00.000Z',
    });
  });

  it('restituisce googleAccessToken/googleAccessTokenExpiresAt null se non c-e ancora nessun token in cache', async () => {
    mockMaybeSingle.mockResolvedValue({
      data: {
        id: 'biz-1',
        name: 'Barbiere di prova',
        weekly_hours: RAW_WEEKLY_HOURS,
        timezone: 'Europe/Rome',
        slot_granularity_minutes: 30,
        owner_phone_number: null,
        min_notice_hours: 5,
        google_access_token: null,
        google_access_token_expires_at: null,
      },
      error: null,
    });

    const result = await getBusiness();

    expect(result?.googleAccessToken).toBeNull();
    expect(result?.googleAccessTokenExpiresAt).toBeNull();
  });

  it('degrada a chiuso un giorno assente/malformato in weekly_hours, senza esplodere', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockMaybeSingle.mockResolvedValue({
      data: {
        id: 'biz-1',
        name: 'Barbiere di prova',
        weekly_hours: { '2': [['09:00', '19:00']] }, // giorni 1,3-7 assenti
        timezone: 'Europe/Rome',
        slot_granularity_minutes: 30,
        owner_phone_number: null,
        min_notice_hours: 5,
      },
      error: null,
    });

    const result = await getBusiness();

    expect(result?.weeklyHours[1]).toEqual([]);
    warnSpy.mockRestore();
  });

  it('restituisce null se non esiste nessuna riga, senza esplodere', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    const result = await getBusiness();

    expect(result).toBeNull();
  });

  it('restituisce null se la query fallisce, senza esplodere', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await getBusiness();

    expect(result).toBeNull();
  });
});

describe('updateAvailability', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('scrive solo la colonna weekly_hours, serializzata con chiavi stringa e fasce come tuple', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    const ok = await updateAvailability('biz-1', { weeklyHours: PARSED_WEEKLY_HOURS });

    expect(ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({ weekly_hours: RAW_WEEKLY_HOURS });
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'biz-1');
  });

  it('restituisce false se la scrittura fallisce, senza esplodere', async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const ok = await updateAvailability('biz-1', { weeklyHours: PARSED_WEEKLY_HOURS });

    expect(ok).toBe(false);
  });
});

describe('updateAssistantSettings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('scrive solo le colonne di nome/fuso/durata slot/preavviso/telefono, in snake_case', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    const ok = await updateAssistantSettings('biz-1', {
      name: 'Barbiere aggiornato',
      timezone: 'Europe/Rome',
      slotGranularityMinutes: 15,
      minNoticeHours: 2,
      ownerPhoneNumber: '+390000000000',
    });

    expect(ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({
      name: 'Barbiere aggiornato',
      timezone: 'Europe/Rome',
      slot_granularity_minutes: 15,
      min_notice_hours: 2,
      owner_phone_number: '+390000000000',
    });
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'biz-1');
  });

  it('restituisce false se la scrittura fallisce, senza esplodere', async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const ok = await updateAssistantSettings('biz-1', {
      name: 'X',
      timezone: 'Europe/Rome',
      slotGranularityMinutes: 15,
      minNoticeHours: 2,
      ownerPhoneNumber: null,
    });

    expect(ok).toBe(false);
  });
});

describe('updateGoogleTokenCache', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('scrive access token e scadenza in snake_case per la riga corretta', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    await updateGoogleTokenCache('biz-1', 'nuovo-token', '2026-07-30T16:00:00.000Z');

    expect(mockUpdate).toHaveBeenCalledWith({
      google_access_token: 'nuovo-token',
      google_access_token_expires_at: '2026-07-30T16:00:00.000Z',
    });
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'biz-1');
  });

  it('non esplode se la scrittura fallisce, solo la logga', async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    await expect(
      updateGoogleTokenCache('biz-1', 'nuovo-token', '2026-07-30T16:00:00.000Z')
    ).resolves.toBeUndefined();
  });
});

describe('getAuthenticatedCalendarForBusiness', () => {
  const BUSINESS: BusinessRecord = {
    id: 'biz-1',
    name: 'M-Barber',
    weeklyHours: { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] },
    timezone: 'Europe/Rome',
    slotGranularityMinutes: 30,
    ownerPhoneNumber: null,
    minNoticeHours: 5,
    googleAccessToken: 'token-in-cache',
    googleAccessTokenExpiresAt: '2026-08-01T00:00:00.000Z',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('costruisce il client dal token in cache senza persistere nulla se non e avvenuto un vero refresh', async () => {
    mockGetAuthenticatedGoogleClient.mockResolvedValue({ client: 'fake-oauth-client' });

    const calendar = await getAuthenticatedCalendarForBusiness(BUSINESS);

    expect(mockGetAuthenticatedGoogleClient).toHaveBeenCalledWith({
      accessToken: 'token-in-cache',
      expiresAt: '2026-08-01T00:00:00.000Z',
    });
    expect(mockBuildCalendarClient).toHaveBeenCalledWith('fake-oauth-client');
    expect(calendar).toBe('fake-calendar-client');
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('persiste in businesses il nuovo token quando getAuthenticatedGoogleClient segnala un vero refresh', async () => {
    mockGetAuthenticatedGoogleClient.mockResolvedValue({
      client: 'fake-oauth-client',
      refreshedToken: { accessToken: 'nuovo-token', expiresAt: '2026-08-13T00:00:00.000Z' },
    });
    mockUpdateEq.mockResolvedValue({ error: null });

    await getAuthenticatedCalendarForBusiness(BUSINESS);

    expect(mockUpdate).toHaveBeenCalledWith({
      google_access_token: 'nuovo-token',
      google_access_token_expires_at: '2026-08-13T00:00:00.000Z',
    });
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'biz-1');
  });
});
