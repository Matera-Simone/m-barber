import { checkCalendarConnection, type CalendarClient } from './calendar';

export interface SystemStatus {
  calendarConnected: boolean;
}

// Timeout breve sui due controlli che chiamano un'API esterna vera
// (WhatsApp, Google Calendar): un servizio lento o irraggiungibile non deve
// bloccare il caricamento della dashboard, e "non ha risposto in tempo" va
// trattato come "non verificato" (false), non come un errore che blocca la
// pagina.
const STATUS_CHECK_TIMEOUT_MS = 5000;

function withTimeout(promise: Promise<boolean>, ms: number): Promise<boolean> {
  let timeoutId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<boolean>((resolve) => {
    timeoutId = setTimeout(() => resolve(false), ms);
  });

  // clearTimeout va chiamato a prescindere da chi vince la race: altrimenti
  // il timer resta pendente per l'intero STATUS_CHECK_TIMEOUT_MS anche
  // quando la chiamata reale risponde subito, tenendo il processo Node
  // (e i test) in vita inutilmente fino alla sua scadenza.
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

// calendarConnected riflette un funzionamento controllato ora, non la sola
// presenza di variabili d'ambiente: deriva da una chiamata reale all'API di
// Google Calendar (vedi checkCalendarConnection), non da un controllo di
// configurazione. Il client va costruito da chi chiama (app/page.tsx, con
// la stessa cache del token OAuth di askReceptionist): altrimenti ogni
// caricamento di Home rifarebbe per intero lo scambio OAuth solo per
// questo controllo.
//
// Controllo WhatsApp temporaneamente rimosso da qui (non e' il canale in
// uso in questa fase): checkWhatsAppConnection resta in lib/whatsapp.ts,
// va solo reintrodotta qui e nell'Indicator di StatusBanner quando si
// riprende a usare quel canale.
//
// "Ultimo messaggio ricevuto" rimosso allo stesso modo: tracciava messaggi
// WhatsApp, che non arrivano piu' in questa fase — mostrarlo era fuorviante
// (restava fermo a una data vecchia). getLastProcessedMessageAt resta
// intatta in lib/processedMessages.ts, va solo richiamata qui quando si
// riprende a usare quel canale.
export async function getSystemStatus(calendar: CalendarClient): Promise<SystemStatus> {
  const calendarConnected = await withTimeout(checkCalendarConnection(calendar), STATUS_CHECK_TIMEOUT_MS);

  return { calendarConnected };
}
