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

import {
  getBusiness,
  updateAssistantSettings,
  updateAvailability,
  updateGoogleTokenCache,
} from '@/lib/businesses';

const { mockFrom, mockMaybeSingle, mockUpdate, mockUpdateEq } =
  jest.requireMock('@/lib/supabase').__mocks;

describe('getBusiness', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('mappa la riga in camelCase se trovata', async () => {
    mockMaybeSingle.mockResolvedValue({
      data: {
        id: 'biz-1',
        name: 'Barbiere di prova',
        opens_at: '09:00:00',
        closes_at: '19:00:00',
        break_start: '13:00:00',
        break_end: '15:00:00',
        closed_weekdays: [1, 7],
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
      opensAt: '09:00:00',
      closesAt: '19:00:00',
      breakStart: '13:00:00',
      breakEnd: '15:00:00',
      closedWeekdays: [1, 7],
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
        opens_at: '09:00:00',
        closes_at: '19:00:00',
        break_start: null,
        break_end: null,
        closed_weekdays: [],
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

  it('restituisce breakStart/breakEnd null per un orario continuo (nessuna pausa)', async () => {
    mockMaybeSingle.mockResolvedValue({
      data: {
        id: 'biz-1',
        name: 'Barbiere di prova',
        opens_at: '09:00:00',
        closes_at: '19:00:00',
        break_start: null,
        break_end: null,
        closed_weekdays: [],
        timezone: 'Europe/Rome',
        slot_granularity_minutes: 30,
        owner_phone_number: null,
        min_notice_hours: 5,
      },
      error: null,
    });

    const result = await getBusiness();

    expect(result?.breakStart).toBeNull();
    expect(result?.breakEnd).toBeNull();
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

  it('scrive solo le colonne di orari/pausa/giorni di chiusura, in snake_case', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    const ok = await updateAvailability('biz-1', {
      opensAt: '10:00',
      closesAt: '20:00',
      breakStart: '13:00',
      breakEnd: '15:00',
      closedWeekdays: [1],
    });

    expect(ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({
      opens_at: '10:00',
      closes_at: '20:00',
      break_start: '13:00',
      break_end: '15:00',
      closed_weekdays: [1],
    });
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'biz-1');
  });

  it('scrive break_start/break_end null quando l-orario e continuo', async () => {
    mockUpdateEq.mockResolvedValue({ error: null });

    await updateAvailability('biz-1', {
      opensAt: '10:00',
      closesAt: '20:00',
      breakStart: null,
      breakEnd: null,
      closedWeekdays: [1],
    });

    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ break_start: null, break_end: null })
    );
  });

  it('restituisce false se la scrittura fallisce, senza esplodere', async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const ok = await updateAvailability('biz-1', {
      opensAt: '10:00',
      closesAt: '20:00',
      breakStart: null,
      breakEnd: null,
      closedWeekdays: [],
    });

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
