import { google } from 'googleapis';
import { getOAuthClient } from './googleAuth';

// Tipo del client Calendar gia' autenticato, costruito una sola volta
// per turno da chi orchestra (askReceptionist, via
// getAuthenticatedGoogleClient) e passato qui come parametro — non piu'
// costruito da ciascuna funzione. Vedi CLAUDE.md, "Debiti noti": prima
// ogni chiamata rifaceva per intero lo scambio OAuth, anche piu' volte
// nello stesso turno se il modello incatenava piu' strumenti che
// toccano il calendario.
export type CalendarClient = ReturnType<typeof google.calendar>;

// Costruisce il client Calendar da un OAuth2Client gia' autenticato (da
// getAuthenticatedGoogleClient in lib/googleAuth.ts): incapsula qui
// l'unico punto che importa 'googleapis' per farlo, cosi' chi orchestra
// il turno (askReceptionist) non deve conoscere l'API di google.calendar
// direttamente.
export function buildCalendarClient(auth: ReturnType<typeof getOAuthClient>): CalendarClient {
  return google.calendar({ version: 'v3', auth });
}

// Esportata per riuso: e' la stessa logica di sovrapposizione che serve
// anche fuori da qui (es. per la pausa pranzo del salone in lib/ai.ts),
// non solo per gli eventi busy del calendario Google.
export function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

// Link per aprire il calendario collegato in una nuova scheda (dashboard,
// blocco Home): 'primary' e' il calendario del professionista stesso (lo
// stesso account Google dietro l'OAuth server-side), quindi il link
// generico basta. Se in futuro GOOGLE_CALENDAR_ID diventasse un id
// specifico (es. multi-tenant), lo includiamo come parametro cid per
// aprire quel calendario preciso invece di quello dell'account loggato nel
// browser.
export function getGoogleCalendarUrl(): string {
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  if (calendarId && calendarId !== 'primary') {
    return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(calendarId)}`;
  }
  return 'https://calendar.google.com/calendar/r';
}

/**
 * Verifica reale della connessione a Google Calendar: una lettura minima
 * del calendario configurato. Se il refresh token e' stato revocato o e'
 * scaduto, o le credenziali OAuth non sono valide, questa chiamata
 * fallisce genuinamente — non e' un controllo sulla sola presenza delle
 * env var. Usata solo per lo stato della dashboard (getSystemStatus).
 *
 * Riceve un client gia' autenticato (con la stessa cache del token OAuth
 * usata da askReceptionist) invece di costruirne uno al volo: bug reale
 * verificato — costruire un OAuth2Client nuovo con solo il refresh token
 * forza googleapis a rifare per intero lo scambio OAuth ad ogni singola
 * chiamata (~250-500ms misurati), quindi ad ogni caricamento di Home,
 * causa concreta del ritardo notato navigando avanti e indietro tra Home
 * e Impostazioni.
 */
export async function checkCalendarConnection(calendar: CalendarClient): Promise<boolean> {
  try {
    const calendarId = process.env.GOOGLE_CALENDAR_ID || 'primary';
    await calendar.calendars.get({ calendarId });
    return true;
  } catch (err) {
    console.error('Errore nel verificare la connessione a Google Calendar:', err);
    return false;
  }
}

/**
 * Controlla se un intervallo e libero sul calendario collegato. La
 * sovrapposizione con le fasce occupate la calcoliamo qui, in modo
 * deterministico: non lasciamo che sia il modello a leggere gli orari
 * grezzi in `busy` e a dedurre da solo se l'intervallo richiesto e'
 * libero, esattamente come non gli lasciamo calcolare conferme o fusi
 * orari altrove nel motore.
 */
export async function checkAvailability(calendar: CalendarClient, startISO: string, endISO: string) {
  const calendarId = process.env.GOOGLE_CALENDAR_ID || 'primary';

  const res = await calendar.freebusy.query({
    requestBody: {
      timeMin: startISO,
      timeMax: endISO,
      items: [{ id: calendarId }],
    },
  });

  const busy = res.data.calendars?.[calendarId]?.busy ?? [];

  const requestedStart = new Date(startISO).getTime();
  const requestedEnd = new Date(endISO).getTime();

  const available = !busy.some((interval) => {
    if (!interval.start || !interval.end) return false;
    return intervalsOverlap(
      requestedStart,
      requestedEnd,
      new Date(interval.start).getTime(),
      new Date(interval.end).getTime()
    );
  });

  return { available, busy };
}

type BookAppointmentResult =
  | { success: true; eventId: string }
  | { success: false; reason: string };

/**
 * Scrive l'evento sul calendario. Non ci fidiamo della sola risposta
 * dell'insert: rileggiamo l'evento appena creato per verificare che sia
 * davvero confermato prima di dire al chiamante che e' andata a buon fine
 * (principio 4 di CLAUDE.md: mai dare per scontato che una scrittura sia
 * riuscita).
 */
export async function bookAppointment(
  calendar: CalendarClient,
  startISO: string,
  endISO: string,
  summary: string,
  description: string
): Promise<BookAppointmentResult> {
  const calendarId = process.env.GOOGLE_CALENDAR_ID || 'primary';

  try {
    const inserted = await calendar.events.insert({
      calendarId,
      requestBody: {
        summary,
        description,
        start: { dateTime: startISO },
        end: { dateTime: endISO },
      },
    });

    const eventId = inserted.data.id;
    if (!eventId) {
      return { success: false, reason: 'Google Calendar non ha restituito un id evento.' };
    }

    const verification = await calendar.events.get({ calendarId, eventId });
    if (verification.data.status !== 'confirmed') {
      return {
        success: false,
        reason: "L'evento non risulta confermato dopo la verifica.",
      };
    }

    return { success: true, eventId };
  } catch (err) {
    console.error('Errore nella scrittura sul calendario:', err);
    return { success: false, reason: 'Errore tecnico durante la scrittura sul calendario.' };
  }
}

type CalendarWriteResult = { success: true } | { success: false; reason: string };

/**
 * Sposta un evento esistente a un nuovo orario. Stessa disciplina di
 * bookAppointment: non ci fidiamo della risposta del patch, rileggiamo
 * l'evento e verifichiamo che risulti confermato e con il nuovo orario
 * prima di dire che e' andata a buon fine.
 */
export async function rescheduleAppointment(
  calendar: CalendarClient,
  eventId: string,
  startISO: string,
  endISO: string
): Promise<CalendarWriteResult> {
  const calendarId = process.env.GOOGLE_CALENDAR_ID || 'primary';

  try {
    await calendar.events.patch({
      calendarId,
      eventId,
      requestBody: {
        start: { dateTime: startISO },
        end: { dateTime: endISO },
      },
    });

    const verification = await calendar.events.get({ calendarId, eventId });
    const verifiedStart = verification.data.start?.dateTime;
    const matchesNewTime =
      !!verifiedStart && new Date(verifiedStart).getTime() === new Date(startISO).getTime();

    if (verification.data.status !== 'confirmed' || !matchesNewTime) {
      return {
        success: false,
        reason: "L'evento non risulta spostato correttamente dopo la verifica.",
      };
    }

    return { success: true };
  } catch (err) {
    console.error('Errore nello spostamento sul calendario:', err);
    return { success: false, reason: 'Errore tecnico durante lo spostamento sul calendario.' };
  }
}

/**
 * Cancella un evento esistente. Dopo la richiesta di cancellazione,
 * rileggiamo l'evento per verificare l'esito: se non esiste piu' (l'API
 * lancia un errore) o risulta 'cancelled', la cancellazione e' riuscita.
 */
export async function cancelAppointment(
  calendar: CalendarClient,
  eventId: string
): Promise<CalendarWriteResult> {
  const calendarId = process.env.GOOGLE_CALENDAR_ID || 'primary';

  try {
    await calendar.events.delete({ calendarId, eventId });
  } catch (err) {
    console.error('Errore nella cancellazione sul calendario:', err);
    return { success: false, reason: 'Errore tecnico durante la cancellazione sul calendario.' };
  }

  try {
    const verification = await calendar.events.get({ calendarId, eventId });
    if (verification.data.status !== 'cancelled') {
      return { success: false, reason: "L'evento non risulta cancellato dopo la verifica." };
    }
  } catch {
    // events.get lancia se l'evento non esiste piu': e' l'esito atteso di
    // una cancellazione riuscita, non un errore da segnalare.
  }

  return { success: true };
}
