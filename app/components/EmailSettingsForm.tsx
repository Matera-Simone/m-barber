'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { updateClientEmailAction } from '@/app/account/actions';
import { clientEmailUpdateFormSchema, type ClientEmailUpdateFormValues } from '@/lib/schemas';

const inputClassName =
  'mt-1 block w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-base sm:text-sm text-ink placeholder:text-ink/40 focus:border-acid focus:outline-none focus:ring-2 focus:ring-acid/20';
const errorClassName = 'mt-1 text-sm text-brick';

/**
 * Per i clienti registrati prima che l'email diventasse obbligatoria
 * (vedi lib/schemas.ts): senza, resterebbero senza nessun modo di
 * recuperare la password. Se initialEmail e' gia' valorizzata, il form
 * agisce come "aggiorna" invece che "aggiungi" — stesso componente,
 * nessuna differenza di comportamento a parte il testo e il valore
 * iniziale del campo.
 */
export default function EmailSettingsForm({ initialEmail }: { initialEmail: string | null }) {
  const [savedEmail, setSavedEmail] = useState(initialEmail);
  const [serverError, setServerError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ClientEmailUpdateFormValues>({
    resolver: zodResolver(clientEmailUpdateFormSchema),
    defaultValues: { email: initialEmail ?? '' },
  });

  const onSubmit = async (values: ClientEmailUpdateFormValues) => {
    setServerError(null);
    setJustSaved(false);
    const result = await updateClientEmailAction(values);
    if (!result.success) {
      setServerError(result.error);
      return;
    }
    setSavedEmail(values.email);
    setJustSaved(true);
  };

  return (
    // noValidate: stesso motivo di registrati/page.tsx, campo email.
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-2">
      <div className="flex gap-2">
        <input
          type="email"
          autoComplete="email"
          placeholder="mario.rossi@esempio.it"
          {...register('email')}
          className={inputClassName}
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-1 whitespace-nowrap rounded-lg bg-acid px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-acid-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-acid focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {isSubmitting ? 'Salvo...' : savedEmail ? 'Aggiorna' : 'Salva'}
        </button>
      </div>
      {errors.email && <p className={errorClassName}>{errors.email.message}</p>}
      {serverError && <p className={errorClassName}>{serverError}</p>}
      {justSaved && !serverError && <p className="mt-1 text-sm text-ink/60">Email salvata.</p>}
    </form>
  );
}
