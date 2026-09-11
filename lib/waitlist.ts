import { supabase } from './supabase';

const WAITLIST_TABLE = 'waitlist_entries';

export interface WaitlistEntry {
  id: string;
  phoneNumber: string;
  clientName: string | null;
  serviceId: string;
  serviceName: string;
  durationMinutes: number;
  startTime: string;
  status: 'active' | 'notified';
  createdAt: string;
}

function mapRow(row: {
  id: string;
  phone_number: string;
  client_name: string | null;
  service_id: string;
  service_name: string;
  duration_minutes: number;
  start_time: string;
  status: 'active' | 'notified';
  created_at: string;
}): WaitlistEntry {
  return {
    id: row.id,
    phoneNumber: row.phone_number,
    clientName: row.client_name ?? null,
    serviceId: row.service_id,
    serviceName: row.service_name,
    durationMinutes: row.duration_minutes,
    startTime: row.start_time,
    status: row.status,
    createdAt: row.created_at,
  };
}

const WAITLIST_COLUMNS =
  'id, phone_number, client_name, service_id, service_name, duration_minutes, start_time, status, created_at';

/**
 * Vero se questo cliente ha gia' una richiesta attiva per lo stesso
 * servizio e lo stesso istante esatto: joinWaitlistAction la richiama
 * prima di inserire, cosi' un doppio tocco accidentale (o una nuova
 * visita alla stessa schermata) non crea righe duplicate per la stessa
 * identica richiesta.
 */
export async function findActiveWaitlistEntry(
  phoneNumber: string,
  serviceId: string,
  startTime: string
): Promise<WaitlistEntry | null> {
  const { data, error } = await supabase
    .from(WAITLIST_TABLE)
    .select(WAITLIST_COLUMNS)
    .eq('phone_number', phoneNumber)
    .eq('service_id', serviceId)
    .eq('start_time', startTime)
    .eq('status', 'active')
    .maybeSingle();

  if (error) {
    console.error('Errore nel cercare una richiesta esistente in lista d-attesa su Supabase:', error);
    return null;
  }
  return data ? mapRow(data) : null;
}

export async function insertWaitlistEntry(params: {
  businessId: string;
  phoneNumber: string;
  clientName: string | null;
  serviceId: string;
  serviceName: string;
  durationMinutes: number;
  startTime: string;
}): Promise<boolean> {
  const { error } = await supabase.from(WAITLIST_TABLE).insert({
    business_id: params.businessId,
    phone_number: params.phoneNumber,
    client_name: params.clientName,
    service_id: params.serviceId,
    service_name: params.serviceName,
    duration_minutes: params.durationMinutes,
    start_time: params.startTime,
    status: 'active',
  });

  if (error) {
    console.error('Errore nel salvare la richiesta in lista d-attesa su Supabase:', error);
    return false;
  }
  return true;
}

// Per la sezione "Le tue richieste in lista d'attesa" nella Home cliente:
// sia le richieste ancora attive sia quelle gia' notificate (il cliente
// deve continuare a vederle finche' non prenota o annulla lui stesso — non
// spariscono da sole appena notificate). Un orario ormai passato non ha
// piu' senso da mostrare: filtrato qui, non lasciato al chiamante.
export async function findVisibleWaitlistEntries(phoneNumber: string): Promise<WaitlistEntry[]> {
  const { data, error } = await supabase
    .from(WAITLIST_TABLE)
    .select(WAITLIST_COLUMNS)
    .eq('phone_number', phoneNumber)
    .in('status', ['active', 'notified'])
    .gt('start_time', new Date().toISOString())
    .order('start_time', { ascending: true });

  if (error) {
    console.error('Errore nel caricare le richieste in lista d-attesa su Supabase:', error);
    return [];
  }
  return (data ?? []).map(mapRow);
}

// Per il cron: solo le richieste ancora attive (mai gia' notificate) e con
// un orario ancora futuro — una gia' passata senza essere stata notificata
// non ha piu' senso da controllare, resta semplicemente ignorata (non e'
// compito di questa funzione ripulirla).
export async function findActiveWaitlistEntriesForBusiness(businessId: string): Promise<WaitlistEntry[]> {
  const { data, error } = await supabase
    .from(WAITLIST_TABLE)
    .select(WAITLIST_COLUMNS)
    .eq('business_id', businessId)
    .eq('status', 'active')
    .gt('start_time', new Date().toISOString());

  if (error) {
    console.error('Errore nel caricare le richieste in lista d-attesa su Supabase:', error);
    return [];
  }
  return (data ?? []).map(mapRow);
}

export async function markWaitlistEntryNotified(id: string): Promise<boolean> {
  const { error } = await supabase
    .from(WAITLIST_TABLE)
    .update({ status: 'notified', notified_at: new Date().toISOString() })
    .eq('id', id);

  if (error) {
    console.error('Errore nel segnare la richiesta in lista d-attesa come notificata su Supabase:', error);
    return false;
  }
  return true;
}

// phoneNumber nella clausola, non solo id: un cliente autenticato deve
// poter cancellare solo le proprie richieste, mai quella di un altro
// numero indovinando/passando un id — stesso principio di sicurezza gia'
// applicato a cancelAppointmentRecord (che pero' non ne ha bisogno, perche'
// l'id gli arriva gia' filtrato da findActiveAppointments sullo stesso
// numero; qui l'id arriva invece direttamente dal client).
export async function cancelWaitlistEntry(id: string, phoneNumber: string): Promise<boolean> {
  const { error } = await supabase.from(WAITLIST_TABLE).delete().eq('id', id).eq('phone_number', phoneNumber);

  if (error) {
    console.error('Errore nel cancellare la richiesta in lista d-attesa su Supabase:', error);
    return false;
  }
  return true;
}

// Per la cancellazione account (stesso principio di deleteAppointmentsForPhone
// in lib/appointments.ts): dato del cliente, va rimosso per davvero.
export async function deleteWaitlistEntriesForPhone(phoneNumber: string): Promise<boolean> {
  const { error } = await supabase.from(WAITLIST_TABLE).delete().eq('phone_number', phoneNumber);

  if (error) {
    console.error('Errore nel eliminare le richieste in lista d-attesa del cliente su Supabase:', error);
    return false;
  }
  return true;
}
