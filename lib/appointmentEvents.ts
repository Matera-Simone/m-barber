import { supabase } from './supabase';

const APPOINTMENT_EVENTS_TABLE = 'appointment_events';

export type AppointmentEventType = 'created' | 'rescheduled' | 'cancelled';
// 'client_chat': cliente via WhatsApp/chat AI. 'client_account': cliente
// via /account (bottoni). 'admin': il professionista stesso — solo la
// correzione di bookkeeping quando ha gia' cancellato l'evento a mano su
// Calendar (mai una scrittura vera su Calendar da parte sua).
export type AppointmentEventActor = 'client_chat' | 'client_account' | 'admin';

export interface AppointmentEventInput {
  businessId: string;
  eventType: AppointmentEventType;
  actor: AppointmentEventActor;
  phoneNumber: string;
  clientName: string | null;
  serviceName: string;
  startTime: string;
  // Solo per 'rescheduled': l'orario da cui l'appuntamento e' stato
  // spostato, cosi' un resoconto puo' dire "da X a Y", non solo "spostato".
  previousStartTime?: string | null;
}

/**
 * Registra un evento (prenotato/spostato/cancellato) per il resoconto
 * dell'admin — CLAUDE.md, nessuna cronologia esisteva finora: uno
 * spostamento sovrascriveva l'orario sul posto, una cancellazione
 * imposta solo status='cancelled', senza mai registrare chi e quando.
 * Scrittura accessoria: mai bloccare o far fallire la scrittura reale
 * (Calendar/appointments) per un log che fallisce, stesso principio di
 * notifyOwner — solo loggato in caso di errore.
 */
export async function logAppointmentEvent(input: AppointmentEventInput): Promise<void> {
  const { error } = await supabase.from(APPOINTMENT_EVENTS_TABLE).insert({
    business_id: input.businessId,
    event_type: input.eventType,
    actor: input.actor,
    phone_number: input.phoneNumber,
    client_name: input.clientName,
    service_name: input.serviceName,
    start_time: input.startTime,
    previous_start_time: input.previousStartTime ?? null,
  });

  if (error) {
    console.error("Errore nel registrare l'evento appuntamento su Supabase:", error);
  }
}

// Per la cancellazione account: l'utente ha chiesto esplicitamente di
// rimuovere anche queste righe (non solo anonimizzarle), pur essendo il
// log usato per il resoconto dell'admin — decisione consapevole,
// verificata con l'utente prima di implementarla, non presa da sola qui.
export async function deleteAppointmentEventsForPhone(phoneNumber: string): Promise<boolean> {
  const { error } = await supabase
    .from(APPOINTMENT_EVENTS_TABLE)
    .delete()
    .eq('phone_number', phoneNumber);

  if (error) {
    console.error("Errore nell'eliminare gli eventi appuntamento del cliente su Supabase:", error);
    return false;
  }
  return true;
}

export interface AppointmentEventRecord {
  eventType: AppointmentEventType;
  actor: AppointmentEventActor;
  phoneNumber: string;
  clientName: string | null;
  serviceName: string;
  startTime: string;
  previousStartTime: string | null;
  createdAt: string;
}

// Tetto ragionevole per un singolo salone: abbastanza da coprire mesi di
// attivita' senza dover paginare, ma senza scaricare l'intera tabella nel
// prompt del modello all'infinito.
const RECENT_EVENTS_LIMIT = 300;

export async function listRecentAppointmentEvents(
  businessId: string
): Promise<AppointmentEventRecord[]> {
  const { data, error } = await supabase
    .from(APPOINTMENT_EVENTS_TABLE)
    .select(
      'event_type, actor, phone_number, client_name, service_name, start_time, previous_start_time, created_at'
    )
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
    .limit(RECENT_EVENTS_LIMIT);

  if (error) {
    console.error("Errore nel caricare gli eventi appuntamento da Supabase:", error);
    return [];
  }

  return (data ?? []).map((row) => ({
    eventType: row.event_type,
    actor: row.actor,
    phoneNumber: row.phone_number,
    clientName: row.client_name,
    serviceName: row.service_name,
    startTime: row.start_time,
    previousStartTime: row.previous_start_time,
    createdAt: row.created_at,
  }));
}
