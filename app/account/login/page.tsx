'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { clientAuthFormSchema, type ClientAuthFormValues } from '@/lib/schemas';
import { loginClientAction } from '../actions';

const inputClassName =
  'mt-1 block w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-base sm:text-sm text-ink placeholder:text-ink/40 focus:border-acid focus:outline-none focus:ring-2 focus:ring-acid/20';
const labelClassName = 'block text-sm font-medium text-ink/80';
const errorClassName = 'mt-1 text-sm text-brick';

export default function AccountLoginPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [isRedirecting, setIsRedirecting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ClientAuthFormValues>({
    resolver: zodResolver(clientAuthFormSchema),
  });

  const onSubmit = async (values: ClientAuthFormValues) => {
    setServerError(null);
    const result = await loginClientAction(values);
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
      <h1 className="font-heading text-2xl text-ink">Accedi</h1>
      <p className="mt-1 text-sm text-ink/60">Numero di telefono e password.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-5">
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
          <Link
            href="/account/recupera-password"
            className="mt-1 inline-block text-sm text-acid hover:text-acid-hover"
          >
            Password dimenticata?
          </Link>
        </div>

        <button
          type="submit"
          disabled={isBusy}
          className="w-full rounded-lg bg-acid px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-acid-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-acid focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {isBusy ? 'Accesso...' : 'Accedi'}
        </button>
        {serverError && <p className="text-sm text-brick">{serverError}</p>}
      </form>

      <p className="mt-6 text-center text-sm text-ink/60">
        Non hai ancora un account?{' '}
        <Link href="/account/registrati" className="font-medium text-acid hover:text-acid-hover">
          Crea account
        </Link>
      </p>
    </main>
  );
}
