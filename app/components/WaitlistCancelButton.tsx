'use client';

import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { cancelWaitlistAction } from '@/app/account/prenota/actions';

type Status = 'idle' | 'busy' | 'error';

/**
 * Stesso principio di AppointmentCancelButton: router.refresh() dopo il
 * successo, non uno stato locale che rimuove la riga a mano — la pagina e'
 * un Server Component, la fonte di verita' resta sempre quello che c'e'
 * davvero su Supabase. Nessuna conferma inline a differenza della
 * cancellazione di un appuntamento: qui non si sta disdicendo nulla di
 * gia' prenotato, solo ritirando una richiesta di essere avvisati.
 */
export default function WaitlistCancelButton({ entryId }: { entryId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);

  async function handleCancel() {
    setStatus('busy');
    setError(null);

    const result = await cancelWaitlistAction(entryId);
    if (!result.success) {
      setStatus('error');
      setError(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-shrink-0 flex-col items-end">
      <button
        type="button"
        onClick={handleCancel}
        disabled={status === 'busy'}
        aria-label="Annulla richiesta in lista d'attesa"
        className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-ink/40 transition-colors hover:bg-brick/10 hover:text-brick disabled:opacity-50"
      >
        <X className="h-4 w-4" />
      </button>
      {error && <p className="mt-1 max-w-[10rem] text-right text-xs text-brick">{error}</p>}
    </div>
  );
}
