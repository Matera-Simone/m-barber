'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { deleteClientAccountAction } from '@/app/account/actions';

type Status = 'idle' | 'confirming' | 'busy' | 'error';

/**
 * Cancellazione account vera (Calendar + tutti i dati Supabase
 * collegati), irreversibile: a differenza della conferma inline di
 * AppointmentCancelButton, qui serve una vera modale — la posta in gioco
 * e' molto piu' alta di una singola prenotazione, va spiegata per intero
 * prima di chiedere conferma (principio 4 di CLAUDE.md).
 */
export default function DeleteAccountButton() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setStatus('busy');
    setError(null);

    const result = await deleteClientAccountAction();
    if (!result.success) {
      setStatus('error');
      setError(result.error);
      return;
    }
    // L'account non esiste piu': la dashboard cliente non ha piu' senso,
    // torna al login (dove la sessione, gia' rimossa lato server, non
    // farebbe comunque passare oltre).
    router.push('/account/login');
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setStatus('confirming')}
        className="text-sm font-medium text-brick underline-offset-2 hover:underline"
      >
        Elimina il mio account
      </button>

      {(status === 'confirming' || status === 'busy' || status === 'error') && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div
            onClick={() => status !== 'busy' && setStatus('idle')}
            aria-hidden="true"
            className="absolute inset-0 bg-black/70"
          />
          <div className="relative w-full max-w-sm rounded-xl border border-hairline bg-surface p-5">
            <h2 className="font-heading text-lg text-ink">Eliminare il tuo account?</h2>
            <p className="mt-2 text-sm text-ink/70">
              Verranno eliminati per sempre il tuo profilo, lo storico delle prenotazioni e la
              cronologia delle conversazioni. Eventuali prenotazioni ancora attive verranno
              cancellate anche sul calendario del salone. Questa azione non si può annullare.
            </p>

            {error && <p className="mt-3 text-sm text-brick">{error}</p>}

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setStatus('idle')}
                disabled={status === 'busy'}
                className="flex-1 rounded-lg border border-hairline px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-hairline/40 disabled:opacity-50"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={status === 'busy'}
                className="flex-1 rounded-lg bg-brick px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brick-hover disabled:opacity-50"
              >
                {status === 'busy' ? 'Elimino...' : 'Sì, elimina definitivamente'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
