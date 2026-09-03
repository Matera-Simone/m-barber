'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import AdminMarkCancelledButton from '@/app/components/AdminMarkCancelledButton';
import { formatTimeOnly } from '@/lib/dateFormat';
import {
  RECENT_APPOINTMENTS_COLUMNS,
  mapRecentAppointmentRow,
  todayRangeIso,
  type RecentAppointmentItem,
} from '@/lib/recentAppointments';
import { findServiceByName } from '@/lib/recentServices';
import type { ServiceRecord } from '@/lib/services';
import { getSupabaseBrowserClient } from '@/lib/supabaseBrowser';
import {
  appointmentDurationMinutes,
  computeTodayKpis,
  findNextAppointment,
  formatMinutesUntil,
  formatWorkDuration,
  nowLineIndex,
} from '@/lib/todayDashboard';

// Finestra per la barra pulsante e per il contatore "nuove": ricalcolata
// ad ogni aggiornamento dai dati stessi, nessuno stato "visto" separato
// da gestire — la scelta piu' semplice tra quelle lasciate a discrezione.
const RECENT_WINDOW_MS = 12 * 60 * 60_000;
// Deve combaciare con la durata delle animazioni 'row-enter'/'row-exit' in
// tailwind.config.ts: e' il tempo per cui una riga resta marcata "in
// ingresso"/"in uscita" prima che lo stato reale (aggiunta o rimossa)
// venga applicato.
const ENTER_ANIMATION_MS = 1_800;
const EXIT_ANIMATION_MS = 1_800;
// Non serve un secondo di precisione per un countdown/una riga "adesso":
// un minuto e' piu' che sufficiente e costa quasi nulla in re-render.
const CLOCK_TICK_MS = 60_000;

function mostRecentTouch(item: RecentAppointmentItem): number {
  return Math.max(new Date(item.createdAt).getTime(), new Date(item.updatedAt).getTime());
}

function isRecent(item: RecentAppointmentItem): boolean {
  return Date.now() - mostRecentTouch(item) < RECENT_WINDOW_MS;
}

async function fetchRecent(
  supabase: ReturnType<typeof getSupabaseBrowserClient>,
  businessId: string,
  timezone: string
): Promise<RecentAppointmentItem[] | null> {
  const { startIso, endIso } = todayRangeIso(timezone);
  const { data, error } = await supabase
    .from('appointments')
    .select(RECENT_APPOINTMENTS_COLUMNS)
    .eq('business_id', businessId)
    .gte('start_time', startIso)
    .lt('start_time', endIso)
    .order('start_time', { ascending: true });

  if (error) {
    console.error('Errore nel ricaricare gli appuntamenti di oggi:', error);
    return null;
  }
  return (data ?? []).map(mapRecentAppointmentRow);
}

function servicePriceLabel(item: RecentAppointmentItem, services: ServiceRecord[]): string {
  const service = findServiceByName(services, item.serviceName);
  return service?.priceEuros != null ? ` · €${service.priceEuros}` : '';
}

function NowLine({ nowMs, timezone }: { nowMs: number; timezone: string }) {
  return (
    <li aria-hidden="true" className="flex items-center gap-3 py-1.5">
      <span className="w-[46px] flex-shrink-0 font-mono text-xs text-rust">
        {formatTimeOnly(new Date(nowMs).toISOString(), timezone)}
      </span>
      <span className="h-px flex-1 bg-rust/40" />
      <span className="flex flex-shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-rust">
        <span className="h-1.5 w-1.5 rounded-full bg-rust" />
        Adesso
      </span>
    </li>
  );
}

/**
 * Cuore della dashboard admin (redesign): non piu' solo il riquadro
 * "Appuntamenti di oggi", ora possiede l'intera esperienza della giornata
 * — prossimo appuntamento, KPI, timeline con indicatore "adesso — tutte
 * derivate dallo stesso `items` cosi' un evento Realtime le aggiorna
 * assieme, mai fonti di verita' separate che potrebbero disallinearsi.
 * Solo gli appuntamenti di OGGI (nel fuso del salone, vedi
 * lib/recentAppointments.ts todayRangeIso): l'agenda completa su piu'
 * giorni resta solo su Google Calendar (vedi CLAUDE.md).
 *
 * `initialNowMs` arriva dal render server-side (Home e' force-dynamic:
 * new Date() li' e' il momento reale della request): il primo paint
 * client e quello server mostrano esattamente lo stesso "adesso", zero
 * rischio di hydration mismatch. Dopo il mount, un timer client-only
 * (CLOCK_TICK_MS) aggiorna l'orologio ogni minuto — mai una chiamata a
 * Date.now()/new Date() direttamente nel render.
 *
 * Deliberatamente NON un timer che chiede periodicamente "c'e' niente di
 * nuovo?" per i dati (stesso bug gia' risolto altrove in questo
 * progetto): e' Supabase Realtime che avvisa via websocket quando la
 * tabella appointments cambia, e solo a quel punto si ricarica la lista
 * di oggi — push, non polling. Le righe cancellate restano visibili
 * (nessun filtro per status): questo e' "cosa succede oggi", non
 * un'agenda di sole prenotazioni valide.
 */
export default function RecentAppointments({
  initialItems,
  timezone,
  businessId,
  services,
  calendarUrl,
  initialNowMs,
}: {
  initialItems: RecentAppointmentItem[];
  timezone: string;
  businessId: string;
  services: ServiceRecord[];
  calendarUrl: string;
  initialNowMs: number;
}) {
  const [items, setItems] = useState(initialItems);
  const [enteringIds, setEnteringIds] = useState<Set<string>>(new Set());
  const [exitingIds, setExitingIds] = useState<Set<string>>(new Set());
  // Ref, non stato: serve solo a confrontare gli aggiornamenti tra loro,
  // non deve ridisegnare nulla da sola.
  const seenIds = useRef(new Set(initialItems.map((item) => item.id)));
  const [nowMs, setNowMs] = useState(initialNowMs);

  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let channel: ReturnType<ReturnType<typeof getSupabaseBrowserClient>['channel']> | null = null;
    const supabase = getSupabaseBrowserClient();

    async function refresh() {
      const fresh = await fetchRecent(supabase, businessId, timezone);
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
  }, [businessId, timezone]);

  if (items.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="font-heading text-lg text-ink">Nessun appuntamento oggi</p>
        <p className="mt-1 text-sm text-ink/50">Goditi la giornata libera.</p>
        <a
          href={calendarUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-5 inline-block rounded-lg bg-rust px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-rust-hover active:bg-rust-hover"
        >
          + Nuovo appuntamento
        </a>
      </div>
    );
  }

  const recentCount = items.filter(isRecent).length;
  const kpis = computeTodayKpis(items, services);
  const nextAppointment = findNextAppointment(items, nowMs);
  const nowIdx = nowLineIndex(items, nowMs);

  return (
    <div className="space-y-8">
      <section aria-labelledby="next-appointment-heading">
        <p
          id="next-appointment-heading"
          className="text-xs font-semibold uppercase tracking-widest text-ink/50"
        >
          Prossimo appuntamento
        </p>
        {nextAppointment ? (
          <div className="mt-3">
            <p className="font-mono text-3xl text-ink">{formatTimeOnly(nextAppointment.startTime, timezone)}</p>
            <p className="mt-1.5 text-lg font-medium text-ink">
              {nextAppointment.clientName ?? nextAppointment.phoneNumber}
            </p>
            <p className="mt-0.5 text-sm text-ink/50">
              {nextAppointment.serviceName} · {appointmentDurationMinutes(nextAppointment)} min
              {servicePriceLabel(nextAppointment, services)}
            </p>
            <p className="mt-2.5 text-sm font-medium text-rust">
              {formatMinutesUntil(nextAppointment.startTime, nowMs)}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-ink/50">Non hai altri appuntamenti oggi.</p>
        )}
      </section>

      {/*
        Su mobile 3 numeri fianco a fianco diventano illeggibili in poco
        spazio: griglia a 2 colonne (il terzo KPI occupa la riga intera)
        fino a sm:, poi torna una riga sola come su desktop — stessi dati,
        solo la disposizione cambia.
      */}
      <section
        aria-label="Riepilogo della giornata"
        className="grid grid-cols-2 gap-x-4 gap-y-4 border-y border-hairline py-5 sm:flex sm:flex-wrap sm:gap-x-10"
      >
        <div>
          <p className="font-mono text-2xl text-ink">{kpis.appointmentsCount}</p>
          <p className="text-xs uppercase tracking-wide text-ink/50">Appuntamenti</p>
        </div>
        <div>
          <p className="font-mono text-2xl text-ink">€{kpis.revenueEuros}</p>
          <p className="text-xs uppercase tracking-wide text-ink/50">Incasso previsto</p>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <p className="font-mono text-2xl text-ink">{formatWorkDuration(kpis.workMinutes)}</p>
          <p className="text-xs uppercase tracking-wide text-ink/50">Tempo di lavoro</p>
        </div>
      </section>

      <section>
        <div className="flex items-center gap-2">
          <h2 id="agenda-heading" className="font-heading text-xl text-ink">
            Agenda di oggi
          </h2>
          {recentCount > 0 && (
            <span className="rounded-full bg-rust/10 px-2 py-0.5 text-xs font-semibold text-rust">
              {recentCount} nuov{recentCount === 1 ? 'a' : 'e'}
            </span>
          )}
        </div>

        <ul className="mt-4 divide-y divide-hairline">
          {items.map((item, idx) => {
            const isCancelled = item.status === 'cancelled';
            const row = (
              <li
                key={item.id}
                className={`flex gap-3 py-4 text-sm ${
                  exitingIds.has(item.id)
                    ? 'animate-row-exit'
                    : enteringIds.has(item.id)
                      ? 'animate-row-enter'
                      : ''
                }`}
              >
                <span className="w-[46px] flex-shrink-0 self-start pt-0.5 font-mono text-xs text-ink/60">
                  {formatTimeOnly(item.startTime, timezone)}
                </span>
                <span
                  className={`w-[3px] flex-shrink-0 rounded-full ${
                    isCancelled ? 'bg-brick/60' : 'bg-moss'
                  } ${!isCancelled && isRecent(item) ? 'animate-pulse-dot' : ''}`}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 self-center">
                  <span
                    className={`block truncate text-base font-medium ${isCancelled ? 'text-ink/40 line-through' : 'text-ink'}`}
                  >
                    {item.clientName ?? item.phoneNumber}
                  </span>
                  <span
                    className={`mt-0.5 block truncate ${isCancelled ? 'text-ink/30 line-through' : 'text-ink/50'}`}
                  >
                    {item.serviceName} · {appointmentDurationMinutes(item)} min
                    {!isCancelled && servicePriceLabel(item, services)}
                  </span>
                </span>
                <span className="flex flex-shrink-0 items-center self-center">
                  {isCancelled ? (
                    <span className="rounded-full bg-brick/10 px-2 py-0.5 text-xs font-semibold text-brick">
                      Cancellato
                    </span>
                  ) : (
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

            return idx === nowIdx ? (
              <Fragment key={item.id}>
                <NowLine nowMs={nowMs} timezone={timezone} />
                {row}
              </Fragment>
            ) : (
              row
            );
          })}
          {nowIdx === items.length && <NowLine key="now-end" nowMs={nowMs} timezone={timezone} />}
        </ul>
      </section>
    </div>
  );
}
