import bcrypt from 'bcryptjs';
import { supabase } from './supabase';

const CLIENTS_TABLE = 'clients';
const BCRYPT_SALT_ROUNDS = 12;

// null sia quando il numero non ha ancora una riga, sia quando ce l'ha ma
// senza nome: per il chiamante (il cancello su book_appointment) le due
// situazioni sono equivalenti, "cliente nuovo".
export async function getClientName(phoneNumber: string): Promise<string | null> {
  const { data, error } = await supabase
    .from(CLIENTS_TABLE)
    .select('name')
    .eq('phone_number', phoneNumber)
    .maybeSingle();

  if (error) {
    console.error('Errore nel caricare il cliente da Supabase:', error);
    return null;
  }

  return data?.name ?? null;
}

// Preferenza "avvisami quando si libera un posto" (colonna
// clients.freed_slot_alerts, default true): separata dall'iscrizione push
// perche' quella stessa iscrizione serve anche ai promemoria appuntamento.
// Disattivare la coda non deve spegnere i promemoria, e non potrebbe
// comunque passare dall'iscrizione: usePushSubscription la riattiva da
// solo se il permesso del browser e' ancora concesso. true anche su
// errore o riga mancante: e' il default della colonna, solo lo stato
// mostrato in Home, mai usato per decidere un invio (per quello vedi
// listPhonesWithFreedSlotAlertsDisabled).
export async function getFreedSlotAlertsEnabled(phoneNumber: string): Promise<boolean> {
  const { data, error } = await supabase
    .from(CLIENTS_TABLE)
    .select('freed_slot_alerts')
    .eq('phone_number', phoneNumber)
    .maybeSingle();

  if (error) {
    console.error('Errore nel caricare la preferenza "posto liberato" da Supabase:', error);
    return true;
  }

  return data?.freed_slot_alerts ?? true;
}

export async function setFreedSlotAlertsEnabled(phoneNumber: string, enabled: boolean): Promise<boolean> {
  const { error } = await supabase
    .from(CLIENTS_TABLE)
    .update({ freed_slot_alerts: enabled, updated_at: new Date().toISOString() })
    .eq('phone_number', phoneNumber);

  if (error) {
    console.error('Errore nel salvare la preferenza "posto liberato" su Supabase:', error);
    return false;
  }
  return true;
}

// null (non un Set vuoto) se la lettura fallisce: il chiamante
// (broadcastFreedSlot) non deve mai scambiare un errore per "nessuno ha
// disattivato", altrimenti avviserebbe proprio chi ha chiesto di non
// esserlo — il motivo per cui questa preferenza esiste.
export async function listPhonesWithFreedSlotAlertsDisabled(): Promise<Set<string> | null> {
  const { data, error } = await supabase
    .from(CLIENTS_TABLE)
    .select('phone_number')
    .eq('freed_slot_alerts', false);

  if (error) {
    console.error('Errore nel caricare chi ha disattivato gli avvisi "posto liberato" da Supabase:', error);
    return null;
  }

  return new Set((data ?? []).map((row: { phone_number: string }) => row.phone_number));
}

// null sia se il numero non ha ancora una riga, sia se non ha ancora
// impostato un'email (i clienti registrati prima che diventasse
// obbligatoria) — usata dal profilo per mostrare lo stato attuale e
// decidere se offrire "aggiungi" o "aggiorna".
export async function getClientEmail(phoneNumber: string): Promise<string | null> {
  const { data, error } = await supabase
    .from(CLIENTS_TABLE)
    .select('email')
    .eq('phone_number', phoneNumber)
    .maybeSingle();

  if (error) {
    console.error("Errore nel caricare l'email del cliente da Supabase:", error);
    return null;
  }

  return data?.email ?? null;
}

export async function upsertClientName(phoneNumber: string, name: string): Promise<boolean> {
  const { error } = await supabase.from(CLIENTS_TABLE).upsert({
    phone_number: phoneNumber,
    name,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    console.error('Errore nel salvare il nome del cliente su Supabase:', error);
    return false;
  }
  return true;
}

export type RegisterClientResult = { success: true } | { success: false; reason: string };

/**
 * Autenticazione minimale del cliente (non Supabase Auth), appoggiata
 * sulla stessa tabella clients gia' usata da WhatsApp/chat web: nessuna
 * verifica del numero di telefono, stesso livello di fiducia gia'
 * presente su quei due canali (chi scrive un numero e una password viene
 * considerato quella persona).
 *
 * Il nome e' un dato dell'account (chi sei), non della singola
 * prenotazione: si raccoglie qui, non altrove. Se la riga esiste gia'
 * (un cliente che ha scritto via WhatsApp/chat prima di registrarsi, con
 * o senza un nome dedotto da quella conversazione), il nome dato in
 * questo form e' piu' autorevole e lo sovrascrive — chi si registra sta
 * confermando attivamente chi e'.
 */
export async function registerClient(
  phoneNumber: string,
  password: string,
  name: string,
  email: string
): Promise<RegisterClientResult> {
  const { data: existing, error: lookupError } = await supabase
    .from(CLIENTS_TABLE)
    .select('password_hash')
    .eq('phone_number', phoneNumber)
    .maybeSingle();

  if (lookupError) {
    console.error('Errore nel controllare se il numero e gia registrato su Supabase:', lookupError);
    return { success: false, reason: 'Errore tecnico, riprova.' };
  }

  if (existing?.password_hash) {
    return { success: false, reason: 'Numero già registrato, prova ad accedere.' };
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  const { error: saveError } = await supabase.from(CLIENTS_TABLE).upsert({
    phone_number: phoneNumber,
    password_hash: passwordHash,
    name,
    email,
    updated_at: new Date().toISOString(),
  });

  if (saveError) {
    // 23505: vincolo UNIQUE su email violato — messaggio chiaro invece del
    // generico, stesso principio del controllo sul numero sopra.
    if (saveError.code === '23505') {
      return { success: false, reason: 'Questa email è già in uso su un altro account.' };
    }
    console.error('Errore nel salvare la password del cliente su Supabase:', saveError);
    return { success: false, reason: 'Errore tecnico, riprova.' };
  }

  return { success: true };
}

// false sia se il numero non esiste, sia se non ha ancora una password
// (si e' registrato solo scrivendo su WhatsApp/chat, mai completato la
// registrazione con password): il chiamante non deve distinguere i due
// casi nel messaggio d'errore, stesso principio del login admin (mai
// rivelare se e' il numero o la password a essere sbagliati).
// Elimina l'account cliente stesso (nome, password_hash, timestamp): non
// c'e' un utente Supabase Auth separato da rimuovere, l'autenticazione
// cliente e' interamente questa riga (vedi commento in cima al file) —
// cancellarla e' di per se' "eliminare l'account di autenticazione".
// Va chiamata per ultima da chi orchestra la cancellazione (dopo aver
// gia' rimosso prenotazioni/eventi/cronologia collegati), cosi' un
// fallimento qui non lascia quei dati orfani senza l'account che li
// possedeva.
export async function deleteClient(phoneNumber: string): Promise<boolean> {
  const { error } = await supabase.from(CLIENTS_TABLE).delete().eq('phone_number', phoneNumber);

  if (error) {
    console.error("Errore nell'eliminare l'account cliente su Supabase:", error);
    return false;
  }
  return true;
}

export async function verifyClientPassword(phoneNumber: string, password: string): Promise<boolean> {
  const { data, error } = await supabase
    .from(CLIENTS_TABLE)
    .select('password_hash')
    .eq('phone_number', phoneNumber)
    .maybeSingle();

  if (error || !data?.password_hash) {
    return false;
  }

  return bcrypt.compare(password, data.password_hash);
}

// L'email e' opzionale (esistente prima di questo campo: gia' registrati
// senza email), quindi il chiamante deve poterla impostare/aggiornare da
// solo, autenticato (vedi updateClientEmailAction) — non solo in
// registrazione.
export async function updateClientEmail(phoneNumber: string, email: string): Promise<UpdateClientEmailResult> {
  const { error } = await supabase
    .from(CLIENTS_TABLE)
    .update({ email, updated_at: new Date().toISOString() })
    .eq('phone_number', phoneNumber);

  if (error) {
    if (error.code === '23505') {
      return { success: false, reason: 'Questa email è già in uso su un altro account.' };
    }
    console.error("Errore nel salvare l'email del cliente su Supabase:", error);
    return { success: false, reason: 'Errore tecnico, riprova.' };
  }

  return { success: true };
}

export type UpdateClientEmailResult = { success: true } | { success: false; reason: string };

// Il recupero password e' interamente basato sull'email (non sul
// telefono): WhatsApp Business e' rimasto in modalita' sandbox di Meta
// per tutto questo tempo (mai verificato/pubblicato), quindi puo'
// scrivere solo a numeri di test — inutilizzabile per clienti reali
// (scoperto con un test dal vivo: l'API accettava l'invio ma nulla
// arrivava mai). L'email, mandata da un account Gmail dedicato via SMTP
// (lib/email.ts), non ha questo limite. Il codice non viene mai salvato
// in chiaro: hashato con bcrypt come la password stessa (reset_code_hash),
// con una scadenza di 10 minuti (reset_code_expires_at). Richiedere un
// nuovo codice sovrascrive quello precedente, che smette cosi' di essere
// valido — comportamento atteso ("rimandami il codice"), non un bug.
const PASSWORD_RESET_CODE_TTL_MS = 10 * 60 * 1000;

function generateSixDigitCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

// Solo per i log: abbastanza per riconoscere l'indirizzo confrontandolo
// con quello che il cliente dice di aver scritto, senza lasciare l'email
// intera nei log di Vercel.
function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  return `${local.slice(0, 2)}***@${domain ?? ''}`;
}

// null sia se l'email non e' associata a nessun account, sia se
// quell'account non ha ancora una password (solo WhatsApp/chat, mai
// registrato): il chiamante non deve poter distinguere i due casi — mai
// rivelare se un'email e' registrata. Distinti pero' nei log lato server:
// un cliente registrato prima che l'email fosse obbligatoria (email NULL)
// chiedeva il codice e non riceveva nulla, senza nessuna traccia nei log
// — bug reale in produzione, diagnosticato solo a mano su Supabase.
export async function generatePasswordResetCode(email: string): Promise<string | null> {
  const { data, error } = await supabase
    .from(CLIENTS_TABLE)
    .select('password_hash')
    .eq('email', email)
    .maybeSingle();

  if (error) {
    console.error('Errore nel cercare l-email per il recupero password su Supabase:', error);
    return null;
  }

  if (!data) {
    console.warn(`Recupero password: nessun account con email ${maskEmail(email)}, nessun codice inviato.`);
    return null;
  }

  if (!data.password_hash) {
    console.warn(`Recupero password: account con email ${maskEmail(email)} senza password, nessun codice inviato.`);
    return null;
  }

  const code = generateSixDigitCode();
  const codeHash = await bcrypt.hash(code, BCRYPT_SALT_ROUNDS);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_CODE_TTL_MS).toISOString();

  const { error: saveError } = await supabase
    .from(CLIENTS_TABLE)
    .update({ reset_code_hash: codeHash, reset_code_expires_at: expiresAt })
    .eq('email', email);

  if (saveError) {
    console.error('Errore nel salvare il codice di recupero password su Supabase:', saveError);
    return null;
  }

  return code;
}

export type CompletePasswordResetResult = { success: true } | { success: false; reason: string };

// Verifica e consumo del codice in un solo passaggio (non due funzioni
// separate "verifica" + "aggiorna"): un codice valido va usato una volta
// sola, verificarlo senza consumarlo aprirebbe una finestra in cui lo
// stesso codice potrebbe essere riusato piu' volte prima di scadere.
export async function completePasswordReset(
  email: string,
  code: string,
  newPassword: string
): Promise<CompletePasswordResetResult> {
  const { data, error } = await supabase
    .from(CLIENTS_TABLE)
    .select('reset_code_hash, reset_code_expires_at')
    .eq('email', email)
    .maybeSingle();

  if (error || !data?.reset_code_hash || !data.reset_code_expires_at) {
    return { success: false, reason: 'Codice non valido o scaduto.' };
  }

  if (new Date(data.reset_code_expires_at).getTime() < Date.now()) {
    return { success: false, reason: 'Codice scaduto, richiedine uno nuovo.' };
  }

  const codeMatches = await bcrypt.compare(code, data.reset_code_hash);
  if (!codeMatches) {
    return { success: false, reason: 'Codice non valido o scaduto.' };
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
  const { error: updateError } = await supabase
    .from(CLIENTS_TABLE)
    .update({
      password_hash: passwordHash,
      reset_code_hash: null,
      reset_code_expires_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('email', email);

  if (updateError) {
    console.error('Errore nel salvare la nuova password su Supabase:', updateError);
    return { success: false, reason: 'Errore tecnico, riprova.' };
  }

  return { success: true };
}
