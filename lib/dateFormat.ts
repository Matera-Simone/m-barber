// Orario formattato nel fuso orario locale del salone, per la
// visualizzazione (al modello o alla dashboard) — mai per essere
// re-interpretato o ricalcolato. Intl.DateTimeFormat applica da solo
// l'ora legale/solare corretta per la data specifica, senza calcolo
// manuale di offset.
export function formatLocalDateTime(iso: string, timezone: string): string {
  return new Date(iso).toLocaleString('it-IT', {
    timeZone: timezone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Chiave "YYYY-MM-DD" per confrontare due istanti per giorno nel fuso del
// salone senza calcolare un istante di mezzanotte a mano (che richiederebbe
// conoscere l'offset esatto, variabile con l'ora legale): il confronto
// avviene per stringa, non per timestamp.
export function toDayKey(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

// Sposta una chiave giorno di `delta` giorni di calendario (positivo o
// negativo). Aritmetica su un giorno "ingenuo" ancorato a mezzogiorno UTC
// (mai mezzanotte, per restare lontani da un cambio di data per un pelo):
// nessun fuso orario qui, dayKey e' gia' una data di calendario pura, non
// un istante — sommare giorni non richiede sapere in che fuso verra' poi
// interpretata.
export function addDaysToDayKey(dayKey: string, delta: number): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

// "venerdi 25 luglio", minuscolo (come lo restituisce Intl in italiano):
// nucleo di formattazione condiviso tra formatDayHeader (che aggiunge
// "Oggi," e la maiuscola per un'intestazione autonoma) e formatDateList
// (usato inline in una frase, dove la minuscola e' quella corretta).
// L'ancora a mezzogiorno UTC evita che formattare quella data in un altro
// fuso orario la faccia scivolare sul giorno precedente o successivo.
export function formatDayLabel(dayKey: string, timezone: string): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  const anchor = new Date(Date.UTC(year, month - 1, day, 12));

  return anchor.toLocaleDateString('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: timezone,
  });
}

// Intestazione leggibile per un gruppo di prenotazioni dello stesso giorno,
// es. "Oggi, venerdi 25 luglio" oppure "Venerdi 25 luglio".
export function formatDayHeader(dayKey: string, timezone: string): string {
  const formatted = formatDayLabel(dayKey, timezone);
  const capitalized = formatted.charAt(0).toUpperCase() + formatted.slice(1);

  const todayKey = toDayKey(new Date(), timezone);
  return dayKey === todayKey ? `Oggi, ${formatted}` : capitalized;
}

// "Settembre 2026" per l'intestazione del calendario mensile della
// selezione data: mese e anno generati dinamicamente da una chiave
// "YYYY-MM", mai un mese fisso. timeZone: 'UTC' apposta — a differenza
// del resto di questo file, qui non c'e' un istante reale da convertire
// nel fuso del salone, solo una struttura di calendario pura (mese/anno),
// la stessa in qualunque fuso.
export function formatMonthYearLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  const anchor = new Date(Date.UTC(year, month - 1, 1, 12));
  const label = anchor.toLocaleDateString('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Vero se l'orario (nel fuso del salone) cade prima delle 14:00 — soglia
// fissa mattina/pomeriggio per raggruppare gli slot dell'agenda di
// prenotazione. Nessun calcolo sui minuti: agli scopi di questo
// raggruppamento basta l'ora, "14:00" e "14:30" cadono entrambi nello
// stesso gruppo (pomeriggio).
export function isMorningSlot(iso: string, timezone: string): boolean {
  const hour = Number(
    new Intl.DateTimeFormat('it-IT', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(
      new Date(iso)
    )
  );
  return hour < 14;
}

// "Buongiorno"/"Buonasera" per l'intestazione della dashboard admin, nel
// fuso del salone (mai quello del server) — soglia fissa alle 18:00,
// stessa tecnica di isMorningSlot sopra.
export function formatGreeting(iso: string, timezone: string): string {
  const hour = Number(
    new Intl.DateTimeFormat('it-IT', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(
      new Date(iso)
    )
  );
  return hour < 18 ? 'Buongiorno' : 'Buonasera';
}

// Elenco di date per una frase inline (es. l'avviso duplicati sulla
// dashboard: "Rilevati 2 possibili doppioni (venerdi 25 luglio, sabato 26
// luglio)"), non un'intestazione autonoma: niente maiuscola, niente
// prefisso "Oggi,". dayKeys viene deduplicato e ordinato prima di formattare.
export function formatDateList(dayKeys: string[], timezone: string): string {
  const unique = Array.from(new Set(dayKeys)).sort();
  return unique.map((key) => formatDayLabel(key, timezone)).join(', ');
}

// Converte un orario "locale" (dayKey + time, nel fuso del salone) nel
// corrispondente istante UTC in millisecondi — serve per confrontare la
// pausa pranzo del salone (configurata come orario di parete, es. "13:00")
// con un intervallo richiesto (in UTC/ISO) sulla stessa base numerica.
// Tecnica: costruiamo un istante "ingenuo" come se dayKey+time fossero
// gia' UTC, poi misuriamo di quanto quell'istante appare spostato se
// interpretato nel fuso del salone — la differenza e' l'offset da
// applicare. Intl calcola da solo l'offset corretto per quella data
// specifica (inclusa l'ora legale): nessun calcolo manuale di un offset
// fisso, che sarebbe sbagliato meta' dell'anno.
export function zonedTimeToUtcMillis(dayKey: string, time: string, timezone: string): number {
  const naive = new Date(`${dayKey}T${time}Z`);
  const inZone = new Date(naive.toLocaleString('en-US', { timeZone: timezone }));
  const inUtc = new Date(naive.toLocaleString('en-US', { timeZone: 'UTC' }));
  return naive.getTime() + (inUtc.getTime() - inZone.getTime());
}

// Orario per i messaggi fissi al professionista (notifyOwner): "12:00 del
// 29-07-2026", non l'ISO grezzo che finiva interpolato direttamente nei
// template di testo. hourCycle: 'h23' esplicito (non hour12: false) evita
// una nota stranezza di Intl in alcuni motori, dove la mezzanotte verrebbe
// formattata come "24" invece di "00". formatToParts invece di comporre le
// stringhe a mano: stesso principio di formatLocalDateTime/formatDayHeader,
// Intl decide l'ora legale/solare corretta per la data specifica, non un
// calcolo manuale di offset.
export function formatOwnerDateTime(iso: string, timezone: string): string {
  const parts = new Intl.DateTimeFormat('it-IT', {
    timeZone: timezone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';

  return `${get('hour')}:${get('minute')} del ${get('day')}-${get('month')}-${get('year')}`;
}

// Solo l'orario ("11:00"), senza data: per le card degli slot/appuntamenti
// dove la data e' gia' mostrata separatamente (agenda di prenotazione,
// dashboard cliente) — estratta qui perche' entrambe ne avevano bisogno,
// non duplicata in ciascun componente.
export function formatTimeOnly(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

// Differenza in giorni di calendario tra due chiavi "YYYY-MM-DD",
// nel fuso in cui sono gia' state calcolate (nessun fuso qui: l'aritmetica
// e' su un giorno "ingenuo" ancorato a mezzanotte UTC, la stessa tecnica di
// addDaysToDayKey nella dashboard cliente).
function daysBetweenDayKeys(fromKey: string, toKey: string): number {
  const toUtcMillis = (key: string) => {
    const [year, month, day] = key.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((toUtcMillis(toKey) - toUtcMillis(fromKey)) / DAY_MS);
}

// Etichetta relativa per un giorno FUTURO nel fuso del salone ("Oggi",
// "Domani", "Tra 5 giorni"): per la card "Prossimo appuntamento" della
// dashboard cliente. null per una chiave nel passato — non dovrebbe
// succedere per un appuntamento attivo, ma non e' compito di questa
// funzione decidere cosa mostrare in quel caso.
export function formatRelativeDayLabel(dayKey: string, timezone: string): string | null {
  const todayKey = toDayKey(new Date(), timezone);
  const diff = daysBetweenDayKeys(todayKey, dayKey);

  if (diff < 0) return null;
  if (diff === 0) return 'Oggi';
  if (diff === 1) return 'Domani';
  return `Tra ${diff} giorni`;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

// Tempo relativo in italiano per il pannello di stato ("2 ore fa"): solo
// per un istante passato recente, non per date arbitrarie — oltre la
// settimana torna alla data assoluta, dove "relativo" smetterebbe di
// essere piu' leggibile di una data vera. null (mai successo) diventa
// "mai", non un errore.
export function formatRelativeTime(iso: string | null, timezone: string): string {
  if (!iso) return 'mai';

  const diffMs = Date.now() - new Date(iso).getTime();
  if (diffMs < MINUTE_MS) return 'adesso';
  if (diffMs < HOUR_MS) {
    const minutes = Math.floor(diffMs / MINUTE_MS);
    return `${minutes} minut${minutes === 1 ? 'o' : 'i'} fa`;
  }
  if (diffMs < DAY_MS) {
    const hours = Math.floor(diffMs / HOUR_MS);
    return `${hours} or${hours === 1 ? 'a' : 'e'} fa`;
  }
  if (diffMs < 7 * DAY_MS) {
    const days = Math.floor(diffMs / DAY_MS);
    return `${days} giorn${days === 1 ? 'o' : 'i'} fa`;
  }
  return formatLocalDateTime(iso, timezone);
}
