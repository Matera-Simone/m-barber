'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  clientPasswordResetFormSchema,
  clientPasswordResetRequestSchema,
  type ClientPasswordResetFormValues,
  type ClientPasswordResetRequestValues,
} from '@/lib/schemas';
import { requestPasswordResetAction, resetClientPasswordAction } from '../actions';

// Stesse classi delle altre pagine di autenticazione (login, registrati).
const inputClassName =
  'mt-1 block w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-base sm:text-sm text-ink placeholder:text-ink/40 focus:border-acid focus:outline-none focus:ring-2 focus:ring-acid/20';
const labelClassName = 'block text-sm font-medium text-ink/80';
const errorClassName = 'mt-1 text-sm text-brick';
const buttonClassName =
  'w-full rounded-lg bg-acid px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-acid-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-acid focus-visible:ring-offset-2 disabled:opacity-50';

// Due passi sulla stessa pagina (non due route separate): l'email
// raccolta al passo 1 serve anche al passo 2, portarla avanti come stato
// locale evita di doverla far ridigitare o passarla via URL.
export default function RecuperaPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [email, setEmail] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);
  const [isRedirecting, setIsRedirecting] = useState(false);

  const requestForm = useForm<ClientPasswordResetRequestValues>({
    resolver: zodResolver(clientPasswordResetRequestSchema),
  });

  const resetForm = useForm<ClientPasswordResetFormValues>({
    resolver: zodResolver(clientPasswordResetFormSchema),
  });

  const onRequestCode = async (values: ClientPasswordResetRequestValues) => {
    setServerError(null);
    const result = await requestPasswordResetAction(values);
    if (!result.success) {
      setServerError(result.error);
      return;
    }
    setEmail(values.email);
    resetForm.setValue('email', values.email);
    setStep('reset');
  };

  const onResetPassword = async (values: ClientPasswordResetFormValues) => {
    setServerError(null);
    const result = await resetClientPasswordAction(values);
    if (!result.success) {
      setServerError(result.error);
      return;
    }
    setIsRedirecting(true);
    router.push('/account/login');
  };

  if (step === 'reset') {
    const isBusy = resetForm.formState.isSubmitting || isRedirecting;
    return (
      // key="reset": senza, React riusa lo stesso <input> non controllato
      // del passo "email" (stessa posizione nell'albero) invece di
      // rimontarlo — bug reale riprodotto in test, il testo digitato al
      // passo 1 restava "appiccicato" al campo codice.
      <main key="reset" className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
        <h1 className="font-heading text-2xl text-ink">Inserisci il codice</h1>
        <p className="mt-1 text-sm text-ink/60">
          Ti abbiamo mandato un codice via email a {email}. Scade tra 10 minuti.
        </p>

        <form onSubmit={resetForm.handleSubmit(onResetPassword)} className="mt-8 space-y-5">
          <div>
            <label htmlFor="code" className={labelClassName}>
              Codice
            </label>
            <input
              id="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              {...resetForm.register('code')}
              className={inputClassName}
            />
            {resetForm.formState.errors.code && (
              <p className={errorClassName}>{resetForm.formState.errors.code.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className={labelClassName}>
              Nuova password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              {...resetForm.register('password')}
              className={inputClassName}
            />
            {resetForm.formState.errors.password && (
              <p className={errorClassName}>{resetForm.formState.errors.password.message}</p>
            )}
          </div>

          <button type="submit" disabled={isBusy} className={buttonClassName}>
            {isBusy ? 'Salvataggio...' : 'Reimposta password'}
          </button>
          {serverError && <p className="text-sm text-brick">{serverError}</p>}
        </form>

        <button
          type="button"
          onClick={() => {
            setServerError(null);
            setStep('email');
          }}
          className="mt-6 text-center text-sm text-acid hover:text-acid-hover"
        >
          Non hai ricevuto il codice? Riprova
        </button>
      </main>
    );
  }

  const isBusy = requestForm.formState.isSubmitting;

  return (
    <main key="email" className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <h1 className="font-heading text-2xl text-ink">Password dimenticata?</h1>
      <p className="mt-1 text-sm text-ink/60">
        Inserisci la tua email: ti mandiamo un codice per reimpostare la password.
      </p>

      {/* noValidate: stesso motivo di registrati/page.tsx, campo email. */}
      <form onSubmit={requestForm.handleSubmit(onRequestCode)} noValidate className="mt-8 space-y-5">
        <div>
          <label htmlFor="email" className={labelClassName}>
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="mario.rossi@esempio.it"
            {...requestForm.register('email')}
            className={inputClassName}
          />
          {requestForm.formState.errors.email && (
            <p className={errorClassName}>{requestForm.formState.errors.email.message}</p>
          )}
        </div>

        <button type="submit" disabled={isBusy} className={buttonClassName}>
          {isBusy ? 'Invio...' : 'Manda il codice'}
        </button>
        {serverError && <p className="text-sm text-brick">{serverError}</p>}
      </form>

      {/* Generico apposta (vale per chiunque, registrato o no): mai
          rivelare se un'email e' associata a un account. Serve ai clienti
          registrati prima che l'email diventasse obbligatoria, che senza
          email non possono ricevere nessun codice. */}
      <p className="mt-6 text-sm text-ink/60">
        Non ti arriva il codice? Controlla nello spam. Se non hai mai inserito un&apos;email nel tuo
        account, contatta il salone.
      </p>

      <p className="mt-6 text-center text-sm text-ink/60">
        <Link href="/account/login" className="font-medium text-acid hover:text-acid-hover">
          Torna al login
        </Link>
      </p>
    </main>
  );
}
