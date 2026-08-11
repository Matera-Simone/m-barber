'use client';

import { useEffect, useRef, useState } from 'react';
import AdminMarkCancelledButton from '@/app/components/AdminMarkCancelledButton';
import { formatLocalDateTime } from '@/lib/dateFormat';
import {
  RECENT_APPOINTMENTS_COLUMNS,
  RECENT_APPOINTMENTS_LIMIT,
  mapRecentAppointmentRow,
  type RecentAppointmentItem,
} from '@/lib/recentAppointments';
import { getSupabaseBrowserClient } from '@/lib/supabaseBrowser';

// Finestra per il puntino ambra e per il contatore "nuove": ricalcolata ad
// ogni aggiornamento dai dati stessi, nessuno stato "visto" separato da
// gestire — la scelta piu' semplice tra quelle lasciate a discrezione.
const RECENT_WINDOW_MS = 12 * 60 * 60_000;
// Deve combaciare con la durata delle animazioni 'row-enter'/'row-exit' in
// tailwind.config.ts: e' il tempo per cui una riga resta marcata "in
// ingresso"/"in uscita" prima che lo stato reale (aggiunta o rimossa)
// venga applicato.
const ENTER_ANIMATION_MS = 1_800;
const EXIT_ANIMATION_MS = 1_800;

function mostRecentTouch(item: RecentAppointmentItem): number {
  return Math.max(new Date(item.createdAt).getTime(), new Date(item.updatedAt).getTime());
}

function isRecent(item: RecentAppointmentItem): boolean {
  return Date.now() - mostRecentTouch(item) < RECENT_WINDOW_MS;
}

async function fetchRecent(
  supabase: ReturnType<typeof getSupabaseBrowserClient>,
  businessId: string
): Promise<RecentAppointmentItem[] | null> {
  const { data, error } = await supabase
    .from('appointments')
    .select(RECENT_APPOINTMENTS_COLUMNS)
    .eq('business_id', businessId)
    .order('updated_at', { ascending: false })
    .limit(RECENT_APPOINTMENTS_LIMIT);

  if (error) {
    console.error('Errore nel ricaricare le prenotazioni recenti:', error);
    return null;
  }
  return (data ?? []).map(mapRecentAppointmentRow);
}

/**
 * Riquadro "vivo" della sezione Agenda: non e' un'agenda completa (quella
 * resta solo su Google Calendar, vedi CLAUDE.md), solo un flusso minimale
 * delle ultime RECENT_APPOINTMENTS_LIMIT righe toccate (create, spostate o
 * cancellate). Deliberatamente NON un timer che chiede periodicamente
 * "c'e' niente di nuovo?" (prima versione, bug riprodotto piu' volte in
 * sviluppo: il fetch riusciva sempre, ma l'aggiornamento non si vedeva mai
 * senza un refresh manuale, causa non isolata con certezza): qui e'
 * Supabase Realtime che avvisa via websocket quando la tabella
 * appointments cambia, e solo a quel punto si ricarica la cima della
 * lista — push, non polling.
 * initialItems arriva dal render server-side (stessa query, service role):
 * il primo render e' identico a quello che il refetch avrebbe restituito
 * comunque, zero sfarfallio iniziale.
 * Le righe cancellate restano visibili (nessun filtro per status, vedi
 * lib/appointments.ts): questo riquadro e' "cosa e' appena successo", non
 * un'agenda di sole prenotazioni valide — una cancellazione fatta dal
 * cliente via /account deve restare visibile qui anche se il
 * professionista non era davanti alla dashboard nel momento esatto (la
 * notifica push e' il canale immediato, questo e' il fallback
 * persistente). Il cestino su una riga confermata NON cancella nulla su
 * Calendar: serve solo per correggere Supabase quando il professionista
 * ha gia' cancellato l'evento direttamente su Calendar (vedi
 * AdminMarkCancelledButton).
 */
export default function RecentAppointments({
  initialItems,
  timezone,
  businessId,
}: {
  initialItems: RecentAppointmentItem[];
  timezone: string;
  businessId: string;
}) {
  const [items, setItems] = useState(initialItems);
  const [enteringIds, setEnteringIds] = useState<Set<string>>(new Set());
  const [exitingIds, setExitingIds] = useState<Set<string>>(new Set());
  // Ref, non stato: serve solo a confrontare gli aggiornamenti tra loro,
  // non deve ridisegnare nulla da sola.
  const seenIds = useRef(new Set(initialItems.map((item) => item.id)));

  useEffect(() => {
    let cancelled = false;
    let channel: ReturnType<ReturnType<typeof getSupabaseBrowserClient>['channel']> | null = null;
    const supabase = getSupabaseBrowserClient();

    async function refresh() {
      const fresh = await fetchRecent(supabase, businessId);
      if (!fresh || cancelled) return;

      const newlyArrived = fresh.filter((item) => !seenIds.current.has(item.id));
      newlyArrived.forEach((item) => seenIds.current.add(item.id));

      if (newlyArrived.length > 0) {
        setEnteringIds((prev) => {
          const next = new Set(prev);
          newlyArrived.forEach((item) => next.add(item.id));
          return next;
        });
        setTimeout(() => {
          if (cancelled) return;
          setEnteringIds((prev) => {
            const next = new Set(prev);
            newlyArrived.forEach((item) => next.delete(item.id));
            return next;
          });
        }, ENTER_ANIMATION_MS);
      }

      setItems(fresh);
    }

    async function subscribe() {
      // Il join a un canale Realtime autorizza i postgres_changes con il
      // token presente in QUEL momento — impostarlo dopo non riautorizza
      // retroattivamente un canale gia' unito. La sessione arriva dai
      // cookie in modo asincrono: bisogna aspettarla ed impostarla sul
      // client Realtime PRIMA di sottoscrivere, non lasciare che
      // l'aggiornamento automatico dell'auth di supabase-js arrivi dopo.
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session) {
        supabase.realtime.setAuth(data.session.access_token);
      }

      channel = supabase
        .channel(`appointments-changes-${businessId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'appointments', filter: `business_id=eq.${businessId}` },
          (payload) => {
            // Una DELETE ha gia' l'id di cosa e' stato tolto (payload.old,
            // completo solo grazie a REPLICA IDENTITY FULL sulla tabella —
            // di default Postgres includerebbe solo l'id): si anima
            // l'uscita subito, il refetch autoritativo (che confermera' la
            // rimozione, e ripeschera' eventualmente una sesta riga in
            // classifica) arriva solo dopo che l'animazione e' visibile.
            if (payload.eventType === 'DELETE' && payload.old && 'id' in payload.old) {
              const removedId = payload.old.id as string;
              setExitingIds((prev) => new Set(prev).add(removedId));
              setTimeout(() => {
                if (cancelled) return;
                setExitingIds((prev) => {
                  const next = new Set(prev);
                  next.delete(removedId);
                  return next;
                });
                refresh();
              }, EXIT_ANIMATION_MS);
              return;
            }
            refresh();
          }
        )
        .subscribe();
    }

    subscribe();

    return () => {
      cancelled = true;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [businessId]);

  const recentCount = items.filter(isRecent).length;

  return (
    <div>
      <div className="flex items-center gap-2">
        <h2 id="agenda-heading" className="font-heading text-xl text-ink">
          Prossimi appuntamenti
        </h2>
        {recentCount > 0 && (
          <span className="rounded-full bg-rust/10 px-2 py-0.5 text-xs font-semibold text-rust">
            {recentCount} nuov{recentCount === 1 ? 'a' : 'e'}
          </span>
        )}
      </div>

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-ink/50">Nessuna prenotazione al momento.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {items.map((item) => {
            const isCancelled = item.status === 'cancelled';
            return (
              <li
                key={item.id}
                className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-hairline px-3 py-2 text-sm ${
                  isCancelled ? 'bg-brick/5' : ''
                } ${
                  exitingIds.has(item.id)
                    ? 'animate-row-exit'
                    : enteringIds.has(item.id)
                      ? 'animate-row-enter'
                      : ''
                }`}
              >
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  {!isCancelled && isRecent(item) && (
                    <span
                      className="h-2 w-2 flex-shrink-0 rounded-full bg-rust animate-pulse-dot"
                      aria-hidden="true"
                    />
                  )}
                  {isCancelled && (
                    <span className="h-2 w-2 flex-shrink-0 rounded-full bg-brick" aria-hidden="true" />
                  )}
                  <span
                    className={`min-w-0 truncate font-medium ${isCancelled ? 'text-ink/40 line-through' : 'text-ink'}`}
                  >
                    {item.clientName ?? item.phoneNumber}
                  </span>
                  <span className="flex-shrink-0 text-ink/50">· {item.serviceName}</span>
                  {isCancelled && (
                    <span className="flex-shrink-0 rounded-full bg-brick/10 px-2 py-0.5 text-xs font-semibold text-brick">
                      Cancellato
                    </span>
                  )}
                </span>
                <span className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                  <span className="text-ink/60">{formatLocalDateTime(item.startTime, timezone)}</span>
                  {!isCancelled && (
                    <AdminMarkCancelledButton
                      appointmentId={item.id}
                      phoneNumber={item.phoneNumber}
                      clientName={item.clientName}
                      serviceName={item.serviceName}
                      startTime={item.startTime}
                    />
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
