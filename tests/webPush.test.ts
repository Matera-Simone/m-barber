const mockSendNotification = jest.fn();
const mockSetVapidDetails = jest.fn();
jest.mock('web-push', () => ({
  sendNotification: (...args: unknown[]) => mockSendNotification(...args),
  setVapidDetails: (...args: unknown[]) => mockSetVapidDetails(...args),
}));

const mockListSubscriptionsForBusiness = jest.fn();
const mockListSubscriptionsForPhone = jest.fn();
const mockRemoveSubscription = jest.fn();
jest.mock('@/lib/pushSubscriptions', () => ({
  listSubscriptionsForBusiness: (...args: unknown[]) => mockListSubscriptionsForBusiness(...args),
  listSubscriptionsForPhone: (...args: unknown[]) => mockListSubscriptionsForPhone(...args),
  removeSubscription: (...args: unknown[]) => mockRemoveSubscription(...args),
}));

import { notifyClientPush, notifyOwnerPush } from '@/lib/webPush';

const SUBSCRIPTION = { endpoint: 'https://push.example.com/abc', p256dh: 'p', auth: 'a' };
const MESSAGE = { title: 'Prenotazione cancellata', body: 'Mario Rossi, Taglio, 14:00' };

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'public-key';
  process.env.VAPID_PRIVATE_KEY = 'private-key';
  process.env.VAPID_SUBJECT = 'mailto:test@example.com';
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe('notifyOwnerPush', () => {
  it('non invia nulla e non richiede le chiavi VAPID se non ci sono iscrizioni', async () => {
    mockListSubscriptionsForBusiness.mockResolvedValue([]);
    delete process.env.VAPID_PRIVATE_KEY;

    await notifyOwnerPush('biz-1', MESSAGE);

    expect(mockSendNotification).not.toHaveBeenCalled();
    expect(mockSetVapidDetails).not.toHaveBeenCalled();
  });

  it('invia la notifica a ogni iscrizione del business', async () => {
    mockListSubscriptionsForBusiness.mockResolvedValue([
      SUBSCRIPTION,
      { endpoint: 'https://push.example.com/def', p256dh: 'p2', auth: 'a2' },
    ]);
    mockSendNotification.mockResolvedValue(undefined);

    await notifyOwnerPush('biz-1', MESSAGE);

    expect(mockListSubscriptionsForBusiness).toHaveBeenCalledWith('biz-1');
    expect(mockSetVapidDetails).toHaveBeenCalledWith(
      'mailto:test@example.com',
      'public-key',
      'private-key'
    );
    expect(mockSendNotification).toHaveBeenCalledTimes(2);
    expect(mockSendNotification).toHaveBeenCalledWith(
      { endpoint: SUBSCRIPTION.endpoint, keys: { p256dh: 'p', auth: 'a' } },
      JSON.stringify(MESSAGE)
    );
  });

  it('rimuove l-iscrizione se il servizio push segnala che e scaduta o revocata (404/410)', async () => {
    mockListSubscriptionsForBusiness.mockResolvedValue([SUBSCRIPTION]);
    mockSendNotification.mockRejectedValue({ statusCode: 410 });

    await notifyOwnerPush('biz-1', MESSAGE);

    expect(mockRemoveSubscription).toHaveBeenCalledWith(SUBSCRIPTION.endpoint);
  });

  it('non rimuove l-iscrizione per un errore tecnico diverso da 404/410, e non fa esplodere il turno', async () => {
    mockListSubscriptionsForBusiness.mockResolvedValue([SUBSCRIPTION]);
    mockSendNotification.mockRejectedValue({ statusCode: 500 });
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(notifyOwnerPush('biz-1', MESSAGE)).resolves.toBeUndefined();

    expect(mockRemoveSubscription).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('non invia nulla e non esplode se le chiavi VAPID non sono configurate', async () => {
    mockListSubscriptionsForBusiness.mockResolvedValue([SUBSCRIPTION]);
    delete process.env.VAPID_PRIVATE_KEY;
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(notifyOwnerPush('biz-1', MESSAGE)).resolves.toBeUndefined();

    expect(mockSendNotification).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('VAPID'));
    errorSpy.mockRestore();
  });
});

describe('notifyClientPush', () => {
  it('non invia nulla se il cliente non ha iscrizioni attive', async () => {
    mockListSubscriptionsForPhone.mockResolvedValue([]);

    await notifyClientPush('393664571614', MESSAGE);

    expect(mockSendNotification).not.toHaveBeenCalled();
  });

  it('invia la notifica a ogni dispositivo del cliente, cercando per numero di telefono (non per business)', async () => {
    mockListSubscriptionsForPhone.mockResolvedValue([SUBSCRIPTION]);
    mockSendNotification.mockResolvedValue(undefined);

    await notifyClientPush('393664571614', MESSAGE);

    expect(mockListSubscriptionsForPhone).toHaveBeenCalledWith('393664571614');
    expect(mockListSubscriptionsForBusiness).not.toHaveBeenCalled();
    expect(mockSendNotification).toHaveBeenCalledWith(
      { endpoint: SUBSCRIPTION.endpoint, keys: { p256dh: 'p', auth: 'a' } },
      JSON.stringify(MESSAGE)
    );
  });

  it('rimuove l-iscrizione scaduta o revocata (404/410), stesso comportamento di notifyOwnerPush', async () => {
    mockListSubscriptionsForPhone.mockResolvedValue([SUBSCRIPTION]);
    mockSendNotification.mockRejectedValue({ statusCode: 404 });

    await notifyClientPush('393664571614', MESSAGE);

    expect(mockRemoveSubscription).toHaveBeenCalledWith(SUBSCRIPTION.endpoint);
  });
});
