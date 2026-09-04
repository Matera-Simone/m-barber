'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { clientRegisterFormSchema, type ClientRegisterFormValues } from '@/lib/schemas';
import { registerClientAction } from '../actions';

// Stesse classi del login admin (app/login/page.tsx): text-base sotto sm
// per lo stesso motivo (iOS Safari zooma sotto i 16px).
const inputClassName =
  'mt-1 block w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-base sm:text-sm text-ink placeholder:text-ink/40 focus:border-acid focus:outline-none focus:ring-2 focus:ring-acid/20';
const labelClassName = 'block text-sm font-medium text-ink/80';
const errorClassName = 'mt-1 text-sm text-brick';

export default function RegistratiPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  // Stesso motivo di isRedirecting nel login admin: isSubmitting torna
  // false subito dopo router.push, non a navigazione completata — questa
  // finestra esporrebbe a un doppio invio accidentale.
  const [isRedirecting, setIsRedirecting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ClientRegisterFormValues>({
    resolver: zodResolver(clientRegisterFormSchema),
  });

  const onSubmit = async (values: ClientRegisterFormValues) => {
    setServerError(null);
    const result = await registerClientAction(values);
    if (!result.success) {
      setServerError(result.error);
      return;
    }
    setIsRedirecting(true);
    router.push('/account');
  };

  const isBusy = isSubmitting || isRedirecting;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <h1 className="font-heading text-2xl text-ink">Crea il tuo account</h1>
      <p className="mt-1 text-sm text-ink/60">
        Numero di telefono, email e password — nessuna verifica del numero in questa fase.
      </p>

      {/* noValidate: senza, la validazione nativa del browser sul campo
          email (type="email") blocca il submit prima ancora che
          react-hook-form/zod possano validarlo — zod resta l'unica fonte
          di verita' per i messaggi d'errore, coerente con gli altri campi. */}
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-5">
        <div>
          <label htmlFor="name" className={labelClassName}>
            Nome e cognome
          </label>
          <input
            id="name"
            type="text"
            autoComplete="name"
            {...register('name')}
            className={inputClassName}
          />
          {errors.name && <p className={errorClassName}>{errors.name.message}</p>}
        </div>

        <div>
          <label htmlFor="phone" className={labelClassName}>
            Numero di telefono
          </label>
          <input
            id="phone"
            type="tel"
            autoComplete="tel"
            placeholder="333 1234567"
            {...register('phone')}
            className={inputClassName}
          />
          {errors.phone && <p className={errorClassName}>{errors.phone.message}</p>}
        </div>

        <div>
          <label htmlFor="email" className={labelClassName}>
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="mario.rossi@esempio.it"
            {...register('email')}
            className={inputClassName}
          />
          {errors.email && <p className={errorClassName}>{errors.email.message}</p>}
        </div>

        <div>
          <label htmlFor="password" className={labelClassName}>
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            {...register('password')}
            className={inputClassName}
          />
          {errors.password && <p className={errorClassName}>{errors.password.message}</p>}
        </div>

        <button
          type="submit"
          disabled={isBusy}
          className="w-full rounded-lg bg-acid px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-acid-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-acid focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {isBusy ? 'Creazione...' : 'Crea account'}
        </button>
        {serverError && <p className="text-sm text-brick">{serverError}</p>}
      </form>

      <p className="mt-6 text-center text-sm text-ink/60">
        Hai già un account?{' '}
        <Link href="/account/login" className="font-medium text-acid hover:text-acid-hover">
          Accedi
        </Link>
      </p>
    </main>
  );
}
