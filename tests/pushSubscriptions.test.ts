jest.mock('@/lib/supabase', () => {
  const mockUpsert = jest.fn();
  const mockDeleteEq = jest.fn();
  const mockDelete = jest.fn(() => ({ eq: mockDeleteEq }));
  const mockSelectEq = jest.fn();
  const mockSelect = jest.fn(() => ({ eq: mockSelectEq }));
  const mockFrom = jest.fn(() => ({
    upsert: mockUpsert,
    delete: mockDelete,
    select: mockSelect,
  }));

  return {
    supabase: { from: mockFrom },
    __mocks: { mockFrom, mockUpsert, mockDelete, mockDeleteEq, mockSelect, mockSelectEq },
  };
});

import {
  listSubscriptionsForBusiness,
  listSubscriptionsForPhone,
  parsePushSubscriptionJson,
  removeSubscription,
  saveSubscription,
} from '@/lib/pushSubscriptions';

const { mockFrom, mockUpsert, mockDeleteEq, mockSelectEq } =
  jest.requireMock('@/lib/supabase').__mocks;

const VALID_SUBSCRIPTION_JSON = {
  endpoint: 'https://push.example.com/abc',
  keys: { p256dh: 'p256dh-value', auth: 'auth-value' },
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('parsePushSubscriptionJson', () => {
  it('accetta una subscription valida nella forma di PushSubscription.toJSON()', () => {
    expect(parsePushSubscriptionJson(VALID_SUBSCRIPTION_JSON)).toEqual({
      endpoint: 'https://push.example.com/abc',
      p256dh: 'p256dh-value',
      auth: 'auth-value',
    });
  });

  it.each([
    null,
    undefined,
    'stringa',
    {},
    { endpoint: '' },
    { endpoint: 'https://x', keys: null },
    { endpoint: 'https://x', keys: {} },
    { endpoint: 'https://x', keys: { p256dh: '', auth: 'a' } },
    { endpoint: 'https://x', keys: { p256dh: 'p', auth: '' } },
  ])('rifiuta una forma non valida senza esplodere: %j', (input) => {
    expect(parsePushSubscriptionJson(input)).toBeNull();
  });
});

describe('saveSubscription', () => {
  it('fa upsert su endpoint (non duplica la stessa iscrizione)', async () => {
    mockUpsert.mockResolvedValue({ error: null });

    const result = await saveSubscription('biz-1', {
      endpoint: 'https://push.example.com/abc',
      p256dh: 'p',
      auth: 'a',
    });

    expect(result).toBe(true);
    expect(mockFrom).toHaveBeenCalledWith('push_subscriptions');
    expect(mockUpsert).toHaveBeenCalledWith(
      {
        business_id: 'biz-1',
        endpoint: 'https://push.example.com/abc',
        p256dh: 'p',
        auth: 'a',
        phone_number: null,
      },
      { onConflict: 'endpoint' }
    );
  });

  it('salva il numero di telefono quando fornito (iscrizione di un cliente, non del professionista)', async () => {
    mockUpsert.mockResolvedValue({ error: null });

    await saveSubscription(
      'biz-1',
      { endpoint: 'https://push.example.com/abc', p256dh: 'p', auth: 'a' },
      '393664571614'
    );

    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ phone_number: '393664571614' }),
      { onConflict: 'endpoint' }
    );
  });

  it('restituisce false se la scrittura fallisce, senza esplodere', async () => {
    mockUpsert.mockResolvedValue({ error: { message: 'connessione persa' } });

    const result = await saveSubscription('biz-1', {
      endpoint: 'https://push.example.com/abc',
      p256dh: 'p',
      auth: 'a',
    });

    expect(result).toBe(false);
  });
});

describe('removeSubscription', () => {
  it('cancella per endpoint', async () => {
    mockDeleteEq.mockResolvedValue({ error: null });

    const result = await removeSubscription('https://push.example.com/abc');

    expect(result).toBe(true);
    expect(mockDeleteEq).toHaveBeenCalledWith('endpoint', 'https://push.example.com/abc');
  });

  it('restituisce false se la cancellazione fallisce, senza esplodere', async () => {
    mockDeleteEq.mockResolvedValue({ error: { message: 'connessione persa' } });

    const result = await removeSubscription('https://push.example.com/abc');

    expect(result).toBe(false);
  });
});

describe('listSubscriptionsForBusiness', () => {
  it('restituisce le iscrizioni del business', async () => {
    mockSelectEq.mockResolvedValue({
      data: [{ endpoint: 'e1', p256dh: 'p1', auth: 'a1' }],
      error: null,
    });

    const result = await listSubscriptionsForBusiness('biz-1');

    expect(result).toEqual([{ endpoint: 'e1', p256dh: 'p1', auth: 'a1' }]);
    expect(mockSelectEq).toHaveBeenCalledWith('business_id', 'biz-1');
  });

  it('restituisce un array vuoto se la query fallisce, senza esplodere', async () => {
    mockSelectEq.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await listSubscriptionsForBusiness('biz-1');

    expect(result).toEqual([]);
  });
});

describe('listSubscriptionsForPhone', () => {
  it('restituisce le iscrizioni del cliente, filtrando per numero di telefono', async () => {
    mockSelectEq.mockResolvedValue({
      data: [{ endpoint: 'e1', p256dh: 'p1', auth: 'a1' }],
      error: null,
    });

    const result = await listSubscriptionsForPhone('393664571614');

    expect(result).toEqual([{ endpoint: 'e1', p256dh: 'p1', auth: 'a1' }]);
    expect(mockSelectEq).toHaveBeenCalledWith('phone_number', '393664571614');
  });

  it('restituisce un array vuoto se la query fallisce, senza esplodere', async () => {
    mockSelectEq.mockResolvedValue({ data: null, error: { message: 'connessione persa' } });

    const result = await listSubscriptionsForPhone('393664571614');

    expect(result).toEqual([]);
  });
});
