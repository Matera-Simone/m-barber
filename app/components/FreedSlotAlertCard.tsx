'use client';

import type { ActionResult } from '@/app/actions';
import { usePushSubscription } from './usePushSubscription';

interface FreedSlotAlertCardProps {
  subscribeAction: (subscriptionJson: unknown) => Promise<ActionResult>;
  unsubscribeAction: (endpoint: string) => Promise<ActionResult>;
}

/**
 * Card nella Home cliente per attivare la notifica broadcast "si e'
 * liberato un posto" (vedi broadcastFreedSlot in lib/webPush.ts).
 * Stessa identica iscrizione push di PushNotificationToggle (area
 * "Notifiche" nel profilo, usata anche per i promemoria appuntamento) —
 * non una seconda coda separata: chi la attiva qui la vede attiva anche
 * nel profilo, e viceversa. Solo una presentazione diversa, pensata per
 * essere trovata nel momento giusto (in Home, non solo nel profilo).
 */
export default function FreedSlotAlertCard({ subscribeAction, unsubscribeAction }: FreedSlotAlertCardProps) {
  const { status, error, subscribe } = usePushSubscription(subscribeAction, unsubscribeAction);

  if (status === 'checking' || status === 'unsupported') return null;

  return (
    <section className="mt-8 animate-fade-slide-in [animation-delay:120ms]">
      <div className="rounded-2xl border border-hairline bg-surface p-5">
        <p className="font-heading text-lg text-ink">Si libera un posto?</p>

        {status === 'subscribed' ? (
          <p className="mt-1 text-sm text-moss">
            Ti avviseremo quando si libera il primo posto disponibile.
          </p>
        ) : status === 'denied' ? (
          <p className="mt-1 text-sm text-ink/60">
            Le notifiche sono bloccate dal browser: sbloccale dalle impostazioni del sito per attivarle.
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm text-ink/60">
              Mettiti in coda: ti avviseremo con una notifica appena si libera un orario, cosi'
              puoi prenotarlo prima degli altri.
            </p>
            <button
              type="button"
              onClick={subscribe}
              disabled={status === 'busy'}
              className="mt-3 rounded-lg bg-acid px-4 py-2.5 text-sm font-medium text-black transition-colors hover:bg-acid-hover active:bg-acid-hover disabled:opacity-50"
            >
              {status === 'busy' ? 'Attivo…' : 'Mettimi in coda'}
            </button>
            {error && <p className="mt-2 text-sm text-brick">{error}</p>}
          </>
        )}
      </div>
    </section>
  );
}
