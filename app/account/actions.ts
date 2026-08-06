'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ActionResult } from '@/app/actions';
import { registerClient, verifyClientPassword } from '@/lib/clients';
import { CLIENT_SESSION_COOKIE, createClientSessionToken } from '@/lib/clientSession';
import { clientAuthFormSchema, clientRegisterFormSchema } from '@/lib/schemas';

const SESSION_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 giorni

async function setClientSessionCookie(phone: string): Promise<void> {
  const token = await createClientSessionToken(phone);
  cookies().set(CLIENT_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  });
}

// Come signInAction per l-admin: niente redirect() qui dentro, questa
// azione viene chiamata in modo imperativo da un componente client
// (handleSubmit), non come action= di un form nativo — redirect() non
// arriverebbe in modo affidabile al chiamante (bug gia' verificato altrove
// in questo progetto). Il reindirizzamento dopo il successo lo fa il
// componente client con router.push('/account').
export async function registerClientAction(input: unknown): Promise<ActionResult> {
  const parsed = clientRegisterFormSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const result = await registerClient(parsed.data.phone, parsed.data.password, parsed.data.name);
  if (!result.success) {
    return { success: false, error: result.reason };
  }

  await setClientSessionCookie(parsed.data.phone);
  return { success: true };
}

export async function loginClientAction(input: unknown): Promise<ActionResult> {
  const parsed = clientAuthFormSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const ok = await verifyClientPassword(parsed.data.phone, parsed.data.password);
  if (!ok) {
    // Messaggio generico a prescindere dal motivo esatto (numero
    // inesistente, senza password ancora, o password sbagliata): stesso
    // principio del login admin, non rivelare quale dei tre sia il caso.
    return { success: false, error: 'Numero o password non corretti.' };
  }

  await setClientSessionCookie(parsed.data.phone);
  return { success: true };
}

// Form nativo (nessun JS client): stesso motivo di signOutAction per
// l-admin, il logout non fallisce in un modo che il cliente debba vedere.
export async function logoutClientAction(): Promise<void> {
  cookies().delete(CLIENT_SESSION_COOKIE);
  redirect('/account/login');
}
