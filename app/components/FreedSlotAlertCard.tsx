'use client';

import { useState } from 'react';
import type { ActionResult } from '@/app/actions';
import { usePushSubscription } from './usePushSubscription';

interface FreedSlotAlertCardProps {
  subscribeAction: (subscriptionJson: unknown) => Promise<ActionResult>;
  unsubscribeAction: (endpoint: string) => Promise<ActionResult>;
  setAlertsAction: (enabled: boolean) => Promise<ActionResult>;
  initialAlertsEnabled: boolean;
}

/**
 * Card nella Home cliente per attivare la notifica broadcast "si e'
 * liberato un posto" (vedi broadcastFreedSlot in lib/webPush.ts).
 * Stessa identica iscrizione push di PushNotificationToggle (area
 * "Notifiche" nel profilo, usata anche per i promemoria appuntamento) —
 * non una seconda coda separata: chi la attiva qui la vede attiva anche
 * nel profilo, e viceversa. Solo una presentazione diversa, pensata per
 * essere trovata nel momento giusto (in Home, non solo nel profilo).
 *
 * "Non avvisarmi più" non tocca l'iscrizione push (spegnerebbe anche i
 * promemoria, e usePushSubscription la riattiverebbe comunque da solo al
 * caricamento successivo): cambia solo la preferenza sul cliente
 * (clients.freed_slot_alerts), letta da broadcastFreedSlot. Richiesto dal
 * professionista: una volta in coda, gli avvisi arrivavano per sempre,
 * senza nessun modo di fermarli.
 */
export default function FreedSlotAlertCard({
  subscribeAction,
  unsubscribeAction,
  setAlertsAction,
  initialAlertsEnabled,
}: FreedSlotAlertCardProps) {
  const { status, error, subscribe } = usePushSubscription(subscribeAction, unsubscribeAction);
  const [alertsEnabled, setAlertsEnabled] = useState(initialAlertsEnabled);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (status === 'checking' || status === 'unsupported') return null;

  async function saveAlerts(enabled: boolean): Promise<boolean> {
    setIsSaving(true);
    setSaveError(null);
    const result = await setAlertsAction(enabled);
    setIsSaving(false);
    if (!result.success) {
      setSaveError(result.error);
      return false;
    }
    setAlertsEnabled(enabled);
    return true;
  }

  async function joinQueue() {
    if (status !== 'subscribed') {
      await subscribe();
    }
    if (!alertsEnabled) {
      await saveAlerts(true);
    }
  }

  const inQueue = status === 'subscribed' && alertsEnabled;
  const isBusy = status === 'busy' || isSaving;

  return (
    <section className="mt-8 animate-fade-slide-in [animation-delay:120ms]">
      <div className="rounded-2xl border border-hairline bg-surface p-5">
        <p className="font-heading text-lg text-ink">Si libera un posto?</p>

        {inQueue ? (
          <>
            <p className="mt-1 text-sm text-moss">
              Ti avviseremo quando si libera il primo posto disponibile.
            </p>
            <button
              type="button"
              onClick={() => saveAlerts(false)}
              disabled={isBusy}
              className="mt-3 text-sm font-medium text-ink/60 underline-offset-2 transition-colors hover:text-ink hover:underline disabled:opacity-50"
            >
              {isSaving ? 'Salvo…' : 'Non avvisarmi più'}
            </button>
          </>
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
              onClick={joinQueue}
              disabled={isBusy}
              className="mt-3 rounded-lg bg-acid px-4 py-2.5 text-sm font-medium text-black transition-colors hover:bg-acid-hover active:bg-acid-hover disabled:opacity-50"
            >
              {isBusy ? 'Attivo…' : 'Mettimi in coda'}
            </button>
          </>
        )}
        {error && <p className="mt-2 text-sm text-brick">{error}</p>}
        {saveError && <p className="mt-2 text-sm text-brick">{saveError}</p>}
      </div>
    </section>
  );
}
