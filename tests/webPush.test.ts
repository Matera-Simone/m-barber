const mockSendNotification = jest.fn();
const mockSetVapidDetails = jest.fn();
jest.mock('web-push', () => ({
  sendNotification: (...args: unknown[]) => mockSendNotification(...args),
  setVapidDetails: (...args: unknown[]) => mockSetVapidDetails(...args),
}));

const mockListSubscriptionsForBusiness = jest.fn();
const mockListSubscriptionsForPhone = jest.fn();
const mockListSubscriptionsForAllClientsOfBusiness = jest.fn();
const mockRemoveSubscription = jest.fn();
jest.mock('@/lib/pushSubscriptions', () => ({
  listSubscriptionsForBusiness: (...args: unknown[]) => mockListSubscriptionsForBusiness(...args),
  listSubscriptionsForPhone: (...args: unknown[]) => mockListSubscriptionsForPhone(...args),
  listSubscriptionsForAllClientsOfBusiness: (...args: unknown[]) =>
    mockListSubscriptionsForAllClientsOfBusiness(...args),
  removeSubscription: (...args: unknown[]) => mockRemoveSubscription(...args),
}));

const mockListPhonesWithFreedSlotAlertsDisabled = jest.fn();
jest.mock('@/lib/clients', () => ({
  listPhonesWithFreedSlotAlertsDisabled: (...args: unknown[]) => mockListPhonesWithFreedSlotAlertsDisabled(...args),
}));

import { toDayKey } from '@/lib/dateFormat';
import { broadcastFreedSlot, notifyClientPush, notifyOwnerPush } from '@/lib/webPush';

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

describe('broadcastFreedSlot', () => {
  const BUSINESS = { id: 'biz-1', timezone: 'Europe/Rome', minNoticeHours: 5 };

  beforeEach(() => {
    mockListPhonesWithFreedSlotAlertsDisabled.mockResolvedValue(new Set());
  });

  it('richiesta del professionista: non avvisa chi ha disattivato la coda, pur avendo le notifiche attive', async () => {
    mockListSubscriptionsForAllClientsOfBusiness.mockResolvedValue([
      { ...SUBSCRIPTION, phoneNumber: '391111111111' },
      { endpoint: 'https://push.example.com/def', p256dh: 'p2', auth: 'a2', phoneNumber: '392222222222' },
    ]);
    mockListPhonesWithFreedSlotAlertsDisabled.mockResolvedValue(new Set(['391111111111']));
    mockSendNotification.mockResolvedValue(undefined);
    const farEnough = new Date(Date.now() + 48 * 3_600_000).toISOString();

    await broadcastFreedSlot(BUSINESS, { serviceName: 'Taglio', startTime: farEnough });

    expect(mockSendNotification).toHaveBeenCalledTimes(1);
    expect(mockSendNotification.mock.calls[0][0].endpoint).toBe('https://push.example.com/def');
  });

  it('se non riesce a sapere chi ha disattivato la coda, non avvisa nessuno invece di avvisare tutti', async () => {
    mockListSubscriptionsForAllClientsOfBusiness.mockResolvedValue([{ ...SUBSCRIPTION, phoneNumber: '391111111111' }]);
    mockListPhonesWithFreedSlotAlertsDisabled.mockResolvedValue(null);
    const farEnough = new Date(Date.now() + 48 * 3_600_000).toISOString();

    await broadcastFreedSlot(BUSINESS, { serviceName: 'Taglio', startTime: farEnough });

    expect(mockSendNotification).not.toHaveBeenCalled();
  });

  it('non invia nulla ne interroga le iscrizioni se il preavviso minimo non e piu rispettato', async () => {
    const tooSoon = new Date(Date.now() + 2 * 3_600_000).toISOString();

    await broadcastFreedSlot(BUSINESS, { serviceName: 'Taglio', startTime: tooSoon });

    expect(mockListSubscriptionsForAllClientsOfBusiness).not.toHaveBeenCalled();
    expect(mockSendNotification).not.toHaveBeenCalled();
  });

  it('non invia nulla se nessun cliente ha le notifiche attive', async () => {
    mockListSubscriptionsForAllClientsOfBusiness.mockResolvedValue([]);
    const farEnough = new Date(Date.now() + 48 * 3_600_000).toISOString();

    await broadcastFreedSlot(BUSINESS, { serviceName: 'Taglio', startTime: farEnough });

    expect(mockSendNotification).not.toHaveBeenCalled();
  });

  it('avvisa ogni cliente con le notifiche attive, con un link al giorno liberato', async () => {
    mockListSubscriptionsForAllClientsOfBusiness.mockResolvedValue([
      SUBSCRIPTION,
      { endpoint: 'https://push.example.com/def', p256dh: 'p2', auth: 'a2' },
    ]);
    mockSendNotification.mockResolvedValue(undefined);
    const farEnough = new Date(Date.now() + 48 * 3_600_000).toISOString();

    await broadcastFreedSlot(BUSINESS, { serviceName: 'Taglio', startTime: farEnough });

    expect(mockListSubscriptionsForAllClientsOfBusiness).toHaveBeenCalledWith('biz-1');
    expect(mockSendNotification).toHaveBeenCalledTimes(2);
    const [, payload] = mockSendNotification.mock.calls[0];
    const sent = JSON.parse(payload);
    expect(sent.title).toMatch(/liberato/i);
    expect(sent.body).toContain('Taglio');
    expect(sent.url).toBe(`/account/prenota?giorno=${toDayKey(new Date(farEnough), BUSINESS.timezone)}`);
  });
});
