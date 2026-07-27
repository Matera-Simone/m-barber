import { createClient } from '@supabase/supabase-js';

// Client server-side, con la service role key: legge e scrive lo stato
// della conversazione (tabella conversation_sessions), che contiene dati
// reali dei clienti e non deve essere raggiungibile con la anon key
// pubblica (la tabella infatti ha RLS abilitata senza policy per
// anon/authenticated).
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);
