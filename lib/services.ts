import { supabase } from './supabase';

const SERVICES_TABLE = 'services';

export interface ServiceRecord {
  id: string;
  name: string;
  durationMinutes: number;
}

export async function listServices(businessId: string): Promise<ServiceRecord[]> {
  const { data, error } = await supabase
    .from(SERVICES_TABLE)
    .select('id, name, duration_minutes')
    .eq('business_id', businessId)
    .order('name', { ascending: true });

  if (error) {
    console.error('Errore nel caricare i servizi da Supabase:', error);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    durationMinutes: row.duration_minutes,
  }));
}

export async function createService(
  businessId: string,
  input: { name: string; durationMinutes: number }
): Promise<boolean> {
  const { error } = await supabase.from(SERVICES_TABLE).insert({
    business_id: businessId,
    name: input.name,
    duration_minutes: input.durationMinutes,
  });

  if (error) {
    console.error('Errore nel creare il servizio su Supabase:', error);
    return false;
  }
  return true;
}

export async function updateService(
  id: string,
  input: { name: string; durationMinutes: number }
): Promise<boolean> {
  const { error } = await supabase
    .from(SERVICES_TABLE)
    .update({ name: input.name, duration_minutes: input.durationMinutes })
    .eq('id', id);

  if (error) {
    console.error("Errore nell'aggiornare il servizio su Supabase:", error);
    return false;
  }
  return true;
}

export async function deleteService(id: string): Promise<boolean> {
  const { error } = await supabase.from(SERVICES_TABLE).delete().eq('id', id);

  if (error) {
    console.error("Errore nell'eliminare il servizio su Supabase:", error);
    return false;
  }
  return true;
}
