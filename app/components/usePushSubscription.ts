'use client';

import { useEffect, useState } from 'react';
import type { ActionResult } from '@/app/actions';

export type PushSubscriptionStatus =
  | 'checking'
  | 'unsupported'
  | 'subscribed'
  | 'unsubscribed'
  | 'denied'
  | 'busy'
  | 'error';

// Boilerplate standard del Push API: applicationServerKey vuole un
// Uint8Array, non la stringa base64url che arriva dalla env var —
// nessuna libreria per questo, e' una manciata di righe stabili.
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Stato e logica di un'iscrizione push su questo dispositivo, estratti da
 * `PushNotificationToggle` perche' un secondo componente (`FreedSlotAlertCard`,
 * Home cliente) ha bisogno della stessa identica iscrizione — solo con una
 * presentazione diversa. Un solo posto dove vive il boilerplate del Push
 * API, mai duplicato tra i due.
 */
export function usePushSubscription(
  subscribeAction: (subscriptionJson: unknown) => Promise<ActionResult>,
  unsubscribeAction: (endpoint: string) => Promise<ActionResult>
) {
  const [status, setStatus] = useState<PushSubscriptionStatus>('checking');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || typeof window.PushManager === 'undefined') {
      setStatus('unsupported');
      return;
    }
    if (Notification.permission === 'denied') {
      setStatus('denied');
      return;
    }

    navigator.serviceWorker.getRegistration().then(async (registration) => {
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        setStatus('subscribed');
        return;
      }
      // Bug reale segnalato: il permesso del browser resta concesso, ma
      // l'iscrizione stessa puo' andare perduta da sola (il browser la fa
      // scadere o la ruota in background, es. dopo molto tempo senza
      // aprire la PWA) — il professionista si ritrovava a dover premere
      // di nuovo "Attiva notifiche" anche senza aver mai revocato nulla.
      // Se il permesso c'e' gia', la richiesta piu' sotto si risolve
      // subito senza mostrare popup: possiamo riattivarla da soli, senza
      // aspettare un nuovo click.
      if (Notification.permission === 'granted') {
        await subscribe();
        return;
      }
      setStatus('unsubscribed');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function subscribe() {
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!publicKey) {
      setStatus('error');
      setError('Notifiche non configurate su questo ambiente.');
      return;
    }

    setStatus('busy');
    setError(null);

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setStatus('denied');
        return;
      }

      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });

      const result = await subscribeAction(subscription.toJSON());
      if (!result.success) {
        setStatus('error');
        setError(result.error);
        return;
      }
      setStatus('subscribed');
    } catch {
      setStatus('error');
      setError('Non sono riuscito ad attivare le notifiche, riprova.');
    }
  }

  async function unsubscribe() {
    setStatus('busy');
    setError(null);

    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await subscription.unsubscribe();
        await unsubscribeAction(subscription.endpoint);
      }
      setStatus('unsubscribed');
    } catch {
      setStatus('error');
      setError('Non sono riuscito a disattivare le notifiche, riprova.');
    }
  }

  return { status, error, subscribe, unsubscribe };
}
