'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import { loginFormSchema, type LoginFormValues } from '@/lib/schemas';
import { signInAction } from './actions';

// text-base (16px) sotto sm, non text-sm: sotto i 16px iOS Safari zooma
// automaticamente l'intera pagina quando si tocca un input — bug reale
// verificato, particolarmente grave qui perche' e' la primissima pagina
// toccata su mobile.
const inputClassName =
  'mt-1 block w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-base sm:text-sm text-ink placeholder:text-ink/40 focus:border-rust focus:outline-none focus:ring-2 focus:ring-rust/20';
const labelClassName = 'block text-sm font-medium text-ink/80';
const errorClassName = 'mt-1 text-sm text-brick';

export default function LoginPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  // isSubmitting di React Hook Form torna false appena onSubmit termina,
  // cioe' subito dopo aver chiamato router.push('/') — non quando la
  // navigazione vera e propria e' completata. In quella finestra il
  // pulsante si riattiverebbe mentre si e' ancora sulla pagina di login,
  // esponendo a un doppio tocco/click accidentale che invierebbe una
  // seconda richiesta di login. isRedirecting resta vero da li' in poi,
  // per tutta la durata di quella finestra.
  const [isRedirecting, setIsRedirecting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    const result = await signInAction(values);
    if (!result.success) {
      setServerError(result.error);
      return;
    }
    // Il redirect lo facciamo qui, non dentro signInAction: redirect()
    // chiamato da un'azione invocata in modo imperativo (non un form
    // action= nativo) non arriva in modo affidabile al chiamante — bug
    // riprodotto, result risultava undefined e result.success esplodeva.
    setIsRedirecting(true);
    router.push('/');
  };

  const isBusy = isSubmitting || isRedirecting;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <h1 className="font-heading text-2xl text-ink">Accedi</h1>
      <p className="mt-1 text-sm text-ink/60">Configurazione del salone — area riservata.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-5">
        <div>
          <label htmlFor="email" className={labelClassName}>
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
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
            autoComplete="current-password"
            {...register('password')}
            className={inputClassName}
          />
          {errors.password && <p className={errorClassName}>{errors.password.message}</p>}
        </div>

        <button
          type="submit"
          disabled={isBusy}
          className="w-full rounded-lg bg-rust px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-rust-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-rust focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {isBusy ? 'Accesso...' : 'Accedi'}
        </button>
        {serverError && <p className="text-sm text-brick">{serverError}</p>}
      </form>
    </main>
  );
}
