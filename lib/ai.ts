import { Content, GoogleGenAI, Tool, Type } from '@google/genai';
import {
  cancelAppointmentRecord,
  findUniqueActiveAppointment,
  hasActiveAppointmentOnDay,
  insertAppointment,
  updateAppointmentTime,
} from './appointments';
import { logAppointmentEvent } from './appointmentEvents';
import { getClientName, upsertClientName } from './clients';
import {
  addMinutesIso,
  bookAppointment,
  buildCalendarClient,
  cancelAppointment,
  checkAvailability,
  checkDayAvailability,
  hasEnoughNotice,
  intervalsOverlap,
  rescheduleAppointment,
  type CalendarClient,
} from './calendar';
import { isAffirmativeConfirmation } from './confirmation';
import { formatLocalDateTime, formatOwnerDateTime, toDayKey } from './dateFormat';
import { getAuthenticatedGoogleClient } from './googleAuth';
import { supabase } from './supabase';
import { notifyOwner } from './whatsapp';
import { broadcastFreedSlot, notifyOwnerPush } from './webPush';
import {
  formatWeeklyHoursForPrompt,
  getIsoWeekday,
  hasAnyDayWithMultipleWindows,
  isWithinAnyWindow,
  parseWeeklyHours,
  type WeeklyHours,
} from './weeklyHours';

// @google/generative-ai e' deprecato (vedi
// https://github.com/google-gemini/deprecated-generative-ai-js): Google
// consiglia il nuovo SDK unificato @google/genai, che qui sostituisce
// GoogleGenerativeAI/ChatSession con GoogleGenAI/Chat. Differenza rilevante
// per il function calling: il vecchio SDK mandava indietro la
// functionResponse con un ruolo 'function' che l'API attuale rifiuta;
// chat.sendMessage del nuovo SDK la incapsula sempre con ruolo 'user'.
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Orario di un appuntamento esistente, formattato nel fuso orario locale
// del salone per essere mostrato al modello (che lo useraa per parlare col
// cliente). Intl.DateTimeFormat applica da solo l'ora legale/solare
// corretta per la data specifica — niente calcolo manuale di offset, che
// e' proprio la fonte dell'errore che stiamo correggendo qui.
interface BusinessConfig {
  id: string;
  name: string;
  weeklyHours: WeeklyHours;
  timezone: string;
  slotGranularityMinutes: number;
  ownerPhoneNumber: string | null;
  minNoticeHours: number;
  // Cache dell'access token OAuth Google (non il refresh token, quello
  // resta solo in env): letta qui, nella stessa query gia' eseguita per
  // il resto della configurazione, cosi' il caso "cache valida" non
  // costa nessuna lettura Supabase in piu'. null finche' non e' mai
  // stato fatto un refresh, o se e' scaduta.
  googleAccessToken: string | null;
  googleAccessTokenExpiresAt: string | null;
}

interface ServiceConfig {
  name: string;
  durationMinutes: number;
  priceEuros: number | null;
}

// Le durate configurate devono cadere sulla griglia di prenotazione del
// salone (slot_granularity_minutes): un servizio configurato male (es. 45
// minuti su una griglia da 30) verrebbe arrotondato per eccesso, cosi non
// rischiamo mai di accorciare un appuntamento rispetto a quanto serve.
function roundDurationToGranularity(
  serviceName: string,
  durationMinutes: number,
  granularityMinutes: number
): number {
  const rounded = Math.ceil(durationMinutes / granularityMinutes) * granularityMinutes;
  if (rounded !== durationMinutes) {
    console.warn(
      `Servizio "${serviceName}": durata ${durationMinutes} non e' un multiplo della granularita' (${granularityMinutes}), arrotondata a ${rounded}.`
    );
  }
  return rounded;
}

// addMinutesIso, checkDayAvailability e hasEnoughNotice vivono ora in
// lib/calendar.ts (esportate), isWithinAnyWindow in lib/weeklyHours.ts: la
// prenotazione a bottoni in /account le riusa direttamente, senza passare
// da qui — un solo posto dove vive questo calcolo, non duplicato tra
// motore AI e interfaccia a bottoni.

// Configurazione del salone (orari, servizi e le loro durate), letta da
// Supabase invece che hardcoded nel prompt: cosi lo stesso motore serve
// verticali diversi solo cambiando le righe in businesses/services, non il
// codice (principio 2 di CLAUDE.md). Ancora single-tenant: prendiamo la
// prima (unica) riga di businesses.
async function loadBusinessConfig(): Promise<{
  business: BusinessConfig;
  services: ServiceConfig[];
} | null> {
  const { data: businessRow, error: businessError } = await supabase
    .from('businesses')
    .select(
      'id, name, weekly_hours, timezone, slot_granularity_minutes, owner_phone_number, min_notice_hours, google_access_token, google_access_token_expires_at'
    )
    .limit(1)
    .maybeSingle();

  if (businessError || !businessRow) {
    console.error('Errore nel caricare la configurazione del salone da Supabase:', businessError);
    return null;
  }

  const { data: serviceRows, error: servicesError } = await supabase
    .from('services')
    .select('name, duration_minutes, price_euros')
    .eq('business_id', businessRow.id);

  if (servicesError) {
    console.error('Errore nel caricare i servizi da Supabase:', servicesError);
    return null;
  }

  const business: BusinessConfig = {
    id: businessRow.id,
    name: businessRow.name,
    weeklyHours: parseWeeklyHours(businessRow.weekly_hours),
    timezone: businessRow.timezone,
    slotGranularityMinutes: businessRow.slot_granularity_minutes,
    ownerPhoneNumber: businessRow.owner_phone_number ?? null,
    minNoticeHours: businessRow.min_notice_hours,
    googleAccessToken: businessRow.google_access_token ?? null,
    googleAccessTokenExpiresAt: businessRow.google_access_token_expires_at ?? null,
  };

  const services: ServiceConfig[] = (serviceRows ?? []).map((row) => ({
    name: row.name,
    durationMinutes: roundDurationToGranularity(
      row.name,
      row.duration_minutes,
      business.slotGranularityMinutes
    ),
    priceEuros: row.price_euros ?? null,
  }));

  return { business, services };
}

// Persona minimale: e' una versione ridotta di quella che abbiamo
// disegnato (onesta, non inventa, consulta il calendario prima di
// rispondere). La whitelist completa e l'escalation arriveranno nei
// prossimi anelli — qui vogliamo solo vedere la catena funzionare.
function buildClientNameInstruction(clientName: string | null): string {
  if (clientName) {
    return `Il cliente si chiama ${clientName}: lo sai gia', non chiederglielo di nuovo. Puoi
usare il suo nome quando ti sembra naturale, ma non e' obbligatorio farlo a
ogni messaggio.`;
  }

  return `Non conosci ancora il nome di questo cliente. Prima di proporre un
orario per qualunque servizio, chiedigli nome e cognome con UNA sola
domanda (non un interrogatorio). Appena te li comunica, chiama lo strumento
provide_client_name con il nome esatto che ti ha dato, poi prosegui
normalmente con la richiesta.

Se lo strumento book_appointment ti risponde con needsClientName, non e' un
errore tecnico: significa che manca ancora il nome del cliente. Chiedilo
esplicitamente e aspetta la sua risposta prima di riproporre l'orario o di
richiamare book_appointment.`;
}

function buildSystemInstruction(
  business: BusinessConfig,
  services: ServiceConfig[],
  clientName: string | null
): string {
  const servicesText = services.length
    ? services
        .map((s) =>
          s.priceEuros !== null
            ? `- ${s.name} (${s.durationMinutes} minuti, ${s.priceEuros}€)`
            : `- ${s.name} (${s.durationMinutes} minuti, prezzo non configurato)`
        )
        .join('\n')
    : '(nessun servizio configurato)';

  return `
Sei la receptionist virtuale di ${business.name}. Rispondi in italiano, in
modo naturale e cordiale, come farebbe una persona vera al telefono.

Oggi e' ${new Date().toLocaleDateString('it-IT', { timeZone: business.timezone })}, fuso orario ${business.timezone}.
Questa data e' sempre quella vera in questo momento, anche se in un turno
precedente di questa stessa conversazione (anche tu stesso) hai detto o
calcolato una data diversa: in caso di discrepanza, fidati sempre e solo
di questo valore, mai di quanto detto prima.
Orario di apertura: ${formatWeeklyHoursForPrompt(business.weeklyHours)}.${
    hasAnyDayWithMultipleWindows(business.weeklyHours)
      ? `
Quando un giorno ha piu' fasce orarie separate da un intervallo (come
nell'esempio sopra), quell'intervallo e' chiuso: non proporre ne'
prenotare in quell'orario.`
      : ''
  }

Servizi disponibili, con la loro durata:
${servicesText}

${buildClientNameInstruction(clientName)}

Quando chiami check_availability o book_appointment, usa esattamente uno
dei nomi di servizio elencati sopra: la durata la calcoliamo noi in base al
servizio scelto, non serve che la stimi o la chieda tu — indica solo
l'orario di inizio.

Usa lo strumento check_availability per controllare il calendario prima di
proporre un orario. Non inventare mai la disponibilita.

check_availability ti risponde con un campo available (true/false): e'
l'unico dato da cui dipende cosa dici al cliente sulla disponibilita' —
non calcolare tu la sovrapposizione leggendo gli orari in busy (presente
solo come riferimento, non e' per te da interpretare o da cui dedurre
nulla). Se available e' true, procedi pure a proporre l'orario.

Se invece available e' false, NON limitarti a dirlo e a chiedere al
cliente di indovinare un altro orario a caso: usa prima lo strumento
check_day_availability per lo stesso giorno e servizio. Ti risponde con
hasAvailability (se quel giorno ha almeno un orario libero) e freeSlots
(alcuni orari liberi di esempio, gia' verificati). Se hasAvailability e'
false, dillo chiaramente al cliente — quel giorno e' completamente pieno —
e proponi di controllare un altro giorno, senza continuare a chiedergli
altri orari nello stesso giorno. Se invece hasAvailability e' true,
proponi uno degli orari in freeSlots (verificandolo comunque con
check_availability, come sempre, prima di proporlo). Non dire mai che un
orario e' libero se available non e' true.

Non prenotare mai nello stesso turno in cui proponi un orario: prima
proponi, poi aspetta che il cliente confermi esplicitamente (es. "si",
"va bene", "confermo") in un messaggio successivo. Solo a quel punto usa lo
strumento book_appointment per scrivere l'appuntamento sul calendario.

Per spostare o cancellare un appuntamento esistente usa
reschedule_appointment o cancel_appointment. Non devi indicare tu quale
appuntamento: viene trovato dal numero di telefono del cliente. Se lo
strumento ti risponde con needsClarification e una lista di appuntamenti,
significa che il cliente ne ha piu' di uno: fai UNA sola domanda per capire
a quale si riferisce, usando i dati che ti sono stati dati (servizio e
orario), non inventarne altri. Se ti risponde che non risulta nessun
appuntamento, dillo onestamente.

Importante: una volta che il cliente ha specificato a quale appuntamento si
riferisce (rispondendo alla domanda di chiarimento, o indicandolo lui
stesso fin dall'inizio), devi ripetere il campo ref di quell'appuntamento
come appointment_ref in OGNI chiamata successiva a check_availability,
reschedule_appointment o cancel_appointment per questa stessa richiesta —
altrimenti la ricerca ripartirebbe da capo e potrebbe tornare ambigua,
perdendo la scelta gia' fatta dal cliente. ref e' un identificatore, non un
orario: copialo esattamente come lo ricevi (dal ref di appointmentFound, o
dal ref del candidato scelto in needsClarification), non provare a
ricostruirlo o a dedurlo dall'ora che il cliente ti ha detto.

Per uno spostamento, dopo aver trovato l'appuntamento (appointmentFound),
controlla il nuovo orario con check_availability usando lo stesso servizio
(e appointment_ref se il cliente ne ha piu' di uno), poi proponilo al
cliente e aspetta una conferma esplicita in un messaggio successivo prima
di richiamare reschedule_appointment con lo stesso appointment_ref. Per una
cancellazione non serve check_availability: reschedule_appointment e
cancel_appointment ti diranno loro stessi quando proporre e quando aspettare
conferma.

Gli strumenti book_appointment, reschedule_appointment e cancel_appointment
ti diranno se l'operazione e' andata a buon fine. Comunica il risultato al
cliente in modo onesto: se e' riuscita, confermala chiaramente; se e'
fallita, dillo onestamente e digli che qualcuno lo ricontattera' per
sistemare le cose a mano — non dare mai per scontato, e non far credere,
che un'operazione sia riuscita se non lo e' davvero. Questo vale in modo
assoluto: se il campo success della risposta non e' true, non scrivere mai
una frase che suoni come una conferma ("e' confermato", "ci vediamo",
"fatto", ecc.), nemmeno per cortesia o per chiudere la conversazione in
modo piacevole — e' meglio un tono incerto che una falsa certezza.

Se uno di questi strumenti ti risponde con needsSeparateConfirmation, non
e' un errore tecnico: puo' voler dire che hai provato ad agire nello stesso
turno in cui hai appena verificato qualcosa, oppure che l'ultimo messaggio
del cliente non e' stato riconosciuto come una conferma chiara. In
entrambi i casi non dire che l'operazione e' fallita: proponi di nuovo e
aspetta una risposta inequivocabile in un messaggio separato.

Se invece ti risponde con needsEscalation, significa che manca il preavviso
minimo richiesto per uno spostamento o una cancellazione: in questo caso
non riprovare e non proporre nulla di alternativo da solo. Di' onestamente
al cliente che questa richiesta va gestita direttamente dal professionista
e che verra' ricontattato.
`;
}

function buildTools(services: ServiceConfig[]): Tool[] {
  const serviceNames = services.map((s) => s.name);

  return [
    {
      functionDeclarations: [
        {
          name: 'check_availability',
          description:
            'Controlla se il servizio richiesto e libero sul calendario del salone, a partire da un certo orario. La durata la calcoliamo noi in base al servizio: non va indicata.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              service: {
                type: Type.STRING,
                format: 'enum',
                enum: serviceNames,
                description: 'Nome esatto del servizio richiesto dal cliente.',
              },
              start: {
                type: Type.STRING,
                description:
                  'Inizio dell\'intervallo da controllare, ISO 8601 con fuso orario, es. 2026-07-25T14:00:00+02:00',
              },
              appointment_ref: {
                type: Type.STRING,
                description:
                  "Solo se stai verificando un nuovo orario per uno spostamento di un appuntamento esistente: il ref di quell'appuntamento (quello che reschedule_appointment ti ha dato in appointmentFound o needsClarification). E' un identificatore, non un orario: copialo esattamente, non calcolarlo. Non indicarlo per una prenotazione nuova.",
              },
            },
            required: ['service', 'start'],
          },
        },
        {
          name: 'check_day_availability',
          description:
            "Controlla se il servizio richiesto ha almeno un orario libero in un giorno intero, con alcuni orari di esempio gia' verificati. Usalo quando un orario specifico risulta occupato, prima di chiedere al cliente di indovinarne un altro nello stesso giorno.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              service: {
                type: Type.STRING,
                format: 'enum',
                enum: serviceNames,
                description: 'Nome esatto del servizio richiesto dal cliente.',
              },
              date: {
                type: Type.STRING,
                description: 'Giorno da controllare, formato YYYY-MM-DD, es. 2026-07-25.',
              },
            },
            required: ['service', 'date'],
          },
        },
        {
          name: 'provide_client_name',
          description:
            'Registra nome e cognome del cliente, non appena te li comunica. Non serve una conferma esplicita: usalo appena il cliente dice come si chiama.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              name: {
                type: Type.STRING,
                description: 'Nome e cognome del cliente, esattamente come li ha forniti.',
              },
            },
            required: ['name'],
          },
        },
        {
          name: 'book_appointment',
          description:
            'Scrive l\'appuntamento sul calendario del salone. Usalo solo dopo che il cliente ha confermato esplicitamente un orario in un messaggio successivo alla proposta. La durata la calcoliamo noi in base al servizio: non va indicata.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              service: {
                type: Type.STRING,
                format: 'enum',
                enum: serviceNames,
                description: 'Nome esatto del servizio confermato dal cliente.',
              },
              start: {
                type: Type.STRING,
                description: 'Inizio dell\'appuntamento, ISO 8601 con fuso orario',
              },
              summary: {
                type: Type.STRING,
                description:
                  'Titolo dell\'evento, es. nome del cliente e servizio se noti',
              },
            },
            required: ['service', 'start', 'summary'],
          },
        },
        {
          name: 'reschedule_appointment',
          description:
            "Sposta l'appuntamento attivo del cliente (trovato dal suo numero di telefono) a un nuovo orario. Esegue lo spostamento reale solo dopo una conferma esplicita del cliente in un messaggio successivo alla proposta.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              new_start: {
                type: Type.STRING,
                description: 'Nuovo orario di inizio proposto, ISO 8601 con fuso orario',
              },
              appointment_ref: {
                type: Type.STRING,
                description:
                  "Se il cliente ha piu' di un appuntamento attivo e ha gia' specificato quale intende (in questo messaggio o in uno precedente), il ref di quell'appuntamento — quello scelto dalla lista di needsClarification, o il ref gia' visto in appointmentFound. E' un identificatore, non un orario: copialo esattamente, non calcolarlo. Omettilo solo alla primissima richiesta, quando non sai ancora se ce n'e' piu' di uno.",
              },
            },
            required: ['new_start'],
          },
        },
        {
          name: 'cancel_appointment',
          description:
            "Cancella l'appuntamento attivo del cliente (trovato dal suo numero di telefono). Esegue la cancellazione reale solo dopo una conferma esplicita del cliente in un messaggio successivo alla proposta.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              appointment_ref: {
                type: Type.STRING,
                description:
                  "Se il cliente ha piu' di un appuntamento attivo e ha gia' specificato quale intende cancellare (in questo messaggio o in uno precedente), il ref di quell'appuntamento — quello scelto dalla lista di needsClarification. E' un identificatore, non un orario: copialo esattamente, non calcolarlo. Omettilo solo alla primissima richiesta, quando non sai ancora se ce n'e' piu' di uno.",
              },
            },
          },
        },
      ],
    },
  ];
}

const CONVERSATION_SESSIONS_TABLE = 'conversation_sessions';

interface PendingProposal {
  service: string;
  start: string;
  proposedAt: string;
  // Quale appuntamento ESISTENTE e' coinvolto (il suo id), presente solo
  // per reschedule/cancel quando il cliente ne ha piu' di uno attivo e ha
  // dovuto disambiguare quale intende. E' un id opaco, non un orario: il
  // modello lo ricopia senza doverlo interpretare o ricalcolare, evitando
  // la classe di errori di fuso orario che un timestamp inviterebbe.
  appointmentRef?: string;
  // Vero se il cliente ha gia' dato una conferma affermativa genuina per
  // QUESTA proposta, ma l'esecuzione di book_appointment e' stata bloccata
  // dal cancello sul nome cliente (needsClientName): la conferma non va
  // persa. Vive sullo stesso oggetto di service/start apposta: se la
  // proposta cambia o scade (isPendingProposalMatch torna false), sparisce
  // con lei senza bisogno di ripulirlo esplicitamente altrove.
  confirmedAwaitingName?: boolean;
}

interface SessionState {
  history: Content[];
  pendingProposal: PendingProposal | null;
}

// Ricevuta visiva per la chat web (card invece di fumetto): valorizzata
// solo quando QUESTO turno ha eseguito con successo una delle tre azioni
// che scrivono davvero sul calendario — mai dedotta dal solo testo del
// modello, stesso principio di forcedReply. dateTime arriva gia'
// formattato nel fuso del salone (formatLocalDateTime): la chat non deve
// conoscere il timezone per mostrarlo.
export interface BookingConfirmed {
  service: string;
  dateTime: string;
  action: 'created' | 'rescheduled' | 'cancelled';
}

export interface AskReceptionistResult {
  reply: string;
  // Vero se il turno si chiude con una pendingProposal in sospeso: stesso
  // identico valore gia' persistito su Supabase (saveSessionState), non
  // logica duplicata — vedi il fondo di askReceptionist.
  awaitingConfirmation: boolean;
  bookingConfirmed: BookingConfirmed | null;
}

// Sotto questa soglia di inattivita' la cronologia grezza si azzera (vedi
// shouldResetHistory): un silenzio piu' lungo di una giornata lavorativa
// tipica non deve lasciare in vita frasi del modello legate a un contesto
// ormai superato.
const HISTORY_STALE_HOURS = 6;

// Oltre questa soglia di entry (non "messaggi utente": ogni chiamata di
// strumento aggiunge piu' voci) la cronologia si azzera comunque, a
// prescindere dalle date: igiene generale contro una crescita illimitata
// del contesto, indipendente dal bug di ancoraggio.
const HISTORY_MAX_ENTRIES = 60;

// Vero se la cronologia grezza va azzerata prima di questo turno. Bug
// osservato in produzione: il modello, in una conversazione molto lunga,
// tende ad "ancorarsi" a una data che ha gia' menzionato lui stesso in un
// turno precedente, ignorando la data corrente ricalcolata a ogni system
// prompt (vedi CLAUDE.md). Un troncamento parziale non basterebbe: anche
// tenendo solo le ultime N battute, le frasi del modello che citano la
// data vecchia resterebbero nella history — serve azzerare del tutto.
//
// Due criteri indipendenti, entrambi sufficienti da soli:
// - cambio di giorno locale nel fuso del salone dall'ultima attivita': e'
//   il criterio piu' preciso, mirato esattamente al bug osservato (28->29
//   luglio), a prescindere da quante ore siano effettivamente passate;
// - inattivita' prolungata (HISTORY_STALE_HOURS): rete di sicurezza
//   generica, cattura anche un silenzio lungo che non attraversa
//   mezzanotte nel fuso del salone.
function shouldResetHistory(lastUpdatedIso: string, timezone: string): boolean {
  const inactivityHours = (Date.now() - new Date(lastUpdatedIso).getTime()) / 3_600_000;
  if (inactivityHours >= HISTORY_STALE_HOURS) return true;

  const lastDayKey = toDayKey(new Date(lastUpdatedIso), timezone);
  const todayKey = toDayKey(new Date(), timezone);
  return lastDayKey !== todayKey;
}

// Stato per numero di telefono, persistito su Supabase (tabella
// conversation_sessions) cosi il modello ricorda cosa ha gia' proposto tra
// un messaggio e l'altro anche tra riavvii e piu' istanze del server.
async function loadSessionState(phone: string, timezone: string): Promise<SessionState> {
  const { data, error } = await supabase
    .from(CONVERSATION_SESSIONS_TABLE)
    .select('history, pending_proposal, updated_at')
    .eq('phone_number', phone)
    .maybeSingle();

  if (error) {
    console.error('Errore nel caricare lo stato della conversazione da Supabase:', error);
    return { history: [], pendingProposal: null };
  }

  const history = (data?.history as Content[] | null) ?? [];
  const pendingProposal = (data?.pending_proposal as PendingProposal | null) ?? null;

  // Il reset avviene solo qui, in lettura: non serve una scrittura separata
  // su Supabase, la history vuota (o azzerata) restituita qui e' quella con
  // cui la chat riparte, e il consueto saveSessionState di fine turno
  // sovrascrive comunque l'intera riga con la nuova history del turno
  // corrente — la propaga da sola.
  if (data?.updated_at && shouldResetHistory(data.updated_at, timezone)) {
    return { history: [], pendingProposal: null };
  }
  if (history.length > HISTORY_MAX_ENTRIES) {
    return { history: [], pendingProposal: null };
  }

  return { history, pendingProposal };
}

async function saveSessionState(
  phone: string,
  history: Content[],
  pendingProposal: PendingProposal | null
): Promise<void> {
  const { error } = await supabase.from(CONVERSATION_SESSIONS_TABLE).upsert({
    phone_number: phone,
    history,
    pending_proposal: pendingProposal,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    console.error('Errore nel salvare lo stato della conversazione su Supabase:', error);
  }
}

// Per la cancellazione account: la cronologia della conversazione
// (WhatsApp/chat) e' dato del cliente tanto quanto la prenotazione stessa
// — esportata perche' app/account/actions.ts la richiama, un solo posto
// dove vive la tabella conversation_sessions.
export async function deleteConversationSession(phone: string): Promise<boolean> {
  const { error } = await supabase.from(CONVERSATION_SESSIONS_TABLE).delete().eq('phone_number', phone);

  if (error) {
    console.error("Errore nell'eliminare lo stato della conversazione su Supabase:", error);
    return false;
  }
  return true;
}

// Una proposta in sospeso scade dopo un po': non deve restare confermabile
// a tempo indeterminato da un messaggio arrivato per coincidenza molto piu'
// tardi, magari fuori contesto.
const PROPOSAL_TTL_MINUTES = 30;

function isPendingProposalMatch(
  pendingProposal: PendingProposal | null,
  serviceName: string,
  startIso: string,
  appointmentRef?: string
): boolean {
  if (!pendingProposal) return false;
  if (pendingProposal.service !== serviceName) return false;
  if (new Date(pendingProposal.start).getTime() !== new Date(startIso).getTime()) return false;

  // Se il chiamante specifica quale appuntamento esistente intende, deve
  // corrispondere a quello con cui la proposta e' stata impostata: senza
  // questo controllo, una conferma potrebbe agire sull'appuntamento
  // sbagliato quando il cliente ne ha piu' di uno attivo. Confronto diretto
  // di stringhe (id), nessun parsing di date coinvolto.
  if (appointmentRef !== undefined && pendingProposal.appointmentRef !== appointmentRef) {
    return false;
  }

  const ageMinutes = (Date.now() - new Date(pendingProposal.proposedAt).getTime()) / 60_000;
  return ageMinutes <= PROPOSAL_TTL_MINUTES;
}

// hasEnoughNotice vive ora in lib/calendar.ts (esportata), notifyOwner in
// lib/whatsapp.ts — stesso motivo di checkDayAvailability sopra: riusate
// direttamente dalla prenotazione a bottoni in /account, non duplicate.

const NEEDS_SEPARATE_CONFIRMATION_RESPONSE = {
  success: false,
  needsSeparateConfirmation: true,
  reason: 'Non e arrivata una conferma affermativa e inequivocabile del cliente, collegata a una proposta specifica.',
};

// Testo per il cliente scritto qui, non lasciato comporre al modello: un
// bug reale in produzione ha mostrato che il modello puo' ricevere un
// esito non di successo e scrivere comunque una frase di successo ("e'
// confermato!", "a presto!") nella risposta finale, contraddicendo
// l'esito vero — esattamente cio' che il principio 4 vieta, solo che qui
// succede nel testo, non nell'esecuzione (che resta corretta). Il modello
// tende a "chiudere" le conversazioni con un tono di successo a
// prescindere da cosa il tool abbia davvero restituito, quindi per
// qualunque esito diverso da success:true su book/reschedule/cancel il
// codice decide il testo finale, non il modello.
const NEEDS_CONFIRMATION_CUSTOMER_REPLY =
  'Non ho ricevuto una conferma chiara e collegata a una proposta specifica. Puoi confermare di nuovo, in modo esplicito (es. "si, confermo"), in un prossimo messaggio?';
const NEEDS_ESCALATION_CUSTOMER_REPLY =
  'Per questa richiesta serve l\'intervento diretto del professionista: ti ricontattera\' al piu\' presto per sistemarla.';
// Stesso rischio di needsSeparateConfirmation/needsEscalation: il cliente
// ha appena scritto qualcosa che assomiglia a una conferma, quindi il testo
// non e' lasciato comporre al modello (principio 7).
const NEEDS_CLIENT_NAME_CUSTOMER_REPLY =
  'Prima di confermare la prenotazione, mi dici il tuo nome e cognome?';
// Fallback per un vero tentativo di scrittura (calendario) che fallisce
// DOPO una conferma genuina — stesso identico rischio di
// needsSeparateConfirmation/needsEscalation (il cliente ha appena detto
// "si", il modello e' portato a chiudere con un tono di successo), quindi
// stessa disciplina: lo decide il codice, non il modello.
const GENERIC_FAILURE_CUSTOMER_REPLY =
  'Mi dispiace, non sono riuscita a completare questa richiesta. Ti faccio ricontattare da chi si occupa del salone.';

interface ToolContext {
  from: string;
  text: string;
  business: BusinessConfig;
  services: ServiceConfig[];
  pendingProposal: PendingProposal | null;
  isFirstToolCallThisTurn: boolean;
  calendar: CalendarClient;
}

// forcedReply e' dichiarato esplicitamente da ognuno dei percorsi qui
// sotto, non dedotto dalla forma della risposta: needsClarification e
// appointmentFound restituiscono entrambi {success:false, ...}, ma il
// primo e' una domanda e il secondo guida il modello a continuare
// (check_availability, o proporre la cancellazione) — nessuno dei due e'
// un esito terminale che rischi di essere raccontato come un successo.
// Solo needsSeparateConfirmation, needsEscalation, e un vero fallimento
// di scrittura dopo una conferma genuina lo sono, e per quelli il testo
// e' fisso.
type ToolOutcome = {
  response: Record<string, unknown>;
  pendingProposal: PendingProposal | null;
  forcedReply: string | null;
  // null in ogni ramo tranne l'esito di successo reale (dopo
  // rescheduleAppointment/cancelAppointment, outcome.success): stesso
  // principio di forcedReply, mai dedotto dal solo testo del modello.
  bookingConfirmed: BookingConfirmed | null;
};

async function handleRescheduleAppointment(
  args: { new_start: string; appointment_ref?: string },
  ctx: ToolContext
): Promise<ToolOutcome> {
  const lookup = await findUniqueActiveAppointment(ctx.from, args.appointment_ref);

  if (lookup.status === 'none') {
    return {
      response: { success: false, reason: 'Non risulta nessun appuntamento attivo per questo numero.' },
      pendingProposal: ctx.pendingProposal,
      forcedReply: null,
      bookingConfirmed: null,
    };
  }
  if (lookup.status === 'unresolvable') {
    // Duplicati veri (stesso servizio, stesso orario): nessuna domanda di
    // chiarimento potrebbe isolarne uno con genuina certezza, quindi non
    // proviamo nemmeno — escalation onesta invece di agire su una scelta
    // arbitraria del modello, o di rischiare un fallimento tecnico a valle
    // che il cliente vedrebbe come un generico "non ci sono riuscita".
    console.warn(
      `reschedule_appointment: appuntamenti duplicati (stesso servizio, stesso orario) per ${ctx.from}, escalation invece di disambiguazione.`
    );
    return {
      response: {
        success: false,
        needsEscalation: true,
        reason:
          'Ci sono piu appuntamenti attivi identici (stesso servizio, stesso orario): non e sicuro sceglierne uno in autonomia.',
      },
      pendingProposal: null,
      forcedReply: NEEDS_ESCALATION_CUSTOMER_REPLY,
      bookingConfirmed: null,
    };
  }
  if (lookup.status === 'ambiguous') {
    return {
      response: {
        success: false,
        needsClarification: true,
        appointments: lookup.candidates.map((a) => ({
          service: a.serviceName,
          start: formatLocalDateTime(a.startTime, ctx.business.timezone),
          ref: a.id,
        })),
      },
      pendingProposal: ctx.pendingProposal,
      forcedReply: null,
      bookingConfirmed: null,
    };
  }

  const { appointment } = lookup;

  if (!hasEnoughNotice(appointment.startTime, ctx.business.minNoticeHours)) {
    return {
      response: {
        success: false,
        needsEscalation: true,
        reason: 'Il preavviso rimasto non e sufficiente per uno spostamento in autonomia.',
      },
      pendingProposal: null,
      forcedReply: NEEDS_ESCALATION_CUSTOMER_REPLY,
      bookingConfirmed: null,
    };
  }

  const isMatchingProposal = isPendingProposalMatch(
    ctx.pendingProposal,
    appointment.serviceName,
    args.new_start,
    args.appointment_ref
  );
  const hasGenuineConfirmation =
    ctx.isFirstToolCallThisTurn && isMatchingProposal && isAffirmativeConfirmation(ctx.text);

  if (!hasGenuineConfirmation) {
    if (isMatchingProposal) {
      console.warn(
        `reschedule_appointment rifiutata dal guardrail per ${ctx.from}: messaggio non riconosciuto come conferma affermativa.`
      );
      return {
        response: NEEDS_SEPARATE_CONFIRMATION_RESPONSE,
        pendingProposal: ctx.pendingProposal,
        forcedReply: NEEDS_CONFIRMATION_CUSTOMER_REPLY,
        bookingConfirmed: null,
      };
    }

    // Primo contatto per questo nuovo orario: nessuna disponibilita'
    // ancora verificata per il nuovo slot. Diciamo al modello quale
    // appuntamento abbiamo trovato, cosi puo' controllare il nuovo orario
    // con check_availability (che imposta la proposta in sospeso) prima
    // di proporlo al cliente.
    return {
      response: {
        success: false,
        appointmentFound: {
          service: appointment.serviceName,
          currentStart: formatLocalDateTime(appointment.startTime, ctx.business.timezone),
          ref: appointment.id,
        },
        reason:
          'Controlla la disponibilita del nuovo orario con check_availability (stesso servizio) prima di proporlo al cliente.',
      },
      pendingProposal: ctx.pendingProposal,
      forcedReply: null,
      bookingConfirmed: null,
    };
  }

  const durationMinutes =
    ctx.services.find((s) => s.name === appointment.serviceName)?.durationMinutes ??
    appointment.durationMinutes;
  const newEnd = addMinutesIso(args.new_start, durationMinutes);

  const outcome = await rescheduleAppointment(
    ctx.calendar,
    appointment.calendarEventId,
    args.new_start,
    newEnd
  );

  if (outcome.success) {
    await logAppointmentEvent({
      businessId: ctx.business.id,
      eventType: 'rescheduled',
      actor: 'client_chat',
      phoneNumber: ctx.from,
      clientName: await getClientName(ctx.from),
      serviceName: appointment.serviceName,
      startTime: args.new_start,
      previousStartTime: appointment.startTime,
    });
    const saved = await updateAppointmentTime(appointment.id, args.new_start, newEnd, durationMinutes);

    if (saved) {
      await notifyOwner(
        ctx.business,
        `Appuntamento spostato: ${appointment.serviceName}, cliente ${ctx.from}, nuovo orario ${formatOwnerDateTime(args.new_start, ctx.business.timezone)}.`
      );
    } else {
      // Il calendario riflette gia' il nuovo orario, ma la nostra tabella
      // e' rimasta con quello vecchio: un futuro reschedule/cancel di
      // questo cliente ragionerebbe su un orario/preavviso sbagliato.
      await notifyOwner(
        ctx.business,
        `ATTENZIONE: appuntamento di ${appointment.serviceName} (cliente ${ctx.from}) spostato su Calendar al nuovo orario ${formatOwnerDateTime(args.new_start, ctx.business.timezone)}, ma il sistema di prenotazione non risulta aggiornato: mostrera' ancora il vecchio orario. Verificare a mano su Calendar.`
      );
    }

    // Uno spostamento libera il vecchio slot esattamente come una
    // cancellazione — stesso avviso broadcast, sul vecchio orario (quello
    // nuovo e' appena stato occupato, non liberato).
    await broadcastFreedSlot(ctx.business, {
      serviceName: appointment.serviceName,
      startTime: appointment.startTime,
    });
  }

  return {
    response: outcome,
    pendingProposal: null,
    // Vero tentativo di scrittura dopo una conferma genuina: se e'
    // fallito, stesso rischio (e stessa disciplina) di
    // needsSeparateConfirmation/needsEscalation.
    forcedReply: outcome.success ? null : GENERIC_FAILURE_CUSTOMER_REPLY,
    bookingConfirmed: outcome.success
      ? {
          service: appointment.serviceName,
          dateTime: formatLocalDateTime(args.new_start, ctx.business.timezone),
          action: 'rescheduled',
        }
      : null,
  };
}

async function handleCancelAppointment(
  args: { appointment_ref?: string },
  ctx: ToolContext
): Promise<ToolOutcome> {
  const lookup = await findUniqueActiveAppointment(ctx.from, args.appointment_ref);

  if (lookup.status === 'none') {
    return {
      response: { success: false, reason: 'Non risulta nessun appuntamento attivo per questo numero.' },
      pendingProposal: ctx.pendingProposal,
      forcedReply: null,
      bookingConfirmed: null,
    };
  }
  if (lookup.status === 'unresolvable') {
    console.warn(
      `cancel_appointment: appuntamenti duplicati (stesso servizio, stesso orario) per ${ctx.from}, escalation invece di disambiguazione.`
    );
    return {
      response: {
        success: false,
        needsEscalation: true,
        reason:
          'Ci sono piu appuntamenti attivi identici (stesso servizio, stesso orario): non e sicuro sceglierne uno in autonomia.',
      },
      pendingProposal: null,
      forcedReply: NEEDS_ESCALATION_CUSTOMER_REPLY,
      bookingConfirmed: null,
    };
  }
  if (lookup.status === 'ambiguous') {
    return {
      response: {
        success: false,
        needsClarification: true,
        appointments: lookup.candidates.map((a) => ({
          service: a.serviceName,
          start: formatLocalDateTime(a.startTime, ctx.business.timezone),
          ref: a.id,
        })),
      },
      pendingProposal: ctx.pendingProposal,
      forcedReply: null,
      bookingConfirmed: null,
    };
  }

  const { appointment } = lookup;

  if (!hasEnoughNotice(appointment.startTime, ctx.business.minNoticeHours)) {
    return {
      response: {
        success: false,
        needsEscalation: true,
        reason: 'Il preavviso rimasto non e sufficiente per una cancellazione in autonomia.',
      },
      pendingProposal: null,
      forcedReply: NEEDS_ESCALATION_CUSTOMER_REPLY,
      bookingConfirmed: null,
    };
  }

  const isMatchingProposal = isPendingProposalMatch(
    ctx.pendingProposal,
    appointment.serviceName,
    appointment.startTime,
    appointment.id
  );
  const hasGenuineConfirmation =
    ctx.isFirstToolCallThisTurn && isMatchingProposal && isAffirmativeConfirmation(ctx.text);

  if (!hasGenuineConfirmation) {
    if (isMatchingProposal) {
      console.warn(
        `cancel_appointment rifiutata dal guardrail per ${ctx.from}: messaggio non riconosciuto come conferma affermativa.`
      );
      return {
        response: NEEDS_SEPARATE_CONFIRMATION_RESPONSE,
        pendingProposal: ctx.pendingProposal,
        forcedReply: NEEDS_CONFIRMATION_CUSTOMER_REPLY,
        bookingConfirmed: null,
      };
    }

    // Qui non c'e' un check_availability a impostare la proposta in
    // sospeso: la "proposta" e' l'appuntamento stesso trovato ora (gia'
    // disambiguato, se appointment_ref era stato passato), quindi la
    // impostiamo noi al momento del primo contatto — appointmentRef e'
    // l'id dell'appuntamento stesso, non c'e' un "nuovo orario" separato
    // in un cancel.
    return {
      response: {
        success: false,
        appointmentFound: {
          service: appointment.serviceName,
          start: formatLocalDateTime(appointment.startTime, ctx.business.timezone),
          ref: appointment.id,
        },
        reason:
          'Proponi al cliente di cancellare questo appuntamento e aspetta una conferma esplicita in un messaggio successivo.',
      },
      pendingProposal: {
        service: appointment.serviceName,
        start: appointment.startTime,
        appointmentRef: appointment.id,
        proposedAt: new Date().toISOString(),
      },
      forcedReply: null,
      bookingConfirmed: null,
    };
  }

  const outcome = await cancelAppointment(ctx.calendar, appointment.calendarEventId);

  if (outcome.success) {
    await logAppointmentEvent({
      businessId: ctx.business.id,
      eventType: 'cancelled',
      actor: 'client_chat',
      phoneNumber: ctx.from,
      clientName: await getClientName(ctx.from),
      serviceName: appointment.serviceName,
      startTime: appointment.startTime,
    });
    const saved = await cancelAppointmentRecord(appointment.id);

    if (saved) {
      await notifyOwner(
        ctx.business,
        `Appuntamento cancellato: ${appointment.serviceName}, cliente ${ctx.from}, orario ${formatOwnerDateTime(appointment.startTime, ctx.business.timezone)}.`
      );
    } else {
      // Il calendario non ha piu' l'evento, ma la nostra tabella lo mostra
      // ancora come confirmed: un futuro reschedule/cancel di questo
      // cliente lo troverebbe "attivo" e fallirebbe sul calendario in modo
      // confuso invece di dire onestamente che non c'e' piu'.
      await notifyOwner(
        ctx.business,
        `ATTENZIONE: appuntamento di ${appointment.serviceName} (cliente ${ctx.from}, orario ${formatOwnerDateTime(appointment.startTime, ctx.business.timezone)}) cancellato su Calendar, ma il sistema di prenotazione lo mostra ancora attivo. Verificare a mano su Calendar.`
      );
    }

    // Lo slot e' realmente libero su Calendar a prescindere da "saved":
    // la scrittura vera (cancelAppointment) e' gia' andata a buon fine.
    await broadcastFreedSlot(ctx.business, {
      serviceName: appointment.serviceName,
      startTime: appointment.startTime,
    });
  }

  return {
    response: outcome,
    pendingProposal: null,
    forcedReply: outcome.success ? null : GENERIC_FAILURE_CUSTOMER_REPLY,
    bookingConfirmed: outcome.success
      ? {
          service: appointment.serviceName,
          dateTime: formatLocalDateTime(appointment.startTime, ctx.business.timezone),
          action: 'cancelled',
        }
      : null,
  };
}

export interface VisibleChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

// Cronologia visibile per un cliente che riapre la chat web (non l-array
// grezzo di Content che il modello usa: quello include anche le voci di
// solo functionCall/functionResponse, dettagli interni del motore mai
// mostrati al cliente). Riusa loadSessionState apposta, non una lettura
// diretta di Supabase: se la sessione e' stata azzerata dal meccanismo
// di reset esistente (bug di ancoraggio, inattivita' prolungata, tetto
// di entry), il recupero mostra la stessa cronologia vuota che il
// motore usera' davvero al turno successivo — mai una vecchia
// trascrizione che il motore ha gia' smesso di considerare.
export async function getVisibleHistory(phone: string): Promise<VisibleChatMessage[]> {
  const config = await loadBusinessConfig();
  if (!config) return [];

  const session = await loadSessionState(phone, config.business.timezone);

  const messages: VisibleChatMessage[] = [];
  for (const entry of session.history) {
    const text = (entry.parts ?? [])
      .map((part) => part.text)
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .join('');
    if (!text) continue;
    messages.push({ role: entry.role === 'model' ? 'assistant' : 'user', text });
  }
  return messages;
}

// Argine di sicurezza contro un modello che incatenasse strumenti senza mai
// arrivare a una risposta testuale: non dovrebbe succedere, ma qui parliamo
// di chiamate reali a Google Calendar, quindi un ciclo che non si ferma mai
// non e' un rischio accettabile.
const MAX_TOOL_CALLS_PER_TURN = 5;

// Logga l'inizio e la fine di ogni fase, non un riepilogo a fine turno:
// nato da un vero FUNCTION_INVOCATION_TIMEOUT in produzione (30s+) su
// richieste che completano un book_appointment reale — un riepilogo a
// fine turno non farebbe mai in tempo a stamparsi se il processo viene
// ucciso a meta'. Con un log per fase, le fasi gia' completate restano
// visibili anche se e' una fase successiva quella rimasta a meta': si
// individua la fase lenta per esclusione, senza dover ricostruire tutto
// a mano da un timeout gia' avvenuto.
async function timePhase<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const start = Date.now();
  console.log(`[timing] ${label} inizio`);
  try {
    return await fn();
  } finally {
    console.log(`[timing] ${label} fine (${Date.now() - start}ms)`);
  }
}

export async function askReceptionist({
  from,
  text,
}: {
  from: string;
  text: string;
}): Promise<AskReceptionistResult> {
  const turnStart = Date.now();
  const config = await timePhase(`${from} config`, () => loadBusinessConfig());
  if (!config) {
    // Principio 5: mai inventare. Senza una configurazione raggiungibile
    // non sappiamo ne' gli orari ne' i servizi veri: meglio dirlo che
    // rispondere con dati inventati o stantii.
    return {
      reply:
        'Mi dispiace, in questo momento non riesco a controllare la configurazione del salone. Ti faccio ricontattare appena possibile.',
      awaitingConfirmation: false,
      bookingConfirmed: null,
    };
  }
  const { business, services } = config;

  // Un solo client Google autenticato per l'intero turno, riusato per
  // tutte le chiamate calendario che seguono (non piu' uno per singola
  // chiamata): la causa concreta di piu' scambi OAuth nello stesso turno
  // quando il modello incatena strumenti diversi che toccano il
  // calendario. getAuthenticatedGoogleClient riusa il token in cache su
  // business (piggyback sulla stessa riga appena letta da
  // loadBusinessConfig) quando ancora valido, evitando il refresh anche
  // tra un turno e l'altro.
  const authResult = await timePhase(`${from} oauth`, () =>
    getAuthenticatedGoogleClient({
      accessToken: business.googleAccessToken,
      expiresAt: business.googleAccessTokenExpiresAt,
    })
  );
  const calendarClient = buildCalendarClient(authResult.client);

  if (authResult.refreshedToken) {
    const { error } = await supabase
      .from('businesses')
      .update({
        google_access_token: authResult.refreshedToken.accessToken,
        google_access_token_expires_at: authResult.refreshedToken.expiresAt,
      })
      .eq('id', business.id);
    if (error) {
      // Solo la cache non si aggiorna: il turno corrente ha comunque un
      // client valido in mano (authResult.client), nessun impatto sul
      // cliente. Il prossimo turno rifara' semplicemente un refresh.
      console.error('Errore nel salvare la cache del token OAuth Google su Supabase:', error);
    }
  }

  const session = await timePhase(`${from} session_load`, () =>
    loadSessionState(from, business.timezone)
  );
  let pendingProposal = session.pendingProposal;
  // Fonte di verita' per "il cliente e' nuovo": non un flag di sessione a
  // parte, ma la tabella clients stessa. null copre sia "nessuna riga" che
  // "riga senza nome" — per il cancello su book_appointment sono lo stesso
  // caso. Aggiornata sul posto quando provide_client_name viene chiamato,
  // cosi' un nome dato in un turno precedente (gia' persistito) o in
  // questo stesso turno vale allo stesso modo.
  let clientName = await timePhase(`${from} client_name`, () => getClientName(from));

  const chat = ai.chats.create({
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    config: {
      systemInstruction: buildSystemInstruction(business, services, clientName),
      tools: buildTools(services),
    },
    history: session.history,
  });

  let result = await timePhase(`${from} gemini_1`, () => chat.sendMessage({ message: text }));

  // Vero finche' non abbiamo ancora eseguito nessuno strumento in questo
  // turno: serve a riconoscere quando un'azione che scrive (book/reschedule/
  // cancel) arriva incatenata subito dopo un altro strumento nello stesso
  // messaggio del cliente, senza che sia mai arrivata una conferma
  // separata (principio 4 di CLAUDE.md). Resta vero per l'intero primo
  // giro (tutte le function call della stessa risposta di Gemini), non
  // solo per la prima chiamata di quel giro: si azzera una sola volta,
  // dopo aver rimandato le functionResponse dell'intero giro (vedi sotto).
  let isFirstToolCallThisTurn = true;

  // Bug reale corretto: Gemini puo' restituire piu' function call nella
  // stessa risposta (es. provide_client_name + check_availability
  // insieme, cosa che il modello fa spesso quando un cliente nuovo
  // fornisce il nome dopo aver chiesto un orario). Il ciclo processa ora
  // TUTTE le chiamate di ogni giro, in ordine, e rimanda tutte le loro
  // functionResponse insieme in un solo chat.sendMessage — non solo la
  // prima, che veniva eseguita mentre le altre erano scartate in
  // silenzio: il modello, credendone gia' eseguita anche la seconda, ne
  // inventava l'esito in prosa nel giro successivo invece di leggere un
  // risultato vero (violazione dei principi 4 e 5).
  let calls = result.functionCalls ?? [];
  let iterations = 0;

  // Se non null, sovrascrive il testo che il modello scriverebbe per
  // questo turno: si applica solo quando l'ULTIMO strumento gestito e'
  // stato uno dei tre che scrivono (book/reschedule/cancel) e il suo
  // esito non e' un successo pieno (decideForcedReply). Viene ricalcolato
  // a ogni giro: se dopo un esito non riuscito il modello continua
  // ragionevolmente (es. un nuovo check_availability per riproporre un
  // altro orario), quell'iterazione successiva lo azzera e si torna a
  // fidarsi del testo del modello.
  let forcedFinalReply: string | null = null;
  // Stessa disciplina di forcedFinalReply: azzerata ad ogni giro (vedi
  // sotto), valorizzata solo dai tre rami che scrivono davvero quando
  // l'esito e' un successo pieno — mai lasciata "in eredita'" da un giro
  // precedente se quello attuale esegue uno strumento diverso.
  let bookingConfirmed: BookingConfirmed | null = null;

  while (calls.length > 0 && iterations < MAX_TOOL_CALLS_PER_TURN) {
    // Tutte le functionResponse di QUESTO giro, nello stesso ordine delle
    // function call ricevute: rimandate insieme in un solo sendMessage
    // dopo il for, non una per una — Gemini si aspetta una risposta per
    // ciascuna delle chiamate che ha fatto nello stesso giro, non solo
    // per la prima.
    const functionResponseParts: { functionResponse: { name: string | undefined; response: Record<string, unknown> } }[] = [];

    for (const call of calls) {
    iterations += 1;
    bookingConfirmed = null;
    let response: Record<string, unknown>;
    // Catturato qui (non riletto da call.name dentro la closure di
    // timePhase piu' sotto): TypeScript perde il narrowing di "call" non
    // null attraverso il confine di una arrow function.
    const callName = call.name;
    const toolLabel = `${from} tool:${callName}#${iterations}`;
    const toolStart = Date.now();
    console.log(`[timing] ${toolLabel} inizio`);

    if (call.name === 'check_availability') {
      const { service: serviceName, start, appointment_ref: appointmentRef } = call.args as {
        service: string;
        start: string;
        appointment_ref?: string;
      };
      const service = services.find((s) => s.name === serviceName);

      if (!service) {
        response = { error: `Servizio "${serviceName}" non configurato.` };
      } else {
        const end = addMinutesIso(start, service.durationMinutes);
        const availability = await checkAvailability(calendarClient, start, end);
        // Il calendario Google non sa nulla degli orari del salone: un
        // risultato libero (per Google) va comunque forzato a occupato se
        // lo slot cade, anche solo in parte, fuori da una fascia aperta di
        // quel giorno — che copre sia una pausa pranzo sia un giorno intero
        // chiuso (weeklyHours[isoWeekday] vuoto = isWithinAnyWindow sempre
        // false, nessun controllo separato necessario). available e' quindi
        // calcolato qui, non copiato direttamente da availability.available.
        const dayKey = toDayKey(new Date(start), business.timezone);
        const windows = business.weeklyHours[getIsoWeekday(dayKey)] ?? [];
        const available =
          availability.available && isWithinAnyWindow(start, end, dayKey, windows, business.timezone);
        response = { ...availability, available };

        // La proposta in sospeso riflette sempre l'ultimo controllo reale
        // (calendario + pausa), non cio' che il modello dice al cliente:
        // se libero diventa la proposta attiva, se occupato la azzeriamo.
        // appointmentRef e' presente solo quando questo check fa parte di
        // uno spostamento e il cliente aveva piu' di un appuntamento da
        // disambiguare — va portato avanti fino alla conferma finale.
        pendingProposal = available
          ? {
              service: serviceName,
              start,
              proposedAt: new Date().toISOString(),
              ...(appointmentRef ? { appointmentRef } : {}),
            }
          : null;
      }
      // Non e' un tentativo di scrittura: il testo lo compone il modello.
      forcedFinalReply = null;
    } else if (call.name === 'check_day_availability') {
      const { service: serviceName, date } = call.args as { service: string; date: string };
      const service = services.find((s) => s.name === serviceName);

      if (!service) {
        response = { error: `Servizio "${serviceName}" non configurato.` };
      } else {
        response = await checkDayAvailability(calendarClient, date, service, business);
      }
      // Puramente informativo, non tocca pendingProposal: la proposta
      // resta legata solo a un controllo di check_availability su uno
      // slot preciso (vedi sopra), mai a questo scan dell'intera giornata.
      forcedFinalReply = null;
    } else if (call.name === 'provide_client_name') {
      const { name: providedName } = call.args as { name: string };
      const trimmedName = (providedName ?? '').trim();

      if (!trimmedName) {
        response = {
          success: false,
          reason: 'Nome vuoto: chiedi di nuovo al cliente come si chiama.',
        };
      } else {
        // Non serve una conferma esplicita del cliente (a differenza di
        // book/reschedule/cancel): il cliente sta letteralmente
        // comunicando il proprio nome in questo istante, non stiamo
        // modificando lo stato del calendario (principio 4).
        const saved = await upsertClientName(from, trimmedName);
        response = saved
          ? { success: true }
          : { success: false, reason: 'Errore tecnico nel salvare il nome, riprova.' };
        if (saved) {
          clientName = trimmedName;
        }
      }
      forcedFinalReply = null;
    } else if (call.name === 'book_appointment') {
      const { service: serviceName, start, summary } = call.args as {
        service: string;
        start: string;
        summary: string;
      };
      const service = services.find((s) => s.name === serviceName);

      if (!service) {
        response = { success: false, reason: `Servizio "${serviceName}" non configurato.` };
        // Nessuna proposta era in gioco: il modello puo' dire onestamente
        // che non offriamo il servizio richiesto, senza rischio di
        // sembrare una prenotazione mancata.
        forcedFinalReply = null;
      } else {
        // Non ci fidiamo del giudizio del modello su quando prenotare: la
        // scrittura reale parte solo se (a) non e' incatenata nello stesso
        // turno di un'altra chiamata, (b) esiste una proposta in sospeso
        // non scaduta che corrisponde a servizio+orario richiesti, e (c)
        // il messaggio del cliente e' riconoscibile come conferma
        // affermativa. Tutte e tre, non una a scelta del modello.
        const isMatchingProposal = isPendingProposalMatch(pendingProposal, serviceName, start);
        const isConfirmingNow =
          isFirstToolCallThisTurn && isMatchingProposal && isAffirmativeConfirmation(text);
        // Bug reale riprodotto: un cliente nuovo confermava genuinamente,
        // il cancello sul nome bloccava l'esecuzione, e quella conferma
        // andava persa — appena il nome arrivava (in un turno separato)
        // veniva richiesta una SECONDA conferma da capo. Ricordando qui che
        // la conferma e' gia' avvenuta, l'esecuzione puo' procedere appena
        // il nome e' disponibile, anche se il messaggio di questo turno
        // (es. solo il nome) non e' di per se' una conferma.
        const alreadyConfirmedAwaitingName =
          isMatchingProposal && pendingProposal?.confirmedAwaitingName === true;
        const hasGenuineConfirmation = isConfirmingNow || alreadyConfirmedAwaitingName;

        if (!clientName) {
          // Cancello deterministico: non ci fidiamo che il modello ricordi
          // di aver chiesto il nome prima di arrivare qui, anche se il
          // resto sembra una conferma valida.
          if (isConfirmingNow && pendingProposal) {
            pendingProposal = { ...pendingProposal, confirmedAwaitingName: true };
          }
          console.warn(
            `book_appointment rifiutata dal guardrail per ${from}: nome cliente non ancora fornito.`
          );
          response = {
            success: false,
            needsClientName: true,
            reason: 'Il cliente non ha ancora fornito nome e cognome.',
          };
          forcedFinalReply = NEEDS_CLIENT_NAME_CUSTOMER_REPLY;
        } else if (hasGenuineConfirmation) {
          const end = addMinutesIso(start, service.durationMinutes);
          const dayKey = toDayKey(new Date(start), business.timezone);

          // Regola del salone: un cliente non puo' avere piu' di un
          // appuntamento attivo lo stesso giorno. Controllo economico
          // (solo Supabase, nessuna chiamata a Calendar) fatto prima
          // della riverifica di disponibilita' qui sotto, cosi' non
          // spendiamo una chiamata Calendar per una prenotazione che va
          // comunque rifiutata.
          const alreadyBookedThatDay = await hasActiveAppointmentOnDay(
            from,
            dayKey,
            business.timezone
          );

          // pendingProposal puo' avere fino a PROPOSAL_TTL_MINUTES minuti:
          // in quella finestra qualcun altro (un altro cliente in chat, o
          // /account) potrebbe aver prenotato esattamente questo slot. Bug
          // reale riprodotto: due appuntamenti diversi salvati sullo stesso
          // orario dello stesso giorno, perche' qui si scriveva fidandosi
          // solo della proposta passata, senza la stessa riverifica
          // dell'agenda a bottoni (checkAvailability in
          // app/account/prenota/actions.ts) appena prima di scrivere.
          const { available } = alreadyBookedThatDay
            ? { available: false }
            : await checkAvailability(calendarClient, start, end);

          if (alreadyBookedThatDay) {
            response = {
              success: false,
              reason:
                'Questo cliente ha gia un appuntamento attivo in questo stesso giorno: non e possibile prenotarne un altro nello stesso giorno. Informa il cliente onestamente, senza proporre altri orari lo stesso giorno.',
            };
            pendingProposal = null;
            forcedFinalReply = null;
          } else if (!available) {
            response = {
              success: false,
              reason:
                'Questo orario e stato occupato nel frattempo da un altro appuntamento: controlla di nuovo la disponibilita (check_availability o check_day_availability) e proponi un nuovo orario al cliente.',
            };
            pendingProposal = null;
            forcedFinalReply = null;
          } else {
            // Il telefono va nella descrizione, non nel titolo (che resta
            // quello composto dal modello in summary): e' un dato
            // strutturato che abbiamo gia', non c'e' motivo di fidarsi del
            // modello per includerlo. from arriva da WhatsApp come sole
            // cifre (senza '+'), lo aggiungiamo qui per leggibilita' su
            // Calendar.
            const description = `Cliente: +${from} · Prenotato via WhatsApp`;
            const outcome = await bookAppointment(calendarClient, start, end, summary, description);

            if (outcome.success) {
              await logAppointmentEvent({
                businessId: business.id,
                eventType: 'created',
                actor: 'client_chat',
                phoneNumber: from,
                clientName,
                serviceName,
                startTime: start,
              });
              const saved = await insertAppointment({
                businessId: business.id,
                phoneNumber: from,
                serviceName,
                durationMinutes: service.durationMinutes,
                calendarEventId: outcome.eventId,
                startTime: start,
                endTime: end,
                clientName,
              });

              if (saved) {
                await notifyOwner(
                  business,
                  `Nuova prenotazione: ${serviceName}, cliente ${from}, orario ${formatOwnerDateTime(start, business.timezone)}.`
                );
                await notifyOwnerPush(business.id, {
                  title: 'Nuova prenotazione',
                  body: `${from} ha prenotato ${serviceName} per il ${formatOwnerDateTime(start, business.timezone)}.`,
                  url: '/',
                });
              } else {
                // L'appuntamento esiste per davvero su Calendar ma non nel
                // nostro sistema: un futuro reschedule/cancel del cliente
                // cercherebbe per numero di telefono in appointments e
                // direbbe onestamente "nessuna prenotazione trovata", pur
                // essendo falso. Solo il professionista puo' sistemarlo a
                // mano, quindi va avvisato subito e in modo distinto dal
                // normale avviso di successo.
                await notifyOwner(
                  business,
                  `ATTENZIONE: appuntamento creato su Calendar (${serviceName}, cliente ${from}, ${formatOwnerDateTime(start, business.timezone)}) ma NON salvato nel sistema di prenotazione. Un cliente che in futuro chiedesse di spostarlo o cancellarlo potrebbe risultare "nessuna prenotazione trovata" anche se l'appuntamento e' reale: verificare a mano su Calendar.`
                );
                await notifyOwnerPush(business.id, {
                  title: 'ATTENZIONE: verifica su Calendar',
                  body: `Appuntamento creato su Calendar (${serviceName}, cliente ${from}, ${formatOwnerDateTime(start, business.timezone)}) ma NON salvato nel sistema di prenotazione: verificare a mano.`,
                  url: '/',
                });
              }
            }

            response = outcome;
            // Consumata: che sia andata bene o male, serve una nuova
            // proposta per riprovare, non la stessa tenuta valida a
            // oltranza.
            pendingProposal = null;
            // Vero tentativo di scrittura dopo una conferma genuina: se e'
            // fallito, stesso rischio (e stessa disciplina) di
            // needsSeparateConfirmation.
            forcedFinalReply = outcome.success ? null : GENERIC_FAILURE_CUSTOMER_REPLY;
            bookingConfirmed = outcome.success
              ? { service: serviceName, dateTime: formatLocalDateTime(start, business.timezone), action: 'created' }
              : null;
          }
        } else {
          console.warn(
            `book_appointment rifiutata dal guardrail per ${from}: messaggio non riconosciuto come conferma affermativa di una proposta in sospeso corrispondente.`
          );
          response = NEEDS_SEPARATE_CONFIRMATION_RESPONSE;
          forcedFinalReply = NEEDS_CONFIRMATION_CUSTOMER_REPLY;
        }
      }
    } else if (call.name === 'reschedule_appointment') {
      const args = call.args as { new_start: string; appointment_ref?: string };
      const outcome = await handleRescheduleAppointment(args, {
        from,
        text,
        business,
        services,
        pendingProposal,
        isFirstToolCallThisTurn,
        calendar: calendarClient,
      });
      response = outcome.response;
      pendingProposal = outcome.pendingProposal;
      forcedFinalReply = outcome.forcedReply;
      bookingConfirmed = outcome.bookingConfirmed;
    } else if (call.name === 'cancel_appointment') {
      const args = (call.args ?? {}) as { appointment_ref?: string };
      const outcome = await handleCancelAppointment(args, {
        from,
        text,
        business,
        services,
        pendingProposal,
        isFirstToolCallThisTurn,
        calendar: calendarClient,
      });
      response = outcome.response;
      pendingProposal = outcome.pendingProposal;
      forcedFinalReply = outcome.forcedReply;
      bookingConfirmed = outcome.bookingConfirmed;
    } else {
      // Strumento sconosciuto (non dovrebbe succedere: Gemini e' vincolato
      // ai tool dichiarati in buildTools). Rispondiamo con un errore invece
      // di abbandonare il giro a meta': le altre chiamate di questo stesso
      // giro, gia' eseguite per davvero, devono comunque ricevere la loro
      // functionResponse — abbandonarle qui le lascerebbe eseguite ma mai
      // comunicate al modello, esattamente la classe di bug che questo
      // ciclo deve evitare.
      response = { error: `Strumento "${call.name}" non riconosciuto.` };
      forcedFinalReply = null;
    }

    console.log(`[timing] ${toolLabel} fine (${Date.now() - toolStart}ms)`);
    functionResponseParts.push({ functionResponse: { name: callName, response } });
    }

    result = await timePhase(`${from} gemini_${iterations + 1}`, () =>
      chat.sendMessage({ message: functionResponseParts })
    );
    // Si azzera una sola volta per giro (non per singola chiamata al suo
    // interno): tutte le chiamate del primo giro devono vedere lo stesso
    // valore, vedi il commento sopra la dichiarazione.
    isFirstToolCallThisTurn = false;
    calls = result.functionCalls ?? [];
  }

  await timePhase(`${from} session_save`, () =>
    saveSessionState(from, chat.getHistory(true), pendingProposal)
  );
  console.log(`[timing] ${from} totale (${Date.now() - turnStart}ms)`);

  // forcedFinalReply, quando presente, e' l'ultima parola: non lasciamo
  // che un testo del modello contraddica un rifiuto gia' deciso dal
  // codice (principio 4 di CLAUDE.md, applicato alla frase finale e non
  // solo all'esecuzione).
  return {
    reply: forcedFinalReply ?? result.text ?? '',
    // Stesso valore appena persistito qui sopra in saveSessionState, non
    // ricalcolato: sono letteralmente la stessa cosa.
    awaitingConfirmation: pendingProposal !== null,
    bookingConfirmed,
  };
}
