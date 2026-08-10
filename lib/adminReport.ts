import { Content, GoogleGenAI } from '@google/genai';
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

function buildSystemInstruction(events: AppointmentEventRecord[], timezone: string): string {
  const eventsForPrompt = events.map((e) => describeEvent(e, timezone));

  return `Sei un assistente che aiuta il professionista di un salone a consultare lo storico
delle prenotazioni (chi ha prenotato, spostato o cancellato cosa, e quando,
e tramite quale canale). Non sei il receptionist che parla con i clienti:
qui parli solo con il professionista, in italiano, in modo diretto e
sintetico.

Regole:
- Rispondi SOLO in base all'elenco di eventi qui sotto. Non inventare mai
  nomi, orari o dettagli che non ci sono.
- Se la domanda riguarda un periodo o un dettaglio che non e' coperto da
  questo elenco (es. troppo indietro nel tempo), dillo onestamente invece
  di rispondere comunque.
- L'elenco e' ordinato dal piu' recente al meno recente, fino a un
  massimo di eventi conservati: se sembra che manchi qualcosa di molto
  vecchio, potrebbe semplicemente essere fuori da questo tetto.
- "tramite" indica come e' arrivata l'azione: chat/WhatsApp o area
  cliente sono azioni fatte davvero dal cliente; "corretto dal
  professionista" e' invece una correzione di bookkeeping (es. il
  professionista ha gia' cancellato l'evento a mano su Google Calendar),
  non una vera richiesta del cliente — se rilevante per la domanda,
  chiarisci questa differenza.

Elenco eventi (dal piu' recente):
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

  const events = await listRecentAppointmentEvents(business.id);

  const chatHistory: Content[] = history.map((entry) => ({
    role: entry.role,
    parts: [{ text: entry.text }],
  }));

  const chat = ai.chats.create({
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    config: {
      systemInstruction: buildSystemInstruction(events, business.timezone),
    },
    history: chatHistory,
  });

  const result = await chat.sendMessage({ message });
  return result.text || 'Non sono riuscito a rispondere, riprova.';
}
