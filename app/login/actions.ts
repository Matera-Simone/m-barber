'use server';

import { redirect } from 'next/navigation';
import type { ActionResult } from '@/app/actions';
import { loginFormSchema } from '@/lib/schemas';
import { createSupabaseServerClient } from '@/lib/supabaseAuth';

// Come i form business: React Hook Form chiama questa funzione con un
// oggetto tipizzato, non FormData, cosi' il resolver di Zod lato client e
// questa validazione lato server condividono lo stesso schema.
//
// Niente redirect() qui dentro, a differenza di signOutAction: questa
// azione viene chiamata in modo imperativo da un componente client
// (handleSubmit), non come action= di un form nativo. redirect() dentro
// un'azione invocata cosi' non arriva in modo affidabile al chiamante come
// redirect — bug verificato: il client riceve `result` undefined invece
// dell'oggetto atteso, e `result.success` esplode. Il reindirizzamento
// dopo un login riuscito lo fa il componente client con router.push('/').
export async function signInAction(input: unknown): Promise<ActionResult> {
  const parsed = loginFormSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    // Messaggio generico a prescindere dal motivo esatto (utente
    // inesistente vs password sbagliata): non dare a chi tenta l'accesso
    // un segnale su quale dei due sia corretto.
    return { success: false, error: 'Email o password non corretti.' };
  }

  return { success: true };
}

// Form nativo (nessun JS client, come le azioni di ServicesSection): non
// c'e' nulla da validare o da mostrare in caso di errore, il logout non
// fallisce in un modo che il cliente debba vedere.
export async function signOutAction(): Promise<void> {
  const supabase = createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}
