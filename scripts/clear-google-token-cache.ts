/**
 * Script una tantum: azzera la cache dell'access token OAuth Google
 * (businesses.google_access_token/google_access_token_expires_at) senza
 * toccare il refresh token. Serve quando il refresh token e' stato
 * rigenerato ma un access token vecchio, ancora "valido" per i prossimi
 * minuti secondo la sua scadenza, resta in cache e viene riusato al posto
 * di rifare lo scambio con il nuovo refresh token (bug reale: dopo aver
 * corretto GOOGLE_REFRESH_TOKEN a seguito di un consenso con l'account
 * Google sbagliato, il calendario continuava a mostrare tutti gli slot
 * liberi perche' l'access token in cache apparteneva ancora al vecchio
 * account, non scaduto per un'altra ora).
 *
 * Uso: tsx --env-file-if-exists=.env.local scripts/clear-google-token-cache.ts
 */
import { supabase } from '../lib/supabase';

async function main() {
  const { data, error } = await supabase
    .from('businesses')
    .update({ google_access_token: null, google_access_token_expires_at: null })
    .not('id', 'is', null)
    .select('id');

  if (error) {
    console.error('Errore nell\'azzerare la cache del token:', error);
    process.exit(1);
  }

  console.log(`Cache azzerata per ${data?.length ?? 0} riga/righe businesses.`);
}

main();
