'use client';

import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import ServiceIllustration from '@/app/components/ServiceIllustration';
import { addMonths, buildMonthGrid, isoWeekdayOf, monthKeyOf } from '@/lib/calendarGrid';
import { formatDayHeader, formatMonthYearLabel, formatTimeOnly, isMorningSlot } from '@/lib/dateFormat';
import { confirmBookingAction, getDayAvailabilityAction, getMonthAvailabilityAction } from './actions';

// LUN..DOM, sempre in quest'ordine: intestazione statica della griglia
// (nessun mese hardcoded qui, solo i nomi dei giorni della settimana,
// invarianti rispetto al mese mostrato).
const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

interface ServiceOption {
  id: string;
  name: string;
  durationMinutes: number;
  priceEuros: number | null;
}

interface BookingFlowProps {
  services: ServiceOption[];
  timezone: string;
  closedWeekdays: number[];
  initialDayKey: string;
  // Servizio da preselezionare (es. da "Prenota di nuovo" sulla home),
  // gia' validato dal chiamante come un id realmente presente in
  // `services` — null salta direttamente la selezione, aprendo lo schermo
  // "day" invece di "service". Stesso BookingFlow, stessa logica di
  // prenotazione: cambia solo lo stato iniziale.
  initialServiceId?: string | null;
  // Giorno da preselezionare quando il cliente arriva dal link di una
  // notifica "si e' liberato un posto" (vedi app/api/cron/waitlist-check
  // e broadcastFreedSlot in lib/webPush.ts) — gia' validato dal chiamante
  // (formato, non nel passato). Solo il giorno: la notifica e' generica
  // (chiunque abbia le notifiche attive la riceve, non chi l'ha "chiesta"
  // per quello slot), quindi non sappiamo quale servizio il cliente vuole
  // ne' se lo slot esatto sia ancora libero — lascia scegliere servizio e
  // orario dalla vera disponibilita' di quel giorno, mai un salto
  // automatico alla conferma.
  initialTargetDayKey?: string | null;
}

type Step = 'service' | 'day' | 'confirm' | 'success';

type SlotsState =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'loaded'; freeSlots: string[] };

// Quali giorni del MESE mostrato hanno almeno uno slot libero — una sola
// chiamata per l'intero mese (getMonthAvailabilityAction), non una per
// giorno. 'idle'/'loading'/'error' ricadono sulla sola stima client-side
// (passato/chiusura fissa, gia' nota senza rete): un giorno diventa
// "sicuramente senza disponibilita'" solo quando questi dati sono
// realmente arrivati, mai per supposizione.
type MonthAvailabilityState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'loaded'; availableDayKeys: Set<string> };

// Indicatore di avanzamento minimal ("① Servizio → ② Giorno e ora →
// ③ Conferma"): puramente presentazionale, riusa lo stesso `Step' del
// resto del componente — nessuno stato nuovo, nessuna logica duplicata.
const STEP_INDICATOR = [
  { key: 'service' as const, label: 'Servizio' },
  { key: 'day' as const, label: 'Giorno e ora' },
  { key: 'confirm' as const, label: 'Conferma' },
];

// Raggruppa gli slot liberi in Mattina/Pomeriggio (soglia 14:00, nel fuso
// del salone) solo per la presentazione: gli orari restano esattamente
// quelli restituiti dal sistema, nessun filtro o invenzione — un gruppo
// vuoto viene omesso del tutto (mai un'intestazione senza slot sotto).
function groupSlotsByPeriod(
  freeSlots: string[],
  timezone: string
): { label: string; slots: string[] }[] {
  const morning = freeSlots.filter((iso) => isMorningSlot(iso, timezone));
  const afternoon = freeSlots.filter((iso) => !isMorningSlot(iso, timezone));
  return [
    { label: 'Mattina', slots: morning },
    { label: 'Pomeriggio', slots: afternoon },
  ].filter((group) => group.slots.length > 0);
}

const primaryButtonClassName =
  'w-full rounded-xl bg-acid px-4 py-3.5 text-base font-semibold text-black transition-transform active:scale-[0.98] hover:bg-acid-hover disabled:cursor-not-allowed disabled:bg-hairline disabled:text-ink/40 disabled:active:scale-100';

function StepIndicator({ current }: { current: Step }) {
  if (current === 'success') return null;
  const currentIndex = STEP_INDICATOR.findIndex((s) => s.key === current);

  return (
    <ol className="flex items-center gap-2 overflow-x-auto whitespace-nowrap text-xs">
      {STEP_INDICATOR.map((s, i) => (
        <li key={s.key} className="flex flex-shrink-0 items-center gap-2">
          <span
            aria-current={i === currentIndex ? 'step' : undefined}
            className={`flex items-center gap-1.5 ${i === currentIndex ? 'font-semibold text-acid' : 'text-ink/40'}`}
          >
            <span
              className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[11px] ${
                i === currentIndex ? 'bg-acid text-black' : 'bg-hairline/60 text-ink/50'
              }`}
            >
              {i + 1}
            </span>
            {s.label}
          </span>
          {i < STEP_INDICATOR.length - 1 && <span className="text-ink/20">→</span>}
        </li>
      ))}
    </ol>
  );
}

export default function BookingFlow({
  services,
  timezone,
  closedWeekdays,
  initialDayKey,
  initialServiceId = null,
  initialTargetDayKey = null,
}: BookingFlowProps) {
  const [step, setStep] = useState<Step>(initialServiceId ? 'day' : 'service');
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(initialServiceId);
  const [dayKey, setDayKey] = useState(initialTargetDayKey ?? initialDayKey);
  // Mese mostrato dal calendario: separato da dayKey apposta — sfogliare i
  // mesi con le frecce non deve cambiare il giorno gia' selezionato (ne'
  // gli orari mostrati sotto), solo la griglia visibile, esattamente come
  // un qualunque selettore di data. Cambia insieme a dayKey solo quando
  // l'utente tocca davvero un giorno, e si resetta con lui rientrando da
  // "service" (vedi goToDayScreen).
  const [viewedMonthKey, setViewedMonthKey] = useState(monthKeyOf(initialTargetDayKey ?? initialDayKey));
  const [slotsState, setSlotsState] = useState<SlotsState>({ status: 'loading' });
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [successInfo, setSuccessInfo] = useState<{ service: string; dateTime: string } | null>(null);
  // Giorni scoperti senza slot liberi (chiave "servizioId:dayKey", mai solo
  // dayKey: la disponibilita' dipende dal servizio) — popolato dal
  // risultato della STESSA chiamata che gia' avviene selezionando un
  // giorno, nessuna richiesta in piu' solo per colorare il calendario.
  // Un giorno qui dentro diventa non ripetibile nella griglia, come i
  // giorni chiusi/passati, cosi' non si ritocca due volte un vicolo cieco
  // gia' scoperto.
  const [emptyDayKeys, setEmptyDayKeys] = useState<Set<string>>(new Set());
  const [monthAvailability, setMonthAvailability] = useState<MonthAvailabilityState>({ status: 'idle' });

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) ?? null,
    [services, selectedServiceId]
  );

  const monthGrid = useMemo(() => buildMonthGrid(viewedMonthKey), [viewedMonthKey]);
  // Non si puo' sfogliare indietro oltre il mese corrente: prima di oggi
  // non esistono giorni prenotabili. Nessun limite in avanti — non ce n'e'
  // uno configurato lato salone, e non ne introduciamo uno arbitrario.
  // initialDayKey e' "oggi" (lo calcola gia' cosi' il chiamante, vedi
  // page.tsx): riusato qui invece di richiamare di nuovo new Date(), cosi'
  // c'e' una sola fonte di verita' per "che giorno e' oggi" in tutto il
  // componente — mai due calcoli che potrebbero disallinearsi (es. a
  // cavallo di mezzanotte durante una sessione lunga).
  const isAtEarliestMonth = viewedMonthKey <= monthKeyOf(initialDayKey);

  useEffect(() => {
    if (step !== 'day' || !selectedServiceId) return;
    let cancelled = false;
    setSlotsState({ status: 'loading' });

    getDayAvailabilityAction(selectedServiceId, dayKey).then((result) => {
      if (cancelled) return;
      if (!result.success) {
        setSlotsState({ status: 'error', error: result.error });
        return;
      }
      setSlotsState({ status: 'loaded', freeSlots: result.freeSlots });
      if (result.freeSlots.length === 0) {
        setEmptyDayKeys((prev) => new Set(prev).add(`${selectedServiceId}:${dayKey}`));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [step, selectedServiceId, dayKey]);

  // Una sola chiamata per l'intero mese mostrato (getMonthAvailabilityAction),
  // non una per giorno: disattiva subito nella griglia i giorni senza
  // alcuno slot libero, invece di scoprirlo solo dopo averli selezionati
  // (vedi emptyDayKeys sopra, che resta come rete di sicurezza per il
  // breve intervallo di caricamento o un raro disallineamento dell'ultimo
  // minuto). Riparte a ogni cambio di mese o servizio.
  useEffect(() => {
    if (step !== 'day' || !selectedServiceId) return;
    let cancelled = false;
    setMonthAvailability({ status: 'loading' });

    getMonthAvailabilityAction(selectedServiceId, viewedMonthKey, initialDayKey).then((result) => {
      if (cancelled) return;
      if (!result.success) {
        setMonthAvailability({ status: 'error' });
        return;
      }
      setMonthAvailability({ status: 'loaded', availableDayKeys: new Set(result.availableDayKeys) });
    });

    return () => {
      cancelled = true;
    };
  }, [step, selectedServiceId, viewedMonthKey, initialDayKey]);

  function goToDayScreen() {
    setDayKey(initialTargetDayKey ?? initialDayKey);
    setViewedMonthKey(monthKeyOf(initialTargetDayKey ?? initialDayKey));
    setStep('day');
  }

  function handleBack() {
    if (step === 'day') setStep('service');
    else if (step === 'confirm') setStep('day');
  }

  function selectSlot(iso: string) {
    setSelectedSlot(iso);
    setConfirmError(null);
    setStep('confirm');
  }

  async function handleConfirm() {
    if (!selectedServiceId || !selectedSlot) return;
    setIsConfirming(true);
    setConfirmError(null);

    const result = await confirmBookingAction(selectedServiceId, selectedSlot);

    setIsConfirming(false);
    if (!result.success) {
      setConfirmError(result.error);
      return;
    }
    setSuccessInfo({ service: result.service, dateTime: result.dateTime });
    setStep('success');
  }

  if (step === 'success' && successInfo) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col items-center justify-center px-6 text-center sm:max-w-md">
        <div className="flex h-16 w-16 animate-fade-slide-in items-center justify-center rounded-full bg-moss/15 text-moss">
          <Check className="h-8 w-8" aria-hidden="true" />
        </div>
        <h1 className="mt-5 font-heading text-2xl text-ink">Prenotazione confermata</h1>
        <p className="mt-3 text-base font-medium text-ink">{successInfo.service}</p>
        <p className="mt-1 text-sm text-ink/60">{successInfo.dateTime}</p>
        <Link
          href="/account"
          className="mt-8 w-full rounded-xl bg-acid px-4 py-3.5 text-sm font-semibold text-black transition-transform active:scale-[0.98] hover:bg-acid-hover"
        >
          Torna alla Home
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col px-5 pb-8 pt-6 sm:max-w-md">
      <header className="mb-6">
        {(step === 'day' || step === 'confirm') && (
          <button
            type="button"
            onClick={handleBack}
            className="-ml-2 mb-3 flex min-h-[44px] items-center gap-1 rounded-lg px-3 py-2 text-sm text-ink/60 transition-colors hover:bg-hairline/40 hover:text-ink active:bg-hairline/40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Indietro
          </button>
        )}

        <StepIndicator current={step} />

        {step === 'service' && (
          <>
            <h1 className="mt-3 font-heading text-2xl text-ink">Cosa vuoi fare oggi?</h1>
            <p className="mt-1 text-sm text-ink/60">Scegli il servizio.</p>
          </>
        )}

        {step === 'day' && selectedService && (
          <>
            <h1 className="mt-3 font-heading text-2xl text-ink">Quando vuoi venire?</h1>
            <p className="mt-1 text-sm text-ink/60">
              {selectedService.name} · {selectedService.durationMinutes} min
              {selectedService.priceEuros !== null ? ` · ${selectedService.priceEuros} €` : ''}
            </p>
          </>
        )}

        {step === 'confirm' && <h1 className="mt-3 font-heading text-2xl text-ink">Conferma appuntamento</h1>}
      </header>

      {step === 'service' && (
        <section className="flex flex-1 flex-col pb-40">
          {services.length === 0 ? (
            <p className="text-sm text-ink/60">
              Nessun servizio configurato al momento: contatta il salone per prenotare.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {services.map((service) => {
                const selected = service.id === selectedServiceId;
                return (
                  <button
                    key={service.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedServiceId(service.id)}
                    className={`relative flex flex-col overflow-hidden rounded-2xl border bg-surface text-left text-ink transition-all active:scale-[0.98] ${
                      selected ? 'border-acid bg-acid/10 ring-2 ring-acid/30' : 'border-hairline hover:border-acid/40'
                    }`}
                  >
                    {selected && (
                      <span className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-acid text-black">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    )}
                    <div className="relative aspect-square w-full overflow-hidden bg-paper">
                      {/* sizes piu' alto del default: queste card sono la
                          card piu' grande dell'app in cui compare questa
                          illustrazione, e il ritaglio quadrato da un
                          sorgente panoramico ha bisogno di margine extra
                          sull'altezza (vedi commento in ServiceIllustration.tsx) */}
                      <ServiceIllustration name={service.name} sizes="400px" />
                    </div>
                    <div className="p-3">
                      <span className="block font-medium leading-snug">{service.name}</span>
                      <span className="mt-0.5 block text-sm text-ink/60">
                        {service.durationMinutes} min
                        {service.priceEuros !== null ? ` · ${service.priceEuros} €` : ''}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {step === 'day' && selectedService && (
        <section className="flex flex-1 flex-col">
          <div className="flex items-center justify-between">
            <button
              type="button"
              disabled={isAtEarliestMonth}
              onClick={() => setViewedMonthKey((m) => addMonths(m, -1))}
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-hairline text-ink transition-colors hover:border-acid/40 disabled:opacity-30"
              aria-label="Mese precedente"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <p className="font-heading text-base uppercase tracking-wide text-ink">
              {formatMonthYearLabel(viewedMonthKey)}
            </p>
            <button
              type="button"
              onClick={() => setViewedMonthKey((m) => addMonths(m, 1))}
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-hairline text-ink transition-colors hover:border-acid/40"
              aria-label="Mese successivo"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-7 gap-y-1 text-center text-[10px] font-medium uppercase tracking-wide text-ink/40">
            {WEEKDAY_LABELS.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-y-1">
            {monthGrid.flat().map((cellKey, index) => {
              if (!cellKey) return <span key={`blank-${index}`} aria-hidden="true" />;

              const isPast = cellKey < initialDayKey;
              const isClosed = closedWeekdays.includes(isoWeekdayOf(cellKey));
              // Scoperto vuoto da un tentativo reale di selezione (vedi
              // l'effetto sopra): resta valido anche a mese-disponibilita'
              // gia' caricato, per un raro caso appena preso nel mezzo
              // (uno slot occupato da qualcun altro tra il controllo del
              // mese e il tap effettivo).
              const isKnownEmptyFromTap = Boolean(selectedServiceId) && emptyDayKeys.has(`${selectedServiceId}:${cellKey}`);
              const isKnownEmpty =
                (monthAvailability.status === 'loaded' && !monthAvailability.availableDayKeys.has(cellKey)) ||
                isKnownEmptyFromTap;
              // Bug reale corretto: durante il breve caricamento (idle o
              // loading) la griglia mostrava tutti i giorni non passati/non
              // chiusi come cliccabili, per poi disattivarne molti di
              // scatto un istante dopo appena arrivava la disponibilita'
              // vera — un lampeggio confuso. Finche' non sappiamo per
              // certo, nessun giorno e' cliccabile: mai uno stato
              // provvisorio "sembra disponibile". Solo se la richiesta
              // fallisce (errore di rete) si ricade sulla sola stima
              // client-side, cosi' il calendario resta comunque usabile
              // invece di restare bloccato per sempre.
              const isDisabled =
                monthAvailability.status === 'loaded'
                  ? isKnownEmpty
                  : monthAvailability.status === 'error'
                    ? isPast || isClosed || isKnownEmptyFromTap
                    : true;
              const isSelected = cellKey === dayKey;
              const isToday = cellKey === initialDayKey;

              return (
                <button
                  key={cellKey}
                  type="button"
                  disabled={isDisabled}
                  aria-pressed={isSelected}
                  aria-label={`${formatDayHeader(cellKey, timezone)}${isKnownEmpty ? ' — nessun orario libero' : ''}`}
                  onClick={() => setDayKey(cellKey)}
                  className={`relative mx-auto flex h-11 w-11 items-center justify-center rounded-full font-mono text-sm transition-transform active:scale-90 ${
                    isSelected && isKnownEmpty
                      ? 'border-2 border-acid/50 font-semibold text-acid/70'
                      : isSelected
                        ? 'bg-acid font-semibold text-black'
                        : isDisabled
                          ? 'cursor-not-allowed text-ink/25'
                          : 'text-ink hover:bg-hairline/40'
                  }`}
                >
                  {Number(cellKey.slice(-2))}
                  {isToday && !isSelected && (
                    <span
                      className="absolute bottom-1.5 h-1 w-1 rounded-full bg-acid"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-6">
            <p className="font-heading text-lg text-ink">{formatDayHeader(dayKey, timezone)}</p>
            <p className="mt-0.5 text-xs font-medium uppercase tracking-wide text-ink/50">
              Disponibilità
            </p>
          </div>

          <div className="mt-3 flex-1">
            {slotsState.status === 'loading' && (
              <p className="text-sm text-ink/60">Verifico gli orari disponibili…</p>
            )}
            {slotsState.status === 'error' && <p className="text-sm text-brick">{slotsState.error}</p>}
            {slotsState.status === 'loaded' && slotsState.freeSlots.length === 0 && (
              <p className="text-sm text-ink/60">
                Nessun orario libero questo giorno: prova un altro giorno dal calendario qui sopra.
              </p>
            )}
            {slotsState.status === 'loaded' && slotsState.freeSlots.length > 0 && (
              <div className="space-y-6">
                {groupSlotsByPeriod(slotsState.freeSlots, timezone).map((group) => (
                  <div key={group.label}>
                    <p className="mb-3 text-xs font-medium uppercase tracking-wide text-ink/50">
                      {group.label}
                    </p>
                    <div className="grid grid-cols-3 gap-3">
                      {group.slots.map((iso) => (
                        <button
                          key={iso}
                          type="button"
                          onClick={() => selectSlot(iso)}
                          className="rounded-xl border border-hairline bg-surface py-3 text-center font-mono text-ink transition-all active:scale-95 hover:border-acid hover:bg-acid/10"
                        >
                          {formatTimeOnly(iso, timezone)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {step === 'confirm' && selectedService && selectedSlot && (
        <section className="flex flex-1 flex-col">
          <div className="rounded-2xl border border-acid/30 bg-surface p-5">
            <div className="flex items-start gap-3">
              <div className="relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl">
                <ServiceIllustration name={selectedService.name} />
              </div>
              <div className="min-w-0">
                <p className="font-heading text-lg leading-tight text-ink">{selectedService.name}</p>
                <p className="mt-1 text-sm uppercase tracking-wide text-ink/70">
                  {formatDayHeader(dayKey, timezone)}
                </p>
              </div>
            </div>
            {/* L-orario e' l-informazione piu' evidente della card (brief),
                stessa gerarchia gia' usata per "Prossimo appuntamento"
                nella Home cliente: mono, molto grande, subito sotto il
                servizio/giorno. */}
            <p className="mt-4 font-mono text-4xl text-ink">{formatTimeOnly(selectedSlot, timezone)}</p>
            <p className="mt-2 text-sm text-ink/60">
              {selectedService.durationMinutes} min
              {selectedService.priceEuros !== null ? ` · ${selectedService.priceEuros} €` : ''}
            </p>
          </div>

          {confirmError && <p className="mt-4 text-sm text-brick">{confirmError}</p>}

          <button
            type="button"
            disabled={isConfirming}
            onClick={handleConfirm}
            className={`mt-8 ${primaryButtonClassName}`}
          >
            {isConfirming ? 'Confermo...' : 'Conferma prenotazione'}
          </button>
        </section>
      )}

      {step === 'service' && (
        <div
          className="fixed inset-x-0 z-20 border-t border-hairline bg-paper/95 px-5 py-3 backdrop-blur"
          style={{ bottom: 'calc(4rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="mx-auto max-w-sm sm:max-w-md">
            <button
              type="button"
              disabled={!selectedServiceId}
              onClick={goToDayScreen}
              className={primaryButtonClassName}
            >
              Avanti →
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
