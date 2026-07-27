import { checkCalendarConnection } from './calendar';
import { getLastProcessedMessageAt } from './processedMessages';
import { checkWhatsAppConnection } from './whatsapp';

export interface SystemStatus {
  whatsappConnected: boolean;
  calendarConnected: boolean;
  lastMessageAt: string | null;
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

// Le tre verifiche riflettono un funzionamento controllato ora, non la sola
// presenza di variabili d'ambiente: whatsappConnected/calendarConnected
// derivano da chiamate reali alle rispettive API (vedi checkWhatsAppConnection
// e checkCalendarConnection), non da un controllo di configurazione.
export async function getSystemStatus(): Promise<SystemStatus> {
  const [whatsappConnected, calendarConnected, lastMessageAt] = await Promise.all([
    withTimeout(checkWhatsAppConnection(), STATUS_CHECK_TIMEOUT_MS),
    withTimeout(checkCalendarConnection(), STATUS_CHECK_TIMEOUT_MS),
    getLastProcessedMessageAt(),
  ]);

  return { whatsappConnected, calendarConnected, lastMessageAt };
}
