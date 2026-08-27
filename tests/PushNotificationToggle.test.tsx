/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import PushNotificationToggle from '@/app/components/PushNotificationToggle';

// Il componente e' ora condiviso tra dashboard admin e area cliente
// (vedi il commento in cima al file sorgente): riceve le Server Action
// come prop invece di importarle direttamente, cosi' questi test restano
// validi a prescindere da quale delle due lo usa davvero.
const mockSubscribeToPushAction = jest.fn();
const mockUnsubscribeFromPushAction = jest.fn();

const ORIGINAL_ENV = { ...process.env };

function installServiceWorkerMocks({
  existingSubscriptionEndpoint = null as string | null,
  newSubscriptionEndpoint = 'https://push.example.com/new',
} = {}) {
  const mockUnsubscribe = jest.fn().mockResolvedValue(undefined);
  const existing = existingSubscriptionEndpoint
    ? { endpoint: existingSubscriptionEndpoint, unsubscribe: mockUnsubscribe, toJSON: () => ({}) }
    : null;

  const newSubscription = {
    endpoint: newSubscriptionEndpoint,
    toJSON: () => ({ endpoint: newSubscriptionEndpoint, keys: { p256dh: 'p', auth: 'a' } }),
  };

  const mockGetSubscription = jest.fn().mockResolvedValue(existing);
  const mockSubscribe = jest.fn().mockResolvedValue(newSubscription);
  const registration = {
    pushManager: { getSubscription: mockGetSubscription, subscribe: mockSubscribe },
  };

  Object.defineProperty(window.navigator, 'serviceWorker', {
    value: {
      getRegistration: jest.fn().mockResolvedValue(registration),
      register: jest.fn().mockResolvedValue(registration),
      ready: Promise.resolve(registration),
    },
    configurable: true,
  });
  Object.defineProperty(window, 'PushManager', { value: function PushManager() {}, configurable: true });

  return { mockGetSubscription, mockSubscribe, mockUnsubscribe };
}

function installNotificationMock(permission: NotificationPermission = 'default') {
  const mockRequestPermission = jest.fn().mockResolvedValue('granted');
  (window as unknown as { Notification: unknown }).Notification = {
    permission,
    requestPermission: mockRequestPermission,
  };
  (global as unknown as { Notification: unknown }).Notification = (window as unknown as { Notification: unknown })
    .Notification;
  return { mockRequestPermission };
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'BJzaGegynfsolgB6Od2-R_H71HRiwXpfZRTFWbygh00tN-3kWS3s31VN0MRnvBMOv2vo5g_7SRrvjYuV9a6Xy1M';
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe('PushNotificationToggle', () => {
  it('non renderizza nulla se il browser non supporta le notifiche push', async () => {
    Object.defineProperty(window.navigator, 'serviceWorker', { value: undefined, configurable: true });
    Object.defineProperty(window, 'PushManager', { value: undefined, configurable: true });

    const { container } = render(<PushNotificationToggle subscribeAction={mockSubscribeToPushAction} unsubscribeAction={mockUnsubscribeFromPushAction} />);

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('mostra un messaggio se il permesso e gia stato negato dal browser', async () => {
    installServiceWorkerMocks();
    installNotificationMock('denied');

    render(<PushNotificationToggle subscribeAction={mockSubscribeToPushAction} unsubscribeAction={mockUnsubscribeFromPushAction} />);

    expect(await screen.findByText(/bloccate dal browser/i)).toBeInTheDocument();
  });

  it('mostra il bottone "Attiva" se supportato e non ancora iscritto', async () => {
    installServiceWorkerMocks();
    installNotificationMock('default');

    render(<PushNotificationToggle subscribeAction={mockSubscribeToPushAction} unsubscribeAction={mockUnsubscribeFromPushAction} />);

    expect(await screen.findByRole('button', { name: /attiva notifiche/i })).toBeInTheDocument();
  });

  it('mostra "Notifiche attive" se e gia iscritto su questo dispositivo al mount', async () => {
    installServiceWorkerMocks({ existingSubscriptionEndpoint: 'https://push.example.com/old' });
    installNotificationMock('granted');

    render(<PushNotificationToggle subscribeAction={mockSubscribeToPushAction} unsubscribeAction={mockUnsubscribeFromPushAction} />);

    expect(await screen.findByText(/notifiche attive/i)).toBeInTheDocument();
  });

  it('bug corretto: permesso gia concesso ma iscrizione persa si riattiva da sola al mount, senza aspettare un click', async () => {
    // Caso reale segnalato: il browser fa scadere/ruota l'iscrizione in
    // background (es. dopo molto tempo senza aprire la PWA), pur senza
    // che il permesso venga mai revocato — prima di questo fix il
    // professionista si ritrovava a dover premere di nuovo "Attiva
    // notifiche" ogni volta.
    const { mockSubscribe } = installServiceWorkerMocks({
      existingSubscriptionEndpoint: null,
      newSubscriptionEndpoint: 'https://push.example.com/riattivata',
    });
    const { mockRequestPermission } = installNotificationMock('granted');
    mockSubscribeToPushAction.mockResolvedValue({ success: true });

    render(<PushNotificationToggle subscribeAction={mockSubscribeToPushAction} unsubscribeAction={mockUnsubscribeFromPushAction} />);

    await waitFor(() => expect(screen.getByText(/notifiche attive/i)).toBeInTheDocument());
    expect(mockRequestPermission).toHaveBeenCalled();
    expect(mockSubscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(mockSubscribeToPushAction).toHaveBeenCalledWith({
      endpoint: 'https://push.example.com/riattivata',
      keys: { p256dh: 'p', auth: 'a' },
    });
  });

  it('al tocco su "Attiva" chiede il permesso, si iscrive e chiama subscribeToPushAction', async () => {
    const { mockSubscribe } = installServiceWorkerMocks({ newSubscriptionEndpoint: 'https://push.example.com/new' });
    const { mockRequestPermission } = installNotificationMock('default');
    mockSubscribeToPushAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();

    render(<PushNotificationToggle subscribeAction={mockSubscribeToPushAction} unsubscribeAction={mockUnsubscribeFromPushAction} />);
    await user.click(await screen.findByRole('button', { name: /attiva notifiche/i }));

    await waitFor(() => expect(screen.getByText(/notifiche attive/i)).toBeInTheDocument());
    expect(mockRequestPermission).toHaveBeenCalled();
    expect(mockSubscribe).toHaveBeenCalledWith(
      expect.objectContaining({ userVisibleOnly: true })
    );
    expect(mockSubscribeToPushAction).toHaveBeenCalledWith({
      endpoint: 'https://push.example.com/new',
      keys: { p256dh: 'p', auth: 'a' },
    });
  });

  it('bug da prevenire: se il server rifiuta la subscription, mostra l-errore invece di dire comunque "attive"', async () => {
    installServiceWorkerMocks();
    installNotificationMock('default');
    mockSubscribeToPushAction.mockResolvedValue({ success: false, error: 'Iscrizione non valida.' });
    const user = userEvent.setup();

    render(<PushNotificationToggle subscribeAction={mockSubscribeToPushAction} unsubscribeAction={mockUnsubscribeFromPushAction} />);
    await user.click(await screen.findByRole('button', { name: /attiva notifiche/i }));

    expect(await screen.findByText('Iscrizione non valida.')).toBeInTheDocument();
    expect(screen.queryByText(/notifiche attive/i)).not.toBeInTheDocument();
  });

  it('al tocco su "Disattiva" annulla la iscrizione e chiama unsubscribeFromPushAction', async () => {
    const { mockUnsubscribe } = installServiceWorkerMocks({
      existingSubscriptionEndpoint: 'https://push.example.com/old',
    });
    installNotificationMock('granted');
    mockUnsubscribeFromPushAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();

    render(<PushNotificationToggle subscribeAction={mockSubscribeToPushAction} unsubscribeAction={mockUnsubscribeFromPushAction} />);
    await user.click(await screen.findByRole('button', { name: /disattiva/i }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /attiva notifiche/i })).toBeInTheDocument()
    );
    expect(mockUnsubscribe).toHaveBeenCalled();
    expect(mockUnsubscribeFromPushAction).toHaveBeenCalledWith('https://push.example.com/old');
  });
});
