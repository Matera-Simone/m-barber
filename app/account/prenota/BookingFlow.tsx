'use client';

import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import ServiceIllustration from '@/app/components/ServiceIllustration';
import { formatDayHeader, formatShortWeekdayLabel, formatTimeOnly, isMorningSlot, toDayKey } from '@/lib/dateFormat';
import { confirmBookingAction, getDayAvailabilityAction } from './actions';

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
}

type Step = 'service' | 'day' | 'confirm' | 'success';

type SlotsState =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'loaded'; freeSlots: string[] };

// Indicatore di avanzamento minimal ("① Servizio → ② Giorno e ora →
// ③ Conferma"): puramente presentazionale, riusa lo stesso `Step' del
// resto del componente — nessuno stato nuovo, nessuna logica duplicata.
const STEP_INDICATOR = [
  { key: 'service' as const, label: 'Servizio' },
  { key: 'day' as const, label: 'Giorno e ora' },
  { key: 'confirm' as const, label: 'Conferma' },
];

function isoWeekdayOf(dayKey: string): number {
  const [year, month, day] = dayKey.split('-').map(Number);
  const jsWeekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return jsWeekday === 0 ? 7 : jsWeekday;
}

function addDaysToKey(dayKey: string, delta: number): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

// Salta i giorni di chiusura fissa del salone durante la navigazione,
// cosi' non si arriva mai a mostrare l'agenda di un giorno chiuso
// (limite di 14 iterazioni: solo una rete di sicurezza contro una
// configurazione assurda con tutti e 7 i giorni chiusi, che non dovrebbe
// accadere ma non e' impedita dallo schema).
function nextOpenDayKey(fromKey: string, direction: 1 | -1, closedWeekdays: number[]): string {
  let candidate = addDaysToKey(fromKey, direction);
  for (let i = 0; i < 14 && closedWeekdays.includes(isoWeekdayOf(candidate)); i += 1) {
    candidate = addDaysToKey(candidate, direction);
  }
  return candidate;
}

// Striscia di giorni per la selezione rapida (step 2): parte SEMPRE dal
// giorno correntemente scelto (anche se e' un giorno chiuso — stesso
// comportamento di sempre, mai forzato a saltare avanti da solo) e
// incatena nextOpenDayKey per i successivi, cosi' ogni altra voce della
// striscia e' garantito un giorno realmente prenotabile.
function buildDayChips(fromKey: string, closedWeekdays: number[], count: number): string[] {
  const chips = [fromKey];
  let cursor = fromKey;
  while (chips.length < count) {
    cursor = nextOpenDayKey(cursor, 1, closedWeekdays);
    chips.push(cursor);
  }
  return chips;
}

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
  'w-full rounded-xl bg-rust px-4 py-3.5 text-base font-semibold text-white transition-transform active:scale-[0.98] hover:bg-rust-hover disabled:cursor-not-allowed disabled:bg-hairline disabled:text-ink/40 disabled:active:scale-100';

function StepIndicator({ current }: { current: Step }) {
  if (current === 'success') return null;
  const currentIndex = STEP_INDICATOR.findIndex((s) => s.key === current);

  return (
    <ol className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap text-xs">
      {STEP_INDICATOR.map((s, i) => (
        <li key={s.key} className="flex flex-shrink-0 items-center gap-1.5">
          <span
            aria-current={i === currentIndex ? 'step' : undefined}
            className={`flex items-center gap-1.5 ${i === currentIndex ? 'font-medium text-rust' : 'text-ink/40'}`}
          >
            <span
              className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full text-[10px] ${
                i === currentIndex ? 'bg-rust text-white' : 'bg-hairline/60 text-ink/50'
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
}: BookingFlowProps) {
  const [step, setStep] = useState<Step>(initialServiceId ? 'day' : 'service');
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(initialServiceId);
  const [dayKey, setDayKey] = useState(initialDayKey);
  const [slotsState, setSlotsState] = useState<SlotsState>({ status: 'loading' });
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [successInfo, setSuccessInfo] = useState<{ service: string; dateTime: string } | null>(null);

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) ?? null,
    [services, selectedServiceId]
  );

  const todayKey = toDayKey(new Date(), timezone);
  const dayChips = useMemo(() => buildDayChips(dayKey, closedWeekdays, 10), [dayKey, closedWeekdays]);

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
    });

    return () => {
      cancelled = true;
    };
  }, [step, selectedServiceId, dayKey]);

  function goToDayScreen() {
    setDayKey(initialDayKey);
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
          className="mt-8 w-full rounded-xl bg-rust px-4 py-3.5 text-sm font-semibold text-white transition-transform active:scale-[0.98] hover:bg-rust-hover"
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
            className="-ml-2 mb-3 flex items-center gap-1 rounded-lg px-2 py-2 text-sm text-ink/60 transition-colors hover:bg-hairline/40 hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Indietro
          </button>
        )}

        <StepIndicator current={step} />

        {step === 'service' && (
          <>
            <h1 className="mt-3 font-heading text-2xl text-ink">Prenota il tuo appuntamento</h1>
            <p className="mt-1 text-sm text-ink/60">Scegli il servizio che vuoi prenotare</p>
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
                      selected ? 'border-rust bg-rust/10 ring-2 ring-rust/30' : 'border-hairline hover:border-rust/40'
                    }`}
                  >
                    {selected && (
                      <span className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-rust text-white">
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
          <div className="-mx-5 flex items-center gap-1 px-5">
            <button
              type="button"
              disabled={dayKey === initialDayKey}
              onClick={() => setDayKey((k) => nextOpenDayKey(k, -1, closedWeekdays))}
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-hairline text-ink transition-colors hover:border-rust/40 disabled:opacity-30"
              aria-label="Giorno precedente"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="flex flex-1 gap-2 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {dayChips.map((key) => {
                const isSelected = key === dayKey;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setDayKey(key)}
                    className={`flex flex-shrink-0 flex-col items-center gap-0.5 rounded-xl border px-3.5 py-2 transition-colors active:scale-95 ${
                      isSelected
                        ? 'border-rust bg-rust/15 text-ink'
                        : 'border-hairline bg-surface text-ink/70 hover:border-rust/40'
                    }`}
                  >
                    <span className="text-[10px] font-medium uppercase tracking-wide text-ink/50">
                      {key === todayKey ? 'Oggi' : formatShortWeekdayLabel(key, timezone)}
                    </span>
                    <span className="font-mono text-base text-ink">{Number(key.slice(-2))}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setDayKey((k) => nextOpenDayKey(k, 1, closedWeekdays))}
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-hairline text-ink transition-colors hover:border-rust/40"
              aria-label="Giorno successivo"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <p className="mt-6 text-xs font-medium uppercase tracking-wide text-ink/50">
            Orari disponibili — {formatDayHeader(dayKey, timezone)}
          </p>

          <div className="mt-3 flex-1">
            {slotsState.status === 'loading' && (
              <p className="text-sm text-ink/60">Verifico gli orari disponibili…</p>
            )}
            {slotsState.status === 'error' && <p className="text-sm text-brick">{slotsState.error}</p>}
            {slotsState.status === 'loaded' && slotsState.freeSlots.length === 0 && (
              <p className="text-sm text-ink/60">
                Nessun orario libero questo giorno: prova un altro giorno con le frecce o la striscia qui sopra.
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
                          className="rounded-xl border border-hairline bg-surface py-3 text-center font-mono text-ink transition-all active:scale-95 hover:border-rust hover:bg-rust/10"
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
          <div className="rounded-2xl border border-hairline bg-surface p-5">
            <div className="flex items-center gap-3">
              <div className="relative h-12 w-12 flex-shrink-0 overflow-hidden rounded-xl">
                <ServiceIllustration name={selectedService.name} />
              </div>
              <div className="min-w-0">
                <p className="font-heading text-xl leading-tight text-ink">{selectedService.name}</p>
                <p className="mt-1 text-sm text-ink/70">{formatDayHeader(dayKey, timezone)}</p>
              </div>
            </div>
            <p className="mt-4 font-mono text-3xl text-ink">{formatTimeOnly(selectedSlot, timezone)}</p>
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
