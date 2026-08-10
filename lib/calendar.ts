import { google } from 'googleapis';
import { toDayKey, zonedTimeToUtcMillis } from './dateFormat';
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
    const status =
      (err as { status?: number; response?: { status?: number } })?.status ??
      (err as { response?: { status?: number } })?.response?.status;
    // 404/410: l'evento non esiste piu' sul calendario (es. cancellato a
    // mano dal professionista prima che questa richiesta arrivasse) —
    // lo stato desiderato (nessun evento) e' gia' vero, non e' un
    // fallimento da segnalare al cliente (bug reale: un blind spot gia'
    // documentato in CLAUDE.md, prenotazioni orfane cancellate solo su
    // Calendar senza mai passare dal bot).
    if (status !== 404 && status !== 410) {
      console.error('Errore nella cancellazione sul calendario:', err);
      return { success: false, reason: 'Errore tecnico durante la cancellazione sul calendario.' };
    }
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

// Forma minimale del salone di cui questo file ha davvero bisogno — non
// un import di BusinessConfig/BusinessRecord da lib/ai.ts o
// lib/businesses.ts: qualunque oggetto con questi campi va bene
// (tipizzazione strutturale), cosi' questo modulo resta indipendente da
// chi lo chiama (il motore AI, o una schermata di prenotazione a
// bottoni che non passa da Gemini).
export interface AvailabilityBusinessConfig {
  opensAt: string;
  closesAt: string;
  breakStart: string | null;
  breakEnd: string | null;
  closedWeekdays: number[];
  timezone: string;
  slotGranularityMinutes: number;
  minNoticeHours: number;
}

export interface AvailabilityService {
  name: string;
  durationMinutes: number;
}

// Esportata per lo stesso motivo di hasEnoughNotice/overlapsBreak sotto:
// riusata sia da lib/ai.ts (book/reschedule) sia dalla prenotazione a
// bottoni in /account, un solo posto dove vive questo calcolo.
export function addMinutesIso(startIso: string, minutes: number): string {
  const start = new Date(startIso);
  return new Date(start.getTime() + minutes * 60_000).toISOString();
}

export function hasEnoughNotice(startIso: string, minNoticeHours: number): boolean {
  const hoursUntilStart = (new Date(startIso).getTime() - Date.now()) / 3_600_000;
  return hoursUntilStart >= minNoticeHours;
}

// Il calendario Google non sa nulla della pausa pranzo del salone (e'
// configurazione nostra, non un evento sul calendario): la sovrapposizione
// va calcolata qui, deterministicamente. breakStart/breakEnd sono orari
// di parete (es. "13:00:00"), la stessa pausa si ripete ogni giorno:
// vanno ancorati alla data del giorno richiesto (nel fuso del salone)
// prima di poterli confrontare con start/end, che sono istanti assoluti.
export function overlapsBreak(
  startIso: string,
  endIso: string,
  business: AvailabilityBusinessConfig
): boolean {
  if (!business.breakStart || !business.breakEnd) return false;

  const dayKey = toDayKey(new Date(startIso), business.timezone);
  const breakStartMillis = zonedTimeToUtcMillis(dayKey, business.breakStart, business.timezone);
  const breakEndMillis = zonedTimeToUtcMillis(dayKey, business.breakEnd, business.timezone);

  return intervalsOverlap(
    new Date(startIso).getTime(),
    new Date(endIso).getTime(),
    breakStartMillis,
    breakEndMillis
  );
}

// Default per il motore AI: deve solo sapere che il giorno non e' pieno e
// vedere qualche alternativa concreta, non l'intero elenco (scaricarlo
// tutto nel contesto della conversazione non aiuterebbe il cliente).
// Bug reale corretto: la schermata "Agenda del giorno" della prenotazione
// a bottoni (app/account/prenota) riusava questo stesso default e quindi
// mostrava solo i primi 5 slot della mattina, mai il pomeriggio — quel
// chiamante ora passa un tetto esplicito piu' alto (vedi sotto), perche'
// la' il caso d'uso e' l'opposto: un'agenda a bottoni deve mostrare tutti
// gli orari liberi della giornata, non un sottoinsieme.
const MAX_DAY_AVAILABILITY_SLOTS = 5;

/**
 * Risponde a "c'e' un buco QUALUNQUE in questo giorno?" (diverso da
 * checkAvailability, che risponde solo per uno slot preciso). Nato da un
 * bug reale nel motore AI: con l'agenda piena, il modello continuava a
 * chiedere al cliente di indovinare un altro orario invece di concludere
 * da solo che l'intera giornata non aveva disponibilita'. Riusata ora
 * anche dalla prenotazione a bottoni in /account — stessa funzione,
 * stesso calcolo, mai duplicato. Una sola chiamata freebusy per l'intera
 * fascia di apertura (via checkAvailability, qui riusata solo per il suo
 * campo busy) sostituisce N controlli separati. La sovrapposizione con
 * pausa pranzo, preavviso minimo e giorni di chiusura e' calcolata qui,
 * deterministicamente, mai lasciata dedurre al modello o all'interfaccia
 * che chiama.
 */
export async function checkDayAvailability(
  calendar: CalendarClient,
  dayKey: string,
  service: AvailabilityService,
  business: AvailabilityBusinessConfig,
  maxSlots: number = MAX_DAY_AVAILABILITY_SLOTS
): Promise<{ hasAvailability: boolean; freeSlots: string[] }> {
  const [year, month, day] = dayKey.split('-').map(Number);
  const jsWeekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const isoWeekday = jsWeekday === 0 ? 7 : jsWeekday;
  if (business.closedWeekdays.includes(isoWeekday)) {
    return { hasAvailability: false, freeSlots: [] };
  }

  const dayStartMillis = zonedTimeToUtcMillis(dayKey, business.opensAt, business.timezone);
  const dayEndMillis = zonedTimeToUtcMillis(dayKey, business.closesAt, business.timezone);

  const { busy } = await checkAvailability(
    calendar,
    new Date(dayStartMillis).toISOString(),
    new Date(dayEndMillis).toISOString()
  );
  const busyIntervals = busy
    .filter((interval) => interval.start && interval.end)
    .map((interval) => ({
      start: new Date(interval.start as string).getTime(),
      end: new Date(interval.end as string).getTime(),
    }));

  const granularityMs = business.slotGranularityMinutes * 60_000;
  const durationMs = service.durationMinutes * 60_000;

  // Candidati: la griglia fissa (ogni slotGranularityMinutes) UNITA a un
  // candidato esatto per ogni appuntamento esistente — il suo istante di
  // fine. Un appuntamento che finisce fuori griglia (es. un servizio da 45
  // minuti che inizia in punto, su una griglia a 30) lascerebbe altrimenti
  // un buco reale invisibile alla sola griglia: bug riprodotto con un
  // appuntamento 9:00-9:45 su griglia a 30 minuti, dove le 9:45 (libere)
  // non venivano mai proposte. Un Set unifica i due insiemi e scarta i
  // duplicati esatti (es. un appuntamento che finisce esattamente su un
  // orario di griglia).
  const candidateMillis = new Set<number>();
  for (
    let slotStart = dayStartMillis;
    slotStart + durationMs <= dayEndMillis;
    slotStart += granularityMs
  ) {
    candidateMillis.add(slotStart);
  }
  for (const b of busyIntervals) {
    candidateMillis.add(b.end);
  }

  const freeSlots: string[] = [];
  const sortedCandidates = Array.from(candidateMillis).sort((a, b) => a - b);

  for (const slotStart of sortedCandidates) {
    const slotEnd = slotStart + durationMs;
    if (slotEnd > dayEndMillis) continue;

    const slotStartIso = new Date(slotStart).toISOString();

    if (!hasEnoughNotice(slotStartIso, business.minNoticeHours)) continue;
    if (overlapsBreak(slotStartIso, new Date(slotEnd).toISOString(), business)) continue;
    if (busyIntervals.some((b) => intervalsOverlap(slotStart, slotEnd, b.start, b.end))) continue;

    freeSlots.push(slotStartIso);
    if (freeSlots.length >= maxSlots) break;
  }

  return { hasAvailability: freeSlots.length > 0, freeSlots };
}
