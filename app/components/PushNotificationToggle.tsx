'use client';

import type { ActionResult } from '@/app/actions';
import { usePushSubscription } from './usePushSubscription';

interface PushNotificationToggleProps {
  // Chi chiama decide QUALE iscrizione salvare (professionista o
  // cliente specifico): questo componente non lo sa e non deve saperlo,
  // resta identico nei due usi — solo le Server Action passate cambiano
  // (app/actions.ts per la dashboard admin, app/account/actions.ts per
  // l'area cliente, entrambe sulla stessa tabella push_subscriptions).
  subscribeAction: (subscriptionJson: unknown) => Promise<ActionResult>;
  unsubscribeAction: (endpoint: string) => Promise<ActionResult>;
}

/**
 * Notifiche push sul dispositivo dove e' installata la PWA (o anche solo
 * aperto il sito, il Push API non richiede l'installazione) — funzionano
 * anche se l'app non e' aperta in quel momento. Ogni dispositivo ha la
 * sua iscrizione: attivarle su un telefono non le attiva automaticamente
 * su un altro. Componente condiviso tra dashboard admin (avvisi al
 * professionista) e area cliente (promemoria appuntamento): identico in
 * entrambi, cambiano solo le Server Action ricevute come prop. Stato e
 * logica dell'iscrizione vivono in usePushSubscription, condiviso anche
 * con FreedSlotAlertCard (Home cliente) — stessa iscrizione, presentazione
 * diversa.
 */
export default function PushNotificationToggle({
  subscribeAction,
  unsubscribeAction,
}: PushNotificationToggleProps) {
  const { status, error, subscribe, unsubscribe } = usePushSubscription(subscribeAction, unsubscribeAction);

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
          onClick={unsubscribe}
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
        onClick={subscribe}
        disabled={status === 'busy'}
        className="rounded-lg border border-hairline bg-paper px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-hairline/40 disabled:opacity-50"
      >
        {status === 'busy' ? 'Attivo…' : 'Attiva notifiche su questo dispositivo'}
      </button>
      {error && <p className="mt-2 text-sm text-brick">{error}</p>}
    </div>
  );
}
