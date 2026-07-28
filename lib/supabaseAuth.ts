import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

// Client Supabase per l'autenticazione, con la anon key — mai la service
// role key, che resta solo in lib/supabase.ts per leggere/scrivere i dati
// del salone: i due client non vanno mai mescolati, quello di sessione non
// deve avere gli stessi permessi di quello dati. Usa i cookie della
// richiesta corrente per leggere/rinnovare la sessione di login del
// professionista (Server Component o Server Action).
export function createSupabaseServerClient() {
  const cookieStore = cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Chiamato da un Server Component (non da una Server Action o
            // un route handler): non puo' scrivere cookie, e va bene cosi'
            // — e' il middleware a occuparsi di rinnovare la sessione a
            // ogni richiesta.
          }
        },
      },
    }
  );
}
