'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import { updateAvailabilityAction } from '@/app/actions';
import type { BusinessRecord } from '@/lib/businesses';
import { availabilityFormSchema, type AvailabilityFormValues } from '@/lib/schemas';

const WEEKDAYS: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mer' },
  { value: 4, label: 'Gio' },
  { value: 5, label: 'Ven' },
  { value: 6, label: 'Sab' },
  { value: 7, label: 'Dom' },
];

// text-base (16px) sotto sm, non text-sm: sotto i 16px iOS Safari zooma
// automaticamente l'intera pagina quando si tocca un input — bug reale
// verificato, la dashboard sembrava "rotta" su iPhone appena si toccava
// un campo, non per overflow ma per questo zoom automatico del browser.
const inputClassName =
  'mt-1 block w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-base sm:text-sm text-ink placeholder:text-ink/40 focus:border-rust focus:outline-none focus:ring-2 focus:ring-rust/20';
const labelClassName = 'block text-sm font-medium text-ink/80';
const errorClassName = 'mt-1 text-sm text-brick';

export default function AvailabilityForm({ business }: { business: BusinessRecord }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<AvailabilityFormValues>({
    resolver: zodResolver(availabilityFormSchema),
    defaultValues: {
      opensAt: business.opensAt.slice(0, 5),
      closesAt: business.closesAt.slice(0, 5),
      breakStart: business.breakStart?.slice(0, 5) ?? '',
      breakEnd: business.breakEnd?.slice(0, 5) ?? '',
      closedWeekdays: business.closedWeekdays,
    },
  });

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

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="opensAt" className={labelClassName}>
            Apertura
          </label>
          <input id="opensAt" type="time" {...register('opensAt')} className={inputClassName} />
          {errors.opensAt && <p className={errorClassName}>{errors.opensAt.message}</p>}
        </div>

        <div>
          <label htmlFor="closesAt" className={labelClassName}>
            Chiusura
          </label>
          <input id="closesAt" type="time" {...register('closesAt')} className={inputClassName} />
          {errors.closesAt && <p className={errorClassName}>{errors.closesAt.message}</p>}
        </div>

        <div>
          <label htmlFor="breakStart" className={labelClassName}>
            Pausa pranzo (inizio)
          </label>
          <input id="breakStart" type="time" {...register('breakStart')} className={inputClassName} />
          {errors.breakStart && <p className={errorClassName}>{errors.breakStart.message}</p>}
        </div>

        <div>
          <label htmlFor="breakEnd" className={labelClassName}>
            Pausa pranzo (fine)
          </label>
          <input id="breakEnd" type="time" {...register('breakEnd')} className={inputClassName} />
          {errors.breakEnd && <p className={errorClassName}>{errors.breakEnd.message}</p>}
          <p className="mt-1 text-xs text-ink/50">
            Lascia entrambi vuoti per un orario continuo, senza pausa.
          </p>
        </div>

        <div className="sm:col-span-2">
          <span className={labelClassName}>Giorni di chiusura</span>
          <Controller
            control={control}
            name="closedWeekdays"
            render={({ field }) => (
              <div className="mt-2 flex flex-wrap gap-2">
                {WEEKDAYS.map((day) => {
                  const isClosed = field.value.includes(day.value);
                  return (
                    <label
                      key={day.value}
                      className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-rust focus-within:ring-offset-2 ${
                        isClosed
                          ? 'border-hairline bg-paper text-ink/45'
                          : 'border-moss bg-moss text-white'
                      }`}
                    >
                      <input
                        type="checkbox"
                        value={day.value}
                        checked={isClosed}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...field.value, day.value]
                            : field.value.filter((d) => d !== day.value);
                          field.onChange(next.sort((a, b) => a - b));
                        }}
                        className="sr-only"
                      />
                      {day.label}
                    </label>
                  );
                })}
              </div>
            )}
          />
        </div>
      </div>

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
