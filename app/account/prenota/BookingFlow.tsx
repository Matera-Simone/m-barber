'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import ServiceIllustration from '@/app/components/ServiceIllustration';
import { formatDayHeader, formatTimeOnly } from '@/lib/dateFormat';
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
  clientName: string | null;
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

const cardBaseClassName =
  'w-full rounded-lg border px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rust focus-visible:ring-offset-2';
// bg-surface (non bg-paper): qui le card devono risaltare sullo sfondo
// scuro della pagina, non confondersi con esso.
const cardIdleClassName = 'border-hairline bg-surface text-ink hover:border-rust/50';
const cardSelectedClassName = 'border-rust bg-rust/15 text-ink';

export default function BookingFlow({
  services,
  timezone,
  closedWeekdays,
  initialDayKey,
  clientName,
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
      <main className="mx-auto flex min-h-screen max-w-sm flex-col items-center justify-center p-6 text-center">
        <h1 className="font-heading text-2xl text-ink">Prenotato!</h1>
        <p className="mt-3 text-sm text-ink/70">
          {successInfo.service} — {successInfo.dateTime}
        </p>
        <Link
          href="/account"
          className="mt-8 w-full rounded-lg bg-moss px-4 py-2 text-center text-sm font-medium text-white transition-colors hover:bg-moss-hover"
        >
          Torna all&apos;account
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col p-6">
      <header className="mb-6">
        <button
          type="button"
          onClick={() => {
            if (step === 'day') setStep('service');
            else if (step === 'confirm') setStep('day');
          }}
          className={`-ml-2 -mt-2 px-2 py-2.5 text-sm text-ink/60 hover:text-ink ${step === 'service' ? 'invisible' : ''}`}
        >
          ← Indietro
        </button>
        <h1 className="mt-2 font-heading text-2xl text-ink">Prenota</h1>
        {clientName && <p className="mt-1 text-sm text-ink/60">Ciao, {clientName}</p>}
      </header>

      {step === 'service' && (
        <section className="flex flex-1 flex-col">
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
                    onClick={() => setSelectedServiceId(service.id)}
                    className={`flex flex-col overflow-hidden rounded-lg border bg-surface text-left text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rust focus-visible:ring-offset-2 ${
                      selected ? 'border-rust ring-2 ring-rust/30' : 'border-hairline hover:border-rust/50'
                    }`}
                  >
                    <div className="relative aspect-square w-full overflow-hidden bg-paper">
                      <ServiceIllustration name={service.name} />
                    </div>
                    <div className="p-3">
                      <span className="block font-medium">{service.name}</span>
                      <span className="block text-sm text-ink/60">{service.durationMinutes} minuti</span>
                      {service.priceEuros !== null && (
                        <span className="block text-sm text-ink/60">{service.priceEuros} €</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            disabled={!selectedServiceId}
            onClick={goToDayScreen}
            className="mt-8 w-full rounded-lg bg-rust px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-rust-hover disabled:opacity-40"
          >
            Avanti
          </button>
        </section>
      )}

      {step === 'day' && selectedService && (
        <section className="flex flex-1 flex-col">
          <p className="text-sm text-ink/60">{selectedService.name}</p>

          <div className="mt-4 flex items-center justify-between">
            <button
              type="button"
              disabled={dayKey === initialDayKey}
              onClick={() => setDayKey((k) => nextOpenDayKey(k, -1, closedWeekdays))}
              className="rounded-lg border border-hairline px-3 py-2 text-ink disabled:opacity-30"
              aria-label="Giorno precedente"
            >
              ←
            </button>
            <span className="font-heading text-base text-ink">{formatDayHeader(dayKey, timezone)}</span>
            <button
              type="button"
              onClick={() => setDayKey((k) => nextOpenDayKey(k, 1, closedWeekdays))}
              className="rounded-lg border border-hairline px-3 py-2 text-ink"
              aria-label="Giorno successivo"
            >
              →
            </button>
          </div>

          <div className="mt-6 flex-1">
            {slotsState.status === 'loading' && (
              <p className="text-sm text-ink/60">Verifico gli orari disponibili…</p>
            )}
            {slotsState.status === 'error' && <p className="text-sm text-brick">{slotsState.error}</p>}
            {slotsState.status === 'loaded' && slotsState.freeSlots.length === 0 && (
              <p className="text-sm text-ink/60">
                Nessun orario libero questo giorno: prova un altro giorno con le frecce sopra.
              </p>
            )}
            {slotsState.status === 'loaded' && slotsState.freeSlots.length > 0 && (
              <div className="grid grid-cols-3 gap-3">
                {slotsState.freeSlots.map((iso) => (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => selectSlot(iso)}
                    className={`${cardBaseClassName} ${cardIdleClassName} text-center font-mono`}
                  >
                    {formatTimeOnly(iso, timezone)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {step === 'confirm' && selectedService && selectedSlot && (
        <section className="flex flex-1 flex-col">
          <div className="rounded-lg border border-hairline bg-surface p-4">
            <p className="font-medium text-ink">{selectedService.name}</p>
            <p className="mt-1 text-sm text-ink/70">{formatDayHeader(dayKey, timezone)}</p>
            <p className="mt-1 font-mono text-lg text-ink">{formatTimeOnly(selectedSlot, timezone)}</p>
          </div>

          {confirmError && <p className="mt-4 text-sm text-brick">{confirmError}</p>}

          <button
            type="button"
            disabled={isConfirming}
            onClick={handleConfirm}
            className="mt-8 w-full rounded-lg bg-rust px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-rust-hover disabled:opacity-50"
          >
            {isConfirming ? 'Confermo...' : 'Conferma prenotazione'}
          </button>
        </section>
      )}
    </main>
  );
}
