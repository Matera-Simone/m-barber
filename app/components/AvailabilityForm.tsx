'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import { updateAvailabilityAction } from '@/app/actions';
import type { BusinessRecord } from '@/lib/businesses';
import { availabilityFormSchema, type AvailabilityFormValues } from '@/lib/schemas';
import { WEEKDAY_ABBR_IT, weeklyHoursToFormValues } from '@/lib/weeklyHours';

const WEEKDAY_FULL_IT = ['Lunedi', 'Martedi', 'Mercoledi', 'Giovedi', 'Venerdi', 'Sabato', 'Domenica'];

// text-base (16px) sotto sm, non text-sm: sotto i 16px iOS Safari zooma
// automaticamente l'intera pagina quando si tocca un input — bug reale
// verificato, la dashboard sembrava "rotta" su iPhone appena si toccava
// un campo, non per overflow ma per questo zoom automatico del browser.
const inputClassName =
  'mt-1 block w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-base sm:text-sm text-ink placeholder:text-ink/40 focus:border-rust focus:outline-none focus:ring-2 focus:ring-rust/20 disabled:opacity-40';
const labelClassName = 'block text-xs font-medium text-ink/60';
const errorClassName = 'mt-1 text-sm text-brick';

function summarizeDay(day: {
  closed: boolean;
  window1Start: string;
  window1End: string;
  window2Start: string;
  window2End: string;
}): string {
  if (day.closed) return 'Chiuso';
  if (!day.window1Start || !day.window1End) return '—';
  const first = `${day.window1Start}-${day.window1End}`;
  const second = day.window2Start && day.window2End ? ` e ${day.window2Start}-${day.window2End}` : '';
  return `${first}${second}`;
}

export default function AvailabilityForm({ business }: { business: BusinessRecord }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  // Un solo giorno alla volta, in una modale: 7 righe intere (apertura,
  // chiusura, seconda fascia) avrebbero riempito la pagina di campi quasi
  // tutti identici tra loro. La riga compatta resta sempre visibile,
  // mostra solo un riassunto di una riga.
  const [openDayIndex, setOpenDayIndex] = useState<number | null>(null);

  const {
    register,
    handleSubmit,
    control,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<AvailabilityFormValues>({
    resolver: zodResolver(availabilityFormSchema),
    defaultValues: { days: weeklyHoursToFormValues(business.weeklyHours) },
  });

  const days = watch('days');

  const onSubmit = async (values: AvailabilityFormValues) => {
    setServerError(null);
    const result = await updateAvailabilityAction(values);
    if (!result.success) {
      setServerError(result.error);
      return;
    }
    setSavedAt(Date.now());
    router.refresh();
  };

  // Se la validazione fallisce, apre da solo la modale del primo giorno
  // con un errore: senza questo, un errore in un giorno diverso da quello
  // aperto per ultimo resterebbe invisibile (la modale mostra solo un
  // giorno alla volta).
  const onInvalid = (formErrors: typeof errors) => {
    const dayErrors = formErrors.days;
    if (!Array.isArray(dayErrors)) return;
    const index = dayErrors.findIndex((dayError) => Boolean(dayError));
    if (index >= 0) {
      setOpenDayIndex(index);
    }
  };

  const openDay = openDayIndex !== null ? days[openDayIndex] : null;
  const openDayErrors = openDayIndex !== null ? errors.days?.[openDayIndex] : undefined;

  return (
    <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="space-y-5">
      <div className="space-y-2">
        {WEEKDAY_ABBR_IT.map((label, index) => (
          <button
            key={label}
            type="button"
            onClick={() => setOpenDayIndex(index)}
            className="flex w-full items-center justify-between rounded-lg border border-hairline bg-paper px-4 py-3 text-left transition-colors hover:border-rust/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rust focus-visible:ring-offset-2"
          >
            <span className="font-heading text-sm text-ink">{label}</span>
            <span className="flex items-center gap-2 text-sm text-ink/60">
              {errors.days?.[index] && <span className="text-brick">⚠</span>}
              {summarizeDay(days[index])}
            </span>
          </button>
        ))}
      </div>

      {openDayIndex !== null && openDay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div
            onClick={() => setOpenDayIndex(null)}
            aria-hidden="true"
            className="absolute inset-0 bg-black/70"
          />
          <div className="relative w-full max-w-sm rounded-xl border border-hairline bg-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-lg text-ink">{WEEKDAY_FULL_IT[openDayIndex]}</h2>
              <button
                type="button"
                onClick={() => setOpenDayIndex(null)}
                aria-label="Chiudi"
                className="flex h-9 w-9 items-center justify-center rounded-full text-ink/60 transition-colors hover:bg-hairline/40 hover:text-ink"
              >
                ✕
              </button>
            </div>

            <div className="mt-4">
              <Controller
                control={control}
                name={`days.${openDayIndex}.closed`}
                render={({ field }) => (
                  <label className="flex items-center gap-2 text-sm text-ink/70">
                    <input
                      type="checkbox"
                      checked={field.value}
                      onChange={(e) => field.onChange(e.target.checked)}
                      className="h-4 w-4 accent-rust"
                    />
                    Chiuso
                  </label>
                )}
              />
            </div>

            {!openDay.closed && (
              <div className="mt-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`days.${openDayIndex}.window1Start`} className={labelClassName}>
                      Apertura
                    </label>
                    <input
                      id={`days.${openDayIndex}.window1Start`}
                      type="time"
                      {...register(`days.${openDayIndex}.window1Start`)}
                      className={inputClassName}
                    />
                  </div>
                  <div>
                    <label htmlFor={`days.${openDayIndex}.window1End`} className={labelClassName}>
                      Chiusura
                    </label>
                    <input
                      id={`days.${openDayIndex}.window1End`}
                      type="time"
                      {...register(`days.${openDayIndex}.window1End`)}
                      className={inputClassName}
                    />
                    {openDayErrors?.window1End && (
                      <p className={errorClassName}>{openDayErrors.window1End.message}</p>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`days.${openDayIndex}.window2Start`} className={labelClassName}>
                      Seconda fascia, es. dopo pausa pranzo (inizio)
                    </label>
                    <input
                      id={`days.${openDayIndex}.window2Start`}
                      type="time"
                      {...register(`days.${openDayIndex}.window2Start`)}
                      className={inputClassName}
                    />
                  </div>
                  <div>
                    <label htmlFor={`days.${openDayIndex}.window2End`} className={labelClassName}>
                      Seconda fascia (fine)
                    </label>
                    <input
                      id={`days.${openDayIndex}.window2End`}
                      type="time"
                      {...register(`days.${openDayIndex}.window2End`)}
                      className={inputClassName}
                    />
                    {openDayErrors?.window2End && (
                      <p className={errorClassName}>{openDayErrors.window2End.message}</p>
                    )}
                    {openDayErrors?.window2Start && (
                      <p className={errorClassName}>{openDayErrors.window2Start.message}</p>
                    )}
                  </div>
                </div>
                <p className="text-xs text-ink/50">
                  Lascia entrambi vuoti se non c&apos;e&apos; una pausa: il giorno resta aperto senza
                  interruzioni.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setOpenDayIndex(null)}
              className="mt-5 w-full rounded-lg bg-rust px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-rust-hover"
            >
              Fatto
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-rust px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-rust-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-rust focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {isSubmitting ? 'Salvataggio...' : 'Salva'}
        </button>
        {serverError && <p className="text-sm text-brick">{serverError}</p>}
        {savedAt && !serverError && <p className="text-sm text-moss">Salvato.</p>}
      </div>
    </form>
  );
}
