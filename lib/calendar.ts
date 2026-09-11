import { google } from 'googleapis';
import { getOAuthClient } from './googleAuth';
import { getIsoWeekday, isWithinAnyWindowMillis, windowBoundsMillis, type WeeklyHours } from './weeklyHours';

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
  weeklyHours: WeeklyHours;
  timezone: string;
  slotGranularityMinutes: number;
  minNoticeHours: number;
}

export interface AvailabilityService {
  name: string;
  durationMinutes: number;
}

// Esportata per lo stesso motivo di hasEnoughNotice sotto: riusata sia da
// lib/ai.ts (book/reschedule) sia dalla prenotazione a bottoni in
// /account, un solo posto dove vive questo calcolo.
export function addMinutesIso(startIso: string, minutes: number): string {
  const start = new Date(startIso);
  return new Date(start.getTime() + minutes * 60_000).toISOString();
}

export function hasEnoughNotice(startIso: string, minNoticeHours: number): boolean {
  const hoursUntilStart = (new Date(startIso).getTime() - Date.now()) / 3_600_000;
  return hoursUntilStart >= minNoticeHours;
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

interface BusyInterval {
  start: number;
  end: number;
}

// Candidati di griglia grezzi (non ancora filtrati per finestra/preavviso/
// sovrapposizione), condivisi tra computeFreeSlotsForDay e
// computeDayScheduleForDay sotto — un solo posto dove vive la generazione
// della griglia stessa, per non rischiare che i due percorsi finiscano per
// generare candidati diversi.
//
// La griglia fissa (ogni slotGranularityMinutes) riparte da capo per OGNI
// fascia, non da un'unica griglia globale sull'intera giornata — altrimenti
// il primo slot dopo un buco (es. le 15:00 dopo una pausa 13:00-15:00)
// potrebbe non cadere esattamente sull'orario di apertura della fascia, se
// granularita' e orario di apertura non si dividono esattamente. Unita a un
// candidato esatto per ogni appuntamento esistente — il suo istante di fine
// — per lo stesso motivo di sempre: un appuntamento che finisce fuori
// griglia (es. un servizio da 45 minuti su una griglia a 30) lascerebbe
// altrimenti un buco reale invisibile alla sola griglia. Un Set unifica gli
// insiemi e scarta i duplicati esatti.
function generateSlotCandidates(
  windowsMillis: { start: number; end: number }[],
  durationMs: number,
  granularityMs: number,
  busyIntervals: BusyInterval[]
): number[] {
  const candidateMillis = new Set<number>();
  for (const win of windowsMillis) {
    for (let slotStart = win.start; slotStart + durationMs <= win.end; slotStart += granularityMs) {
      candidateMillis.add(slotStart);
    }
  }
  for (const b of busyIntervals) {
    candidateMillis.add(b.end);
  }
  return Array.from(candidateMillis).sort((a, b) => a - b);
}

// Nucleo di calcolo condiviso tra checkDayAvailability (un giorno, busy
// preso con una chiamata dedicata a quella sola giornata) e
// checkMonthAvailability (un mese intero, stesso calcolo ripetuto per
// ogni giorno ma sugli intervalli busy di UNA sola chiamata per tutto il
// mese) — un solo posto dove vivono le regole vere (fasce orarie,
// granularita', preavviso minimo, sovrapposizioni), mai duplicate tra i
// due percorsi. Nessuna chiamata di rete qui dentro: busyIntervals e'
// gia' quello che chi chiama ha ottenuto da checkAvailability.
function computeFreeSlotsForDay(
  dayKey: string,
  service: AvailabilityService,
  business: AvailabilityBusinessConfig,
  busyIntervals: BusyInterval[],
  maxSlots: number
): { hasAvailability: boolean; freeSlots: string[] } {
  const isoWeekday = getIsoWeekday(dayKey);
  const windows = business.weeklyHours[isoWeekday] ?? [];
  if (windows.length === 0) {
    return { hasAvailability: false, freeSlots: [] };
  }

  const windowsMillis = windowBoundsMillis(dayKey, windows, business.timezone);
  const granularityMs = business.slotGranularityMinutes * 60_000;
  const durationMs = service.durationMinutes * 60_000;
  const sortedCandidates = generateSlotCandidates(windowsMillis, durationMs, granularityMs, busyIntervals);

  const freeSlots: string[] = [];

  for (const slotStart of sortedCandidates) {
    const slotEnd = slotStart + durationMs;
    // Sostituisce sia il vecchio confronto con la chiusura globale sia
    // overlapsBreak in un solo controllo positivo: un candidato che
    // sarebbe caduto dentro un buco tra due fasce semplicemente non e'
    // "dentro nessuna fascia", a prescindere dal motivo del buco.
    if (!isWithinAnyWindowMillis(slotStart, slotEnd, windowsMillis)) continue;

    const slotStartIso = new Date(slotStart).toISOString();

    if (!hasEnoughNotice(slotStartIso, business.minNoticeHours)) continue;
    if (busyIntervals.some((b) => intervalsOverlap(slotStart, slotEnd, b.start, b.end))) continue;

    freeSlots.push(slotStartIso);
    if (freeSlots.length >= maxSlots) break;
  }

  return { hasAvailability: freeSlots.length > 0, freeSlots };
}

export interface DaySlot {
  time: string;
  available: boolean;
}

/**
 * Come computeFreeSlotsForDay, ma restituisce OGNI slot della griglia (non
 * solo i liberi, non tagliato a un tetto), ciascuno con il proprio esito.
 * Nata per la lista d'attesa: il cliente deve poter scegliere anche un
 * orario gia' occupato per chiedere di essere avvisato se si libera, non
 * solo scegliere tra quelli gia' liberi. Stessa identica griglia di
 * candidati (generateSlotCandidates) di computeFreeSlotsForDay — un solo
 * posto dove vive la generazione, cosi' i due percorsi non possono
 * disallinearsi tra loro.
 */
function computeDayScheduleForDay(
  dayKey: string,
  service: AvailabilityService,
  business: AvailabilityBusinessConfig,
  busyIntervals: BusyInterval[]
): DaySlot[] {
  const isoWeekday = getIsoWeekday(dayKey);
  const windows = business.weeklyHours[isoWeekday] ?? [];
  if (windows.length === 0) return [];

  const windowsMillis = windowBoundsMillis(dayKey, windows, business.timezone);
  const granularityMs = business.slotGranularityMinutes * 60_000;
  const durationMs = service.durationMinutes * 60_000;
  const sortedCandidates = generateSlotCandidates(windowsMillis, durationMs, granularityMs, busyIntervals);

  const slots: DaySlot[] = [];

  for (const slotStart of sortedCandidates) {
    const slotEnd = slotStart + durationMs;
    if (!isWithinAnyWindowMillis(slotStart, slotEnd, windowsMillis)) continue;

    const slotStartIso = new Date(slotStart).toISOString();
    if (!hasEnoughNotice(slotStartIso, business.minNoticeHours)) continue;

    const available = !busyIntervals.some((b) => intervalsOverlap(slotStart, slotEnd, b.start, b.end));
    slots.push({ time: slotStartIso, available });
  }

  return slots;
}

function busyFromFreebusyResult(busy: { start?: string | null; end?: string | null }[]): BusyInterval[] {
  return busy
    .filter((interval) => interval.start && interval.end)
    .map((interval) => ({
      start: new Date(interval.start as string).getTime(),
      end: new Date(interval.end as string).getTime(),
    }));
}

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
 * pausa pranzo, preavviso minimo e giorni di chiusura e' calcolata in
 * computeFreeSlotsForDay, deterministicamente, mai lasciata dedurre al
 * modello o all'interfaccia che chiama.
 */
// Una sola chiamata freebusy per l'intera giornata, dalla prima fascia
// all'ultima: se c'e' un buco tra due fasce (es. la pausa pranzo), freebusy
// non lo segnala mai come occupato di per se' — l'esclusione di quel buco
// viene dalla generazione dei candidati (generateSlotCandidates), non da
// questa chiamata. null se il giorno e' di chiusura settimanale: nessuna
// chiamata a Google in quel caso. Condivisa tra checkDayAvailability e
// getDaySchedule, un solo posto dove vive il fetch per un singolo giorno.
async function fetchDayBusyIntervals(
  calendar: CalendarClient,
  dayKey: string,
  business: AvailabilityBusinessConfig
): Promise<BusyInterval[] | null> {
  const isoWeekday = getIsoWeekday(dayKey);
  const windows = business.weeklyHours[isoWeekday] ?? [];
  if (windows.length === 0) return null;

  const windowsMillis = windowBoundsMillis(dayKey, windows, business.timezone);
  const outerStart = windowsMillis[0].start;
  const outerEnd = windowsMillis[windowsMillis.length - 1].end;

  const { busy } = await checkAvailability(
    calendar,
    new Date(outerStart).toISOString(),
    new Date(outerEnd).toISOString()
  );

  return busyFromFreebusyResult(busy);
}

export async function checkDayAvailability(
  calendar: CalendarClient,
  dayKey: string,
  service: AvailabilityService,
  business: AvailabilityBusinessConfig,
  maxSlots: number = MAX_DAY_AVAILABILITY_SLOTS
): Promise<{ hasAvailability: boolean; freeSlots: string[] }> {
  const busyIntervals = await fetchDayBusyIntervals(calendar, dayKey, business);
  if (busyIntervals === null) return { hasAvailability: false, freeSlots: [] };

  return computeFreeSlotsForDay(dayKey, service, business, busyIntervals, maxSlots);
}

/**
 * Come checkDayAvailability, ma per la vista completa della giornata (vedi
 * computeDayScheduleForDay): serve alla lista d'attesa, dove il cliente
 * deve poter scegliere anche un orario occupato. Stessa singola chiamata
 * freebusy (fetchDayBusyIntervals), mai due chiamate Calendar per la
 * stessa schermata.
 */
export async function getDaySchedule(
  calendar: CalendarClient,
  dayKey: string,
  service: AvailabilityService,
  business: AvailabilityBusinessConfig
): Promise<DaySlot[]> {
  const busyIntervals = await fetchDayBusyIntervals(calendar, dayKey, business);
  if (busyIntervals === null) return [];

  return computeDayScheduleForDay(dayKey, service, business, busyIntervals);
}

/**
 * Come checkDayAvailability, ma per TUTTI i giorni prenotabili di un mese
 * in una sola volta — una sola chiamata freebusy per l'intero mese
 * (dall'inizio della prima fascia del primo giorno utile alla fine
 * dell'ultima fascia dell'ultimo giorno) invece di una per giorno.
 * Nata per il calendario visuale della prenotazione: deve poter mostrare
 * subito quali giorni disattivare (nessuno slot libero) senza N
 * richieste solo per colorare la griglia. Riusa esattamente lo stesso
 * calcolo di checkDayAvailability (computeFreeSlotsForDay): stesse
 * regole di apertura/preavviso/sovrapposizione, mai duplicate — cambia
 * solo quante volte viene invocato e su quali intervalli busy gia' noti
 * (quelli dell'intero mese, non ricalcolati per ogni giorno). maxSlots=1
 * per ogni giorno: qui serve solo sapere SE c'e' disponibilita', non
 * quale sia — la vera lista di orari resta compito di
 * checkDayAvailability, chiamata solo quando il cliente sceglie
 * davvero un giorno.
 */
export async function checkMonthAvailability(
  calendar: CalendarClient,
  monthKey: string,
  fromDayKey: string,
  service: AvailabilityService,
  business: AvailabilityBusinessConfig
): Promise<Set<string>> {
  const [year, month] = monthKey.split('-').map(Number);
  const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const dayKeys: string[] = [];
  for (let d = 1; d <= totalDays; d += 1) {
    const key = `${monthKey}-${String(d).padStart(2, '0')}`;
    if (key >= fromDayKey) dayKeys.push(key);
  }
  if (dayKeys.length === 0) return new Set();

  let rangeStart: number | null = null;
  let rangeEnd: number | null = null;
  for (const key of dayKeys) {
    const windows = business.weeklyHours[getIsoWeekday(key)] ?? [];
    if (windows.length === 0) continue;
    const windowsMillis = windowBoundsMillis(key, windows, business.timezone);
    const start = windowsMillis[0].start;
    const end = windowsMillis[windowsMillis.length - 1].end;
    if (rangeStart === null || start < rangeStart) rangeStart = start;
    if (rangeEnd === null || end > rangeEnd) rangeEnd = end;
  }
  // Nessun giorno aperto in questo mese (configurazione estrema, es. tutto
  // chiuso): nessuna chiamata a Google da fare, nessun giorno disponibile.
  if (rangeStart === null || rangeEnd === null) return new Set();

  const { busy } = await checkAvailability(
    calendar,
    new Date(rangeStart).toISOString(),
    new Date(rangeEnd).toISOString()
  );
  const busyIntervals = busyFromFreebusyResult(busy);

  const daysWithAvailability = new Set<string>();
  for (const key of dayKeys) {
    const { hasAvailability } = computeFreeSlotsForDay(key, service, business, busyIntervals, 1);
    if (hasAvailability) daysWithAvailability.add(key);
  }
  return daysWithAvailability;
}
