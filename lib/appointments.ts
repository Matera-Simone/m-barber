import { addDaysToDayKey, toDayKey, zonedTimeToUtcMillis } from './dateFormat';
import {
  RECENT_APPOINTMENTS_COLUMNS,
  mapRecentAppointmentRow,
  todayRangeIso,
  type RecentAppointmentItem,
} from './recentAppointments';
import { supabase } from './supabase';

export { type RecentAppointmentItem };

const APPOINTMENTS_TABLE = 'appointments';

export interface AppointmentRecord {
  id: string;
  serviceName: string;
  durationMinutes: number;
  calendarEventId: string;
  startTime: string;
}

/**
 * Restituisce true/false invece di limitarsi a loggare: se questa scrittura
 * fallisce dopo che il calendario ha gia' accettato l'appuntamento, il
 * chiamante deve saperlo per avvisare il professionista — l'evento
 * esisterebbe solo su Calendar, invisibile a reschedule/cancel che cercano
 * per numero di telefono in questa tabella.
 */
export async function insertAppointment(params: {
  businessId: string;
  phoneNumber: string;
  serviceName: string;
  durationMinutes: number;
  calendarEventId: string;
  startTime: string;
  endTime: string;
  // Fotografia del nome al momento della prenotazione, come gia' facciamo
  // per servizio e durata: null per i clienti il cui nome non e' (ancora)
  // noto non dovrebbe piu' succedere una volta attivo il cancello su
  // book_appointment, ma il campo resta nullable per le righe gia' esistenti.
  clientName: string | null;
}): Promise<boolean> {
  const { error } = await supabase.from(APPOINTMENTS_TABLE).insert({
    business_id: params.businessId,
    phone_number: params.phoneNumber,
    service_name: params.serviceName,
    duration_minutes: params.durationMinutes,
    calendar_event_id: params.calendarEventId,
    start_time: params.startTime,
    end_time: params.endTime,
    client_name: params.clientName,
    status: 'confirmed',
  });

  if (error) {
    console.error("Errore nel salvare l'appuntamento su Supabase:", error);
    return false;
  }
  return true;
}

// Esportata: riusata anche dalla dashboard cliente (/account) per
// mostrare "Prossimo appuntamento" e la lista delle prenotazioni future
// — stessa query, stesso ordinamento cronologico crescente, mai
// duplicata tra il motore di reschedule/cancel e la UI.
export async function findActiveAppointments(phoneNumber: string): Promise<AppointmentRecord[]> {
  const { data, error } = await supabase
    .from(APPOINTMENTS_TABLE)
    .select('id, service_name, duration_minutes, calendar_event_id, start_time')
    .eq('phone_number', phoneNumber)
    .eq('status', 'confirmed')
    .gt('start_time', new Date().toISOString())
    .order('start_time', { ascending: true });

  if (error) {
    console.error('Errore nel cercare gli appuntamenti su Supabase:', error);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    serviceName: row.service_name,
    durationMinutes: row.duration_minutes,
    calendarEventId: row.calendar_event_id,
    startTime: row.start_time,
  }));
}

// Per la dashboard cliente (sezioni "Ultimo appuntamento" e "Prenota di
// nuovo"): a differenza di findActiveAppointments, guarda solo il passato,
// piu' recente prima. limit tiene la query leggera — la dashboard non ha
// bisogno di tutto lo storico, solo degli ultimi per dedurre servizi
// usati di frequente.
export async function findPastAppointments(
  phoneNumber: string,
  limit: number
): Promise<AppointmentRecord[]> {
  const { data, error } = await supabase
    .from(APPOINTMENTS_TABLE)
    .select('id, service_name, duration_minutes, calendar_event_id, start_time')
    .eq('phone_number', phoneNumber)
    .eq('status', 'confirmed')
    .lte('start_time', new Date().toISOString())
    .order('start_time', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Errore nel cercare gli appuntamenti passati su Supabase:', error);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    serviceName: row.service_name,
    durationMinutes: row.duration_minutes,
    calendarEventId: row.calendar_event_id,
    startTime: row.start_time,
  }));
}

// Regola del salone (non del motore): un cliente non puo' avere piu' di un
// appuntamento attivo nello stesso giorno di calendario. Riusa
// findActiveAppointments (stessa query gia' testata) invece di scrivere
// un secondo filtro Supabase — un solo posto dove vive "quali sono gli
// appuntamenti attivi di questo cliente". Il confronto e' sul giorno nel
// fuso del salone (toDayKey), non sulla sola data UTC: un appuntamento
// delle 23:30 UTC puo' cadere nel giorno successivo nel fuso locale.
export async function hasActiveAppointmentOnDay(
  phoneNumber: string,
  dayKey: string,
  timezone: string
): Promise<boolean> {
  const appointments = await findActiveAppointments(phoneNumber);
  return appointments.some((a) => toDayKey(new Date(a.startTime), timezone) === dayKey);
}

export type AppointmentLookupResult =
  | { status: 'none' }
  | { status: 'ambiguous'; candidates: AppointmentRecord[] }
  // Due o piu' appuntamenti attivi condividono esattamente servizio e
  // orario (es. duplicati creati da un bug di deduplicazione a monte):
  // indistinguibili in una conversazione, nessuna domanda di chiarimento
  // potrebbe mai isolarne uno con genuina certezza. Distinto da
  // 'ambiguous' apposta, cosi' il chiamante non tenta una disambiguazione
  // strutturalmente impossibile e sa di dover escalare onestamente.
  | { status: 'unresolvable'; candidates: AppointmentRecord[] }
  | { status: 'found'; appointment: AppointmentRecord };

function duplicateGroup(
  appointments: AppointmentRecord[],
  target: AppointmentRecord
): AppointmentRecord[] {
  return appointments.filter(
    (a) =>
      a.serviceName === target.serviceName &&
      new Date(a.startTime).getTime() === new Date(target.startTime).getTime()
  );
}

/**
 * Il cliente non specifica MAI un id di appuntamento: reschedule/cancel lo
 * cercano per numero di telefono. Zero o piu' di un risultato non bastano
 * per agire da soli — il chiamante decide cosa dire al cliente in questi
 * due casi, qui restituiamo solo il fatto (le candidate complete, non gia'
 * formattate: la presentazione al modello — inclusa la conversione di
 * fuso orario per la visualizzazione — spetta al chiamante, che conosce la
 * configurazione del salone).
 *
 * appointmentRef e' l'id che il cliente ha gia' disambiguato in un turno
 * precedente (quando ne aveva piu' di uno attivo): confronto esatto per
 * stringa, nessun parsing di date o fuso orario coinvolto. Se combacia con
 * esattamente un appuntamento, lo restituiamo direttamente, bypassando
 * l'ambiguita'. Se non combacia con nulla (es. riferimento non valido),
 * ricadiamo sulla logica generale invece di bloccarci silenziosamente.
 *
 * In entrambi i punti (con o senza appointmentRef) controlliamo anche se
 * l'appuntamento risolto fa parte di un gruppo di duplicati (stesso
 * servizio, stesso orario): anche se l'id isola tecnicamente una riga
 * precisa, non abbiamo modo di sapere se la scelta del modello riflette
 * davvero l'intenzione del cliente o e' solo un tentativo — nessuna
 * domanda in chat potrebbe mai confermarlo con certezza, quindi e' piu'
 * sicuro dichiararlo esplicitamente irrisolvibile che agire in autonomia.
 */
export async function findUniqueActiveAppointment(
  phoneNumber: string,
  appointmentRef?: string
): Promise<AppointmentLookupResult> {
  const appointments = await findActiveAppointments(phoneNumber);

  if (appointmentRef) {
    const matching = appointments.filter((a) => a.id === appointmentRef);
    if (matching.length === 1) {
      const group = duplicateGroup(appointments, matching[0]);
      if (group.length > 1) {
        return { status: 'unresolvable', candidates: group };
      }
      return { status: 'found', appointment: matching[0] };
    }
  }

  if (appointments.length === 0) return { status: 'none' };
  if (appointments.length > 1) {
    // Se TUTTI gli appuntamenti attivi sono duplicati tra loro, non ha
    // senso nemmeno tentare una domanda di chiarimento (nessun dettaglio
    // potrebbe differenziarli per il cliente): meglio dichiararlo
    // irrisolvibile subito. Se invece e' un caso misto (es. due duplicati
    // piu' uno diverso), l'ambiguita' resta gestibile — se la scelta del
    // cliente finisce comunque su uno dei due duplicati, il controllo
    // sopra (via appointmentRef, in un turno successivo) lo intercettera'.
    if (duplicateGroup(appointments, appointments[0]).length === appointments.length) {
      return { status: 'unresolvable', candidates: appointments };
    }
    return { status: 'ambiguous', candidates: appointments };
  }
  return { status: 'found', appointment: appointments[0] };
}

// Stesso motivo di insertAppointment: se questa scrittura fallisce dopo che
// il calendario ha gia' accettato lo spostamento/la cancellazione, il
// chiamante deve saperlo per avvisare il professionista — questa tabella
// resterebbe disallineata rispetto a Calendar.
export async function updateAppointmentTime(
  id: string,
  startTime: string,
  endTime: string,
  durationMinutes: number
): Promise<boolean> {
  const { error } = await supabase
    .from(APPOINTMENTS_TABLE)
    .update({
      start_time: startTime,
      end_time: endTime,
      duration_minutes: durationMinutes,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) {
    console.error("Errore nell'aggiornare l'appuntamento su Supabase:", error);
    return false;
  }
  return true;
}

// Per la cancellazione account (principio "mai inventare": lo storico
// prenotazioni e' dato del cliente, va rimosso per davvero, non solo
// nascosto). Chi chiama deve aver gia' cancellato per davvero su Calendar
// ogni appuntamento ancora attivo (findActiveAppointments +
// cancelAppointment) prima di arrivare qui: questa funzione cancella solo
// le righe Supabase, qualunque sia il loro status, non tocca Calendar.
export async function deleteAppointmentsForPhone(phoneNumber: string): Promise<boolean> {
  const { error } = await supabase.from(APPOINTMENTS_TABLE).delete().eq('phone_number', phoneNumber);

  if (error) {
    console.error("Errore nell'eliminare le prenotazioni del cliente su Supabase:", error);
    return false;
  }
  return true;
}

export async function cancelAppointmentRecord(id: string): Promise<boolean> {
  const { error } = await supabase
    .from(APPOINTMENTS_TABLE)
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('id', id);

  if (error) {
    console.error("Errore nel cancellare l'appuntamento su Supabase:", error);
    return false;
  }
  return true;
}

export interface AppointmentListItem {
  id: string;
  serviceName: string;
  phoneNumber: string;
  clientName: string | null;
  startTime: string;
  endTime: string;
}

// Per la dashboard: elenco di sola lettura, nessun filtro sul tempo qui (a
// differenza di findActiveAppointments, che serve al motore per
// reschedule/cancel e guarda solo il futuro) — il filtro "solo da oggi in
// poi" per l'agenda della dashboard e' responsabilita' di
// groupUpcomingAppointmentsByDay, non di questa funzione, perche' richiede
// il fuso orario del salone per essere corretto.
export async function listConfirmedAppointments(businessId: string): Promise<AppointmentListItem[]> {
  const { data, error } = await supabase
    .from(APPOINTMENTS_TABLE)
    .select('id, service_name, phone_number, client_name, start_time, end_time')
    .eq('business_id', businessId)
    .eq('status', 'confirmed')
    .order('start_time', { ascending: true });

  if (error) {
    console.error('Errore nel caricare le prenotazioni su Supabase:', error);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    serviceName: row.service_name,
    phoneNumber: row.phone_number,
    clientName: row.client_name ?? null,
    startTime: row.start_time,
    endTime: row.end_time,
  }));
}

/**
 * A differenza di listConfirmedAppointments (pensata per l'agenda completa
 * su piu' giorni), questa serve al riquadro "Agenda" della dashboard:
 * SOLO gli appuntamenti di oggi (nel fuso del salone), ordinati per
 * orario crescente — una vera agenda del giorno, non un elenco arbitrario.
 *
 * Bug reale segnalato dal vivo: la versione precedente ordinava per
 * updated_at decrescente con un limite fisso, senza alcun filtro sulla
 * data — una cancellazione di giorni prima restava visibile in cima
 * finche' non veniva superata da eventi piu' recenti. Nessun limite qui:
 * e' gia' delimitata a un solo giorno, un tetto arbitrario non avrebbe
 * senso (e nasconderebbe appuntamenti veri in un giorno pieno).
 *
 * Deliberatamente NON filtrata su status='confirmed': una cancellazione
 * di oggi — dal cestino del cliente in /account o da quello dell'admin
 * che corregge un disallineamento con Calendar — deve restare visibile
 * qui, non sparire di scatto dalla lista senza lasciare traccia. Il
 * pannello mostra la riga con un trattamento distinto
 * (RecentAppointments.tsx) invece di nasconderla: altrimenti l'unico modo
 * per il professionista di accorgersi di una cancellazione sarebbe avere
 * la dashboard aperta nell'istante esatto in cui avviene.
 */
export async function listTodayAppointments(
  businessId: string,
  timezone: string
): Promise<RecentAppointmentItem[]> {
  const { startIso, endIso } = todayRangeIso(timezone);
  const { data, error } = await supabase
    .from(APPOINTMENTS_TABLE)
    .select(RECENT_APPOINTMENTS_COLUMNS)
    .eq('business_id', businessId)
    .gte('start_time', startIso)
    .lt('start_time', endIso)
    .order('start_time', { ascending: true });

  if (error) {
    console.error('Errore nel caricare gli appuntamenti di oggi su Supabase:', error);
    return [];
  }

  return (data ?? []).map(mapRecentAppointmentRow);
}

export interface AppointmentDayGroup {
  dayKey: string;
  appointments: (AppointmentListItem & { isDuplicate: boolean })[];
}

// Stesso telefono, stesso servizio, stesso orario esatto su piu' righe
// confermate non e' una coincidenza legittima: e' il segnale di un
// probabile duplicato (es. lo stesso bug di deduplicazione dei messaggi in
// ingresso gia' corretto altrove). Il confronto e' scoped al set passato
// (le sole prenotazioni imminenti che la dashboard mostra), non a tutto lo
// storico: un duplicato che il professionista non vede non ha bisogno di
// essere segnalato qui.
function isDuplicateWithin(
  appointment: AppointmentListItem,
  all: AppointmentListItem[]
): boolean {
  return all.some(
    (other) =>
      other.id !== appointment.id &&
      other.phoneNumber === appointment.phoneNumber &&
      other.serviceName === appointment.serviceName &&
      new Date(other.startTime).getTime() === new Date(appointment.startTime).getTime()
  );
}

// Raggruppa per l'agenda della dashboard: solo i giorni da oggi in poi
// (incluso oggi), ordinati per giorno crescente e con le prenotazioni di
// ogni giorno ordinate per orario crescente. Confronto per chiave
// "YYYY-MM-DD" nel fuso del salone (toDayKey), non per istante: evita di
// dover calcolare a mano la mezzanotte locale, che richiederebbe conoscere
// l'offset esatto del fuso in quella data (variabile con l'ora legale).
export function groupUpcomingAppointmentsByDay(
  appointments: AppointmentListItem[],
  timezone: string
): AppointmentDayGroup[] {
  const todayKey = toDayKey(new Date(), timezone);
  const upcoming = appointments.filter(
    (appointment) => toDayKey(new Date(appointment.startTime), timezone) >= todayKey
  );

  const groups = new Map<string, AppointmentListItem[]>();
  for (const appointment of upcoming) {
    const dayKey = toDayKey(new Date(appointment.startTime), timezone);
    const bucket = groups.get(dayKey);
    if (bucket) {
      bucket.push(appointment);
    } else {
      groups.set(dayKey, [appointment]);
    }
  }

  return Array.from(groups.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([dayKey, items]) => ({
      dayKey,
      appointments: [...items]
        .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
        .map((item) => ({ ...item, isDuplicate: isDuplicateWithin(item, upcoming) })),
    }));
}

export interface AppointmentForReminder {
  id: string;
  phoneNumber: string;
  serviceName: string;
  startTime: string;
}

/**
 * Appuntamenti confermati di UN giorno specifico (nel fuso del salone)
 * per cui non e' ancora stato mandato il promemoria push — per il cron
 * del "giorno prima" (vedi app/api/cron/appointment-reminders).
 * reminder_sent_at IS NULL nella query stessa (non filtrato lato
 * applicazione): se il cron venisse invocato piu' volte nella stessa
 * giornata, la seconda volta non ritroverebbe piu' gli appuntamenti gia'
 * avvisati.
 */
export async function findAppointmentsNeedingReminder(
  businessId: string,
  dayKey: string,
  timezone: string
): Promise<AppointmentForReminder[]> {
  // Confine [inizio, fine) del giorno, in UTC — stessa tecnica di
  // todayRangeIso (lib/recentAppointments.ts): "00:00" del giorno dopo,
  // mai "24:00" (non un vero orario di parete, meglio non fare
  // affidamento su come i motori JS lo interpretano).
  const startIso = new Date(zonedTimeToUtcMillis(dayKey, '00:00', timezone)).toISOString();
  const endIso = new Date(
    zonedTimeToUtcMillis(addDaysToDayKey(dayKey, 1), '00:00', timezone)
  ).toISOString();

  const { data, error } = await supabase
    .from(APPOINTMENTS_TABLE)
    .select('id, phone_number, service_name, start_time')
    .eq('business_id', businessId)
    .eq('status', 'confirmed')
    .is('reminder_sent_at', null)
    .gte('start_time', startIso)
    .lt('start_time', endIso);

  if (error) {
    console.error('Errore nel cercare gli appuntamenti da avvisare su Supabase:', error);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    phoneNumber: row.phone_number,
    serviceName: row.service_name,
    startTime: row.start_time,
  }));
}

export async function markReminderSent(appointmentId: string): Promise<boolean> {
  const { error } = await supabase
    .from(APPOINTMENTS_TABLE)
    .update({ reminder_sent_at: new Date().toISOString() })
    .eq('id', appointmentId);

  if (error) {
    console.error("Errore nel segnare il promemoria come inviato su Supabase:", error);
    return false;
  }
  return true;
}

// Finestra di 20 minuti (50-70 minuti prima dell'inizio), non un singolo
// istante "esattamente un'ora prima": questo cron gira ogni ~10 minuti (vedi
// app/api/cron/appointment-hour-reminder), quindi la finestra deve essere
// piu' larga dell'intervallo tra due esecuzioni per non lasciar scappare un
// appuntamento tra un giro e l'altro. hour_reminder_sent_at IS NULL nella
// query stessa evita un doppio invio se due esecuzioni si sovrappongono sullo
// stesso appuntamento.
const HOUR_REMINDER_WINDOW_START_MINUTES = 50;
const HOUR_REMINDER_WINDOW_END_MINUTES = 70;

export async function findAppointmentsNeedingHourReminder(
  businessId: string,
  now: Date
): Promise<AppointmentForReminder[]> {
  const windowStart = new Date(now.getTime() + HOUR_REMINDER_WINDOW_START_MINUTES * 60_000).toISOString();
  const windowEnd = new Date(now.getTime() + HOUR_REMINDER_WINDOW_END_MINUTES * 60_000).toISOString();

  const { data, error } = await supabase
    .from(APPOINTMENTS_TABLE)
    .select('id, phone_number, service_name, start_time')
    .eq('business_id', businessId)
    .eq('status', 'confirmed')
    .is('hour_reminder_sent_at', null)
    .gte('start_time', windowStart)
    .lte('start_time', windowEnd);

  if (error) {
    console.error("Errore nel cercare gli appuntamenti da avvisare (un'ora prima) su Supabase:", error);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    phoneNumber: row.phone_number,
    serviceName: row.service_name,
    startTime: row.start_time,
  }));
}

export async function markHourReminderSent(appointmentId: string): Promise<boolean> {
  const { error } = await supabase
    .from(APPOINTMENTS_TABLE)
    .update({ hour_reminder_sent_at: new Date().toISOString() })
    .eq('id', appointmentId);

  if (error) {
    console.error("Errore nel segnare il promemoria (un'ora prima) come inviato su Supabase:", error);
    return false;
  }
  return true;
}
