'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import { updateAssistantSettingsAction } from '@/app/actions';
import type { BusinessRecord } from '@/lib/businesses';
import { assistantSettingsFormSchema, type AssistantSettingsFormValues } from '@/lib/schemas';

// text-base (16px) sotto sm, non text-sm: sotto i 16px iOS Safari zooma
// automaticamente l'intera pagina quando si tocca un input — bug reale
// verificato, la dashboard sembrava "rotta" su iPhone appena si toccava
// un campo, non per overflow ma per questo zoom automatico del browser.
const inputClassName =
  'mt-1 block w-full rounded-lg border border-hairline bg-paper px-3 py-3 text-base sm:py-2 sm:text-sm text-ink placeholder:text-ink/40 focus:border-rust focus:outline-none focus:ring-2 focus:ring-rust/20';
const labelClassName = 'block text-sm font-medium text-ink/80';
const errorClassName = 'mt-1 text-sm text-brick';

export default function AssistantSettingsForm({ business }: { business: BusinessRecord }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AssistantSettingsFormValues>({
    resolver: zodResolver(assistantSettingsFormSchema),
    defaultValues: {
      name: business.name,
      slotGranularityMinutes: business.slotGranularityMinutes,
      minNoticeHours: business.minNoticeHours,
      ownerPhoneNumber: business.ownerPhoneNumber ?? '',
      timezone: business.timezone,
    },
  });

  const onSubmit = async (values: AssistantSettingsFormValues) => {
    setServerError(null);
    const result = await updateAssistantSettingsAction(values);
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
          <label htmlFor="minNoticeHours" className={labelClassName}>
            Preavviso minimo
          </label>
          <p className="mt-0.5 text-xs text-ink/50">Quanto prima deve essere fatta una prenotazione?</p>
          <div className="mt-1.5 flex items-center gap-2">
            <input
              id="minNoticeHours"
              type="number"
              min={0}
              {...register('minNoticeHours')}
              className={`${inputClassName} mt-0 w-20`}
            />
            <span className="text-sm text-ink/60">ore</span>
          </div>
          {errors.minNoticeHours && <p className={errorClassName}>{errors.minNoticeHours.message}</p>}
          <p className="mt-1 text-xs text-ink/50">
            Sotto questa soglia, l&apos;assistente non decide da solo: ti avvisa e aspetta te.
          </p>
        </div>

        <div>
          <label htmlFor="ownerPhoneNumber" className={labelClassName}>
            Numero WhatsApp
          </label>
          <p className="mt-0.5 text-xs text-ink/50">Il numero a cui arrivano le richieste.</p>
          <input
            id="ownerPhoneNumber"
            type="tel"
            placeholder="+39..."
            {...register('ownerPhoneNumber')}
            className={`${inputClassName} font-mono`}
          />
        </div>
      </div>

      <details className="rounded-lg border border-acid/70 p-4">
        <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-ink/80 [&::marker]:text-acid">
          Impostazioni avanzate
        </summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name" className={labelClassName}>
              Nome
            </label>
            <input id="name" type="text" {...register('name')} className={inputClassName} />
            {errors.name && <p className={errorClassName}>{errors.name.message}</p>}
          </div>

          <div>
            <label htmlFor="slotGranularityMinutes" className={labelClassName}>
              Durata slot (minuti)
            </label>
            <input
              id="slotGranularityMinutes"
              type="number"
              min={1}
              {...register('slotGranularityMinutes')}
              className={inputClassName}
            />
            {errors.slotGranularityMinutes && (
              <p className={errorClassName}>{errors.slotGranularityMinutes.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="timezone" className={labelClassName}>
              Fuso orario
            </label>
            <input
              id="timezone"
              type="text"
              placeholder="Europe/Rome"
              {...register('timezone')}
              className={inputClassName}
            />
            {errors.timezone && <p className={errorClassName}>{errors.timezone.message}</p>}
          </div>
        </div>
      </details>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-acid px-4 py-3 text-sm font-medium text-black transition-colors hover:bg-acid-hover active:bg-acid-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-acid focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {isSubmitting ? 'Salvataggio...' : 'Salva'}
        </button>
        {serverError && <p className="text-sm text-brick">{serverError}</p>}
        {savedAt && !serverError && <p className="text-sm text-moss">Salvato.</p>}
      </div>
    </form>
  );
}
