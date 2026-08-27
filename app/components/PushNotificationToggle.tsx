'use client';

import { useEffect, useState } from 'react';
import type { ActionResult } from '@/app/actions';

type Status = 'checking' | 'unsupported' | 'subscribed' | 'unsubscribed' | 'denied' | 'busy' | 'error';

interface PushNotificationToggleProps {
  // Chi chiama decide QUALE iscrizione salvare (professionista o
  // cliente specifico): questo componente non lo sa e non deve saperlo,
  // resta identico nei due usi — solo le Server Action passate cambiano
  // (app/actions.ts per la dashboard admin, app/account/actions.ts per
  // l'area cliente, entrambe sulla stessa tabella push_subscriptions).
  subscribeAction: (subscriptionJson: unknown) => Promise<ActionResult>;
  unsubscribeAction: (endpoint: string) => Promise<ActionResult>;
}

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
 * Notifiche push sul dispositivo dove e' installata la PWA (o anche solo
 * aperto il sito, il Push API non richiede l'installazione) — funzionano
 * anche se l'app non e' aperta in quel momento. Ogni dispositivo ha la
 * sua iscrizione: attivarle su un telefono non le attiva automaticamente
 * su un altro. Componente condiviso tra dashboard admin (avvisi al
 * professionista) e area cliente (promemoria appuntamento): identico in
 * entrambi, cambiano solo le Server Action ricevute come prop.
 */
export default function PushNotificationToggle({
  subscribeAction,
  unsubscribeAction,
}: PushNotificationToggleProps) {
  const [status, setStatus] = useState<Status>('checking');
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
        await handleSubscribe();
        return;
      }
      setStatus('unsubscribed');
    });
  }, []);

  async function handleSubscribe() {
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

  async function handleUnsubscribe() {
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

  if (status === 'checking' || status === 'unsupported') return null;

  if (status === 'denied') {
    return (
      <p className="text-sm text-ink/60">
        Le notifiche sono bloccate dal browser: sbloccale dalle impostazioni del sito per attivarle.
      </p>
    );
  }

  if (status === 'subscribed') {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-moss">Notifiche attive su questo dispositivo</span>
        <button
          type="button"
          onClick={handleUnsubscribe}
          className="text-sm text-ink/50 underline hover:text-ink/70"
        >
          Disattiva
        </button>
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleSubscribe}
        disabled={status === 'busy'}
        className="rounded-lg border border-hairline bg-paper px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-hairline/40 disabled:opacity-50"
      >
        {status === 'busy' ? 'Attivo…' : 'Attiva notifiche su questo dispositivo'}
      </button>
      {error && <p className="mt-2 text-sm text-brick">{error}</p>}
    </div>
  );
}
