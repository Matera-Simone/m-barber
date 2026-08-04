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
 * Se la riga esiste ma senza password_hash (un cliente che ha gia'
 * scritto via WhatsApp/chat prima di registrarsi), l'upsert aggiorna solo
 * quella colonna, riusando lo storico (name, updated_at precedente)
 * gia' presente — non lo sovrascrive, upsert scrive solo le colonne
 * passate qui, stesso comportamento di upsertClientName sopra.
 */
export async function registerClient(
  phoneNumber: string,
  password: string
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
    updated_at: new Date().toISOString(),
  });

  if (saveError) {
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
