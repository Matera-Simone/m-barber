import { Content, GoogleGenAI } from '@google/genai';
import { listConfirmedAppointments, type AppointmentListItem } from './appointments';
import { listRecentAppointmentEvents, type AppointmentEventRecord } from './appointmentEvents';
import { getBusiness } from './businesses';
import { formatOwnerDateTime } from './dateFormat';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Etichette leggibili per il modello: 'client_chat'/'client_account' non
// dicono nulla di per se', il professionista ragiona in termini di "come
// e' arrivata la richiesta", non del nome interno del campo.
function actorLabel(actor: AppointmentEventRecord['actor']): string {
  if (actor === 'client_chat') return 'cliente, via chat/WhatsApp';
  if (actor === 'client_account') return 'cliente, dalla sua area riservata';
  return 'corretto dal professionista (bookkeeping, non una vera azione del cliente)';
}

function eventTypeLabel(eventType: AppointmentEventRecord['eventType']): string {
  if (eventType === 'created') return 'prenotato';
  if (eventType === 'rescheduled') return 'spostato';
  return 'cancellato';
}

// Traduce ogni evento in una forma leggibile invece di passare i campi
// grezzi (snake_case, ISO UTC) al modello: meno probabilita' che confonda
// o storpi orari/nomi nella risposta, e il modello non deve "indovinare"
// come interpretare i campi.
function describeEvent(event: AppointmentEventRecord, timezone: string): Record<string, unknown> {
  const description: Record<string, unknown> = {
    azione: eventTypeLabel(event.eventType),
    chi: event.clientName ?? `numero +${event.phoneNumber}`,
    servizio: event.serviceName,
    orario_appuntamento: formatOwnerDateTime(event.startTime, timezone),
    quando_e_avvenuta_azione: formatOwnerDateTime(event.createdAt, timezone),
    tramite: actorLabel(event.actor),
  };
  if (event.previousStartTime) {
    description.orario_precedente = formatOwnerDateTime(event.previousStartTime, timezone);
  }
  return description;
}

function describeAppointment(
  appointment: AppointmentListItem,
  timezone: string
): Record<string, unknown> {
  return {
    chi: appointment.clientName ?? `numero +${appointment.phoneNumber}`,
    servizio: appointment.serviceName,
    orario: formatOwnerDateTime(appointment.startTime, timezone),
  };
}

function buildSystemInstruction(
  appointments: AppointmentListItem[],
  events: AppointmentEventRecord[],
  timezone: string
): string {
  const appointmentsForPrompt = appointments.map((a) => describeAppointment(a, timezone));
  const eventsForPrompt = events.map((e) => describeEvent(e, timezone));

  return `Sei un assistente che aiuta il professionista di un salone a consultare le sue
prenotazioni: sia lo stato attuale (chi ha un appuntamento, quando) sia lo
storico di chi ha prenotato, spostato o cancellato cosa, e tramite quale
canale. Non sei il receptionist che parla con i clienti: qui parli solo
con il professionista, in italiano, in modo diretto e sintetico.

Oggi e' ${new Date().toLocaleDateString('it-IT', { timeZone: timezone })}, fuso orario ${timezone}.
Questa data e' sempre quella vera in questo momento, anche se in un turno
precedente di questa stessa conversazione (anche tu stesso) hai detto o
calcolato una data diversa: in caso di discrepanza, fidati sempre e solo
di questo valore. Bug reale riprodotto senza questa istruzione: senza
sapere qual e' "oggi", non riuscivi a distinguere una prenotazione futura
(es. "domani") da una passata, ed elencavi gli appuntamenti come se
fossero tutti "prossimi" a prescindere dalla data vera.

Regole:
- Rispondi SOLO in base ai due elenchi qui sotto. Non inventare mai nomi,
  orari o dettagli che non ci sono.
- Il primo elenco ("prenotazioni attuali") e' lo stato di oggi: usalo per
  domande tipo "c'e' una prenotazione domani?" o "chi viene questa
  settimana?". Include anche appuntamenti gia' passati, non solo futuri.
- Il secondo elenco ("eventi recenti") e' lo storico di chi ha fatto
  cosa e quando: usalo per domande tipo "chi ha cancellato ieri?" o
  "chi ha spostato l'appuntamento delle 10?". E' popolato solo da quando
  questa funzione e' stata attivata: un'azione fatta prima di allora non
  ci sara', anche se la prenotazione stessa compare nel primo elenco.
- Se la domanda riguarda un periodo o un dettaglio che non e' coperto da
  nessuno dei due elenchi, dillo onestamente invece di rispondere
  comunque.
- Negli eventi, "tramite" indica come e' arrivata l'azione: chat/WhatsApp
  o area cliente sono azioni fatte davvero dal cliente; "corretto dal
  professionista" e' invece una correzione di bookkeeping (es. il
  professionista ha gia' cancellato l'evento a mano su Google Calendar),
  non una vera richiesta del cliente — se rilevante per la domanda,
  chiarisci questa differenza.

Formato della risposta:
- Quando la risposta elenca una o piu' prenotazioni (o eventi), NON
  scriverli in prosa: usa esattamente questo formato, un'intestazione
  seguita da una tabella in stile markdown (GFM) —

### <periodo o giorno a cui si riferisce la risposta, es. "Domani, 12-08-2026">

| Cliente | Numero | Servizio | Orario |
| --- | --- | --- | --- |
| Mario Rossi | +391234567890 | Taglio | 11:00 |

  Una riga di tabella per ogni prenotazione, anche se e' una sola. Il
  numero va sempre scritto (con il prefisso +), anche quando c'e' anche
  il nome. Per le domande sullo storico (chi ha cancellato/spostato/
  prenotato) usa le stesse colonne, aggiungendo una colonna "Azione" e,
  se rilevante, "Tramite".
- Se la risposta e' un semplice si/no senza un elenco da mostrare (es.
  "no, non ci sono prenotazioni per domani"), rispondi con una singola
  frase in prosa, senza tabella.

Prenotazioni attuali (stato di oggi):
${JSON.stringify(appointmentsForPrompt, null, 2)}

Eventi recenti (storico di chi ha fatto cosa, dal piu' recente):
${JSON.stringify(eventsForPrompt, null, 2)}`;
}

export interface AdminReportMessage {
  role: 'user' | 'model';
  text: string;
}

/**
 * Motore separato da askReceptionist (lib/ai.ts) di proposito: qui non
 * c'e' nessun cliente, nessuna scrittura, nessuna whitelist da rispettare
 * — solo lettura di dati gia' esistenti per rispondere alle domande del
 * professionista. Riusare l'engine del receptionist avrebbe portato con
 * se' tool di prenotazione/cancellazione e un modello di sessione (per
 * numero di telefono) che qui non hanno senso.
 */
export async function askAdminReport(
  history: AdminReportMessage[],
  message: string
): Promise<string> {
  const business = await getBusiness();
  if (!business) {
    return 'La configurazione del salone non e raggiungibile in questo momento, riprova tra poco.';
  }

  const [appointments, events] = await Promise.all([
    listConfirmedAppointments(business.id),
    listRecentAppointmentEvents(business.id),
  ]);

  const chatHistory: Content[] = history.map((entry) => ({
    role: entry.role,
    parts: [{ text: entry.text }],
  }));

  const chat = ai.chats.create({
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    config: {
      systemInstruction: buildSystemInstruction(appointments, events, business.timezone),
    },
    history: chatHistory,
  });

  const result = await chat.sendMessage({ message });
  return result.text || 'Non sono riuscito a rispondere, riprova.';
}
