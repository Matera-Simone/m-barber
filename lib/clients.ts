import { supabase } from './supabase';

const CLIENTS_TABLE = 'clients';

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
