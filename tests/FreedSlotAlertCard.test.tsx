/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import FreedSlotAlertCard from '@/app/components/FreedSlotAlertCard';

// Stessa identica iscrizione di PushNotificationToggle (tests/PushNotificationToggle.test.tsx):
// qui i test si concentrano sulla presentazione diversa (copy, stato
// "subscribed"), non sul boilerplate del Push API gia' coperto li'.
const mockSubscribeAction = jest.fn();
const mockUnsubscribeAction = jest.fn();
const mockSetAlertsAction = jest.fn();

const ORIGINAL_ENV = { ...process.env };

function renderCard({ initialAlertsEnabled = true } = {}) {
  return render(
    <FreedSlotAlertCard
      subscribeAction={mockSubscribeAction}
      unsubscribeAction={mockUnsubscribeAction}
      setAlertsAction={mockSetAlertsAction}
      initialAlertsEnabled={initialAlertsEnabled}
    />
  );
}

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

describe('FreedSlotAlertCard', () => {
  it('non renderizza nulla se il browser non supporta le notifiche push', async () => {
    Object.defineProperty(window.navigator, 'serviceWorker', { value: undefined, configurable: true });
    Object.defineProperty(window, 'PushManager', { value: undefined, configurable: true });

    const { container } = renderCard();

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('mostra il bottone "Mettimi in coda" se non ancora iscritto', async () => {
    installServiceWorkerMocks();
    installNotificationMock('default');

    renderCard();

    expect(await screen.findByRole('button', { name: 'Mettimi in coda' })).toBeInTheDocument();
  });

  it('se le notifiche sono gia attive (es. attivate dal profilo), mostra subito la conferma invece del bottone', async () => {
    installServiceWorkerMocks({ existingSubscriptionEndpoint: 'https://push.example.com/old' });
    installNotificationMock('granted');

    renderCard();

    expect(await screen.findByText(/ti avviseremo quando si libera il primo posto disponibile/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mettimi in coda' })).not.toBeInTheDocument();
  });

  it('al tocco su "Mettimi in coda" chiede il permesso, si iscrive e mostra la conferma', async () => {
    const { mockSubscribe } = installServiceWorkerMocks({ newSubscriptionEndpoint: 'https://push.example.com/new' });
    const { mockRequestPermission } = installNotificationMock('default');
    mockSubscribeAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();

    renderCard();
    await user.click(await screen.findByRole('button', { name: 'Mettimi in coda' }));

    await waitFor(() =>
      expect(screen.getByText(/ti avviseremo quando si libera il primo posto disponibile/i)).toBeInTheDocument()
    );
    expect(mockRequestPermission).toHaveBeenCalled();
    expect(mockSubscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(mockSubscribeAction).toHaveBeenCalledWith({
      endpoint: 'https://push.example.com/new',
      keys: { p256dh: 'p', auth: 'a' },
    });
  });

  it('mostra un messaggio onesto se il permesso e gia stato negato dal browser', async () => {
    installServiceWorkerMocks();
    installNotificationMock('denied');

    renderCard();

    expect(await screen.findByText(/bloccate dal browser/i)).toBeInTheDocument();
  });

  it('se il server rifiuta la subscription, mostra l-errore invece di dire comunque che avviseremo', async () => {
    installServiceWorkerMocks();
    installNotificationMock('default');
    mockSubscribeAction.mockResolvedValue({ success: false, error: 'Iscrizione non valida.' });
    const user = userEvent.setup();

    renderCard();
    await user.click(await screen.findByRole('button', { name: 'Mettimi in coda' }));

    expect(await screen.findByText('Iscrizione non valida.')).toBeInTheDocument();
    expect(screen.queryByText(/ti avviseremo quando si libera/i)).not.toBeInTheDocument();
  });

  it('richiesta del professionista: "Non avvisarmi più" esce dalla coda senza toccare l-iscrizione push (serve ai promemoria)', async () => {
    const { mockUnsubscribe } = installServiceWorkerMocks({ existingSubscriptionEndpoint: 'https://push.example.com/old' });
    installNotificationMock('granted');
    mockSetAlertsAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();

    renderCard();
    await user.click(await screen.findByRole('button', { name: 'Non avvisarmi più' }));

    expect(await screen.findByRole('button', { name: 'Mettimi in coda' })).toBeInTheDocument();
    expect(mockSetAlertsAction).toHaveBeenCalledWith(false);
    expect(mockUnsubscribe).not.toHaveBeenCalled();
    expect(mockUnsubscribeAction).not.toHaveBeenCalled();
  });

  it('con notifiche attive ma coda disattivata, mostra "Mettimi in coda" e lo riattiva senza reiscriversi', async () => {
    const { mockSubscribe } = installServiceWorkerMocks({ existingSubscriptionEndpoint: 'https://push.example.com/old' });
    installNotificationMock('granted');
    mockSetAlertsAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();

    renderCard({ initialAlertsEnabled: false });
    await user.click(await screen.findByRole('button', { name: 'Mettimi in coda' }));

    expect(await screen.findByText(/ti avviseremo quando si libera/i)).toBeInTheDocument();
    expect(mockSetAlertsAction).toHaveBeenCalledWith(true);
    expect(mockSubscribe).not.toHaveBeenCalled();
  });

  it('se il salvataggio della scelta fallisce, resta in coda e mostra l-errore invece di fingere di aver disattivato', async () => {
    installServiceWorkerMocks({ existingSubscriptionEndpoint: 'https://push.example.com/old' });
    installNotificationMock('granted');
    mockSetAlertsAction.mockResolvedValue({ success: false, error: 'Non sono riuscito a salvare la scelta, riprova.' });
    const user = userEvent.setup();

    renderCard();
    await user.click(await screen.findByRole('button', { name: 'Non avvisarmi più' }));

    expect(await screen.findByText('Non sono riuscito a salvare la scelta, riprova.')).toBeInTheDocument();
    expect(screen.getByText(/ti avviseremo quando si libera/i)).toBeInTheDocument();
  });
});
