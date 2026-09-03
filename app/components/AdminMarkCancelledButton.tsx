'use client';

import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { markAppointmentCancelledAction } from '@/app/actions';

type Status = 'idle' | 'confirming' | 'busy' | 'error';

/**
 * Non cancella nulla su Calendar: qui il professionista conferma di aver
 * gia' cancellato l'evento direttamente su Google Calendar, e questo
 * bottone corregge solo il bookkeeping su Supabase (vedi il commento su
 * markAppointmentCancelledAction in app/actions.ts). Per questo il testo
 * di conferma chiede esplicitamente "gia' cancellato su Calendar?"
 * invece di "confermi?" — non deve sembrare che il tocco cancelli
 * davvero qualcosa di ancora valido. Nessun router.refresh(): la riga
 * aggiornata arriva da sola tramite la stessa sottoscrizione Realtime
 * di RecentAppointments.
 */
interface AdminMarkCancelledButtonProps {
  appointmentId: string;
  phoneNumber: string;
  clientName: string | null;
  serviceName: string;
  startTime: string;
}

export default function AdminMarkCancelledButton({
  appointmentId,
  phoneNumber,
  clientName,
  serviceName,
  startTime,
}: AdminMarkCancelledButtonProps) {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setStatus('busy');
    setError(null);

    const result = await markAppointmentCancelledAction(appointmentId, {
      phoneNumber,
      clientName,
      serviceName,
      startTime,
    });
    if (!result.success) {
      setStatus('error');
      setError(result.error);
      return;
    }
    setStatus('idle');
  }

  if (status === 'confirming' || status === 'busy') {
    return (
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
        <span className="min-w-0 text-right text-xs text-ink/60">Già cancellato su Calendar?</span>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={status === 'busy'}
          aria-label="Confermo, correggi la prenotazione"
          className="flex-shrink-0 rounded-full bg-brick px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-brick-hover active:bg-brick-hover disabled:opacity-50"
        >
          {status === 'busy' ? '...' : 'Sì'}
        </button>
        <button
          type="button"
          onClick={() => setStatus('idle')}
          disabled={status === 'busy'}
          aria-label="Annulla"
          className="flex-shrink-0 rounded-full border border-hairline px-4 py-2.5 text-xs text-ink/60 transition-colors hover:bg-hairline/40 active:bg-hairline/40 disabled:opacity-50"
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
        aria-label="Segna come cancellata"
        className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-ink/30 transition-colors hover:bg-hairline/40 hover:text-ink/70 active:bg-hairline/40"
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>
      {error && <p className="mt-1 max-w-[10rem] text-right text-xs text-brick">{error}</p>}
    </div>
  );
}
