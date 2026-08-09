'use client';

import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { cancelClientAppointmentAction } from '@/app/account/actions';

type Status = 'idle' | 'confirming' | 'busy' | 'error';

/**
 * Cancellazione vera (Calendar + Supabase), non solo un ripensamento
 * locale: per questo il tocco sul cestino non cancella subito, chiede
 * prima una conferma esplicita inline (principio 4 di CLAUDE.md, la
 * stessa disciplina del "proponi e aspetta un si" gia' applicata
 * ovunque nel progetto, qui senza una conversazione a fare da tramite).
 * router.refresh() dopo il successo, non uno stato locale che rimuove la
 * riga a mano: la pagina e' un Server Component, la fonte di verita'
 * resta sempre quello che c'e' davvero su Supabase.
 */
export default function AppointmentCancelButton({ appointmentId }: { appointmentId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setStatus('busy');
    setError(null);

    const result = await cancelClientAppointmentAction(appointmentId);
    if (!result.success) {
      setStatus('error');
      setError(result.error);
      return;
    }
    router.refresh();
  }

  if (status === 'confirming' || status === 'busy') {
    return (
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
        <span className="min-w-0 text-xs text-ink/60">Confermi?</span>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={status === 'busy'}
          aria-label="Confermo la cancellazione"
          className="flex-shrink-0 rounded-full bg-brick px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-brick-hover disabled:opacity-50"
        >
          {status === 'busy' ? '...' : 'Sì'}
        </button>
        <button
          type="button"
          onClick={() => setStatus('idle')}
          disabled={status === 'busy'}
          aria-label="Annulla, non cancellare"
          className="flex-shrink-0 rounded-full border border-hairline px-3 py-2 text-xs text-ink/60 transition-colors hover:bg-hairline/40 disabled:opacity-50"
        >
          No
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-shrink-0 flex-col items-end">
      <button
        type="button"
        onClick={() => setStatus('confirming')}
        aria-label="Cancella prenotazione"
        className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-ink/40 transition-colors hover:bg-brick/10 hover:text-brick"
      >
        <Trash2 className="h-[18px] w-[18px]" />
      </button>
      {error && <p className="mt-1 max-w-[10rem] text-right text-xs text-brick">{error}</p>}
    </div>
  );
}
