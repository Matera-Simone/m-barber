import { createBrowserClient } from '@supabase/ssr';

// Solo anon key (mai la service role, principio del progetto): usato dal
// riquadro "vivo" della dashboard per sottoscriversi ai cambiamenti reali
// della tabella appointments via Supabase Realtime, protetto dalla policy
// RLS "Authenticated users can read appointments" (sola lettura) invece
// che dalla service role — la sessione di login del professionista, gia'
// nei cookie, e' condivisa automaticamente da createBrowserClient.
export function getSupabaseBrowserClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
