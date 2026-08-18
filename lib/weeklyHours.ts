import { zonedTimeToUtcMillis } from './dateFormat';

// ISO 1=lunedi..7=domenica, la stessa convenzione gia' in uso per
// closed_weekdays prima di questo modulo — nessun cambiamento concettuale
// per chi legge/modifica la riga a mano su Supabase.
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const ALL_WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

// Esportata: e' la stessa lista usata sia dal form impostazioni
// (AvailabilityForm) sia da formatWeeklyHoursForPrompt sotto — un solo
// posto dove vivono le etichette brevi dei giorni, non due copie
// indipendenti che potrebbero disallinearsi.
export const WEEKDAY_ABBR_IT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const WEEKDAY_NAMES_IT = ['lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato', 'domenica'];

export const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface TimeWindow {
  start: string; // "HH:MM"
  end: string; // "HH:MM", sempre > start
}

// [] = giorno chiuso. Nessun flag "closed" separato: con due campi che
// possono dire cose diverse (closed:true ma windows non vuoto, o
// viceversa), una modifica a mano sbagliata su Supabase potrebbe lasciare
// i due valori in contraddizione senza una fonte di verita' ovvia. Con un
// solo campo, "chiuso" ha un solo modo di essere rappresentato.
export type WeeklyHours = Record<Weekday, TimeWindow[]>;

function isValidWindowEntry(value: unknown): value is [string, string] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'string' &&
    typeof value[1] === 'string' &&
    TIME_REGEX.test(value[0]) &&
    TIME_REGEX.test(value[1]) &&
    value[0] < value[1]
  );
}

// Lettura difensiva della colonna weekly_hours: una chiave mancante o un
// valore malformato (es. una modifica a mano sbagliata) degrada quel
// giorno a chiuso, mai ad aperto tutto il giorno — la sola direzione
// sicura per un sistema che prende prenotazioni sul serio. Ogni
// degradazione viene segnalata con un console.warn, mai lasciata
// silenziosa (stesso principio di roundDurationToGranularity in lib/ai.ts).
export function parseWeeklyHours(raw: unknown): WeeklyHours {
  const result = {} as WeeklyHours;
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};

  for (const day of ALL_WEEKDAYS) {
    const value = source[String(day)];
    if (value === undefined) {
      console.warn(`weekly_hours: giorno ${day} assente, trattato come chiuso.`);
      result[day] = [];
      continue;
    }
    if (!Array.isArray(value)) {
      console.warn(`weekly_hours: giorno ${day} non e' un elenco di fasce, trattato come chiuso.`);
      result[day] = [];
      continue;
    }

    const windows: TimeWindow[] = [];
    for (const entry of value) {
      if (!isValidWindowEntry(entry)) {
        console.warn(`weekly_hours: fascia non valida per il giorno ${day}, scartata.`);
        continue;
      }
      windows.push({ start: entry[0], end: entry[1] });
    }
    result[day] = windows;
  }

  return result;
}

// Per chi ha bisogno solo dell'elenco dei giorni chiusi (es. la
// navigazione a freccia dell'agenda in /account/prenota, che deve saltare
// i giorni di chiusura fissa senza conoscere gli orari veri e propri).
export function getClosedWeekdays(hours: WeeklyHours): Weekday[] {
  return ALL_WEEKDAYS.filter((day) => (hours[day] ?? []).length === 0);
}

export function serializeWeeklyHours(hours: WeeklyHours): Record<string, [string, string][]> {
  const result: Record<string, [string, string][]> = {};
  for (const day of ALL_WEEKDAYS) {
    result[String(day)] = (hours[day] ?? []).map((w) => [w.start, w.end]);
  }
  return result;
}

export function getIsoWeekday(dayKey: string): Weekday {
  const [year, month, day] = dayKey.split('-').map(Number);
  const jsWeekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (jsWeekday === 0 ? 7 : jsWeekday) as Weekday;
}

export interface WindowMillis {
  start: number;
  end: number;
}

// breakStart/breakEnd erano orari di parete ancorati al giorno richiesto
// prima di poter essere confrontati con start/end (istanti assoluti) —
// stesso principio, ora per ciascuna fascia invece che per un'unica pausa.
export function windowBoundsMillis(dayKey: string, windows: TimeWindow[], timezone: string): WindowMillis[] {
  return windows.map((w) => ({
    start: zonedTimeToUtcMillis(dayKey, w.start, timezone),
    end: zonedTimeToUtcMillis(dayKey, w.end, timezone),
  }));
}

export function isWithinAnyWindowMillis(
  startMillis: number,
  endMillis: number,
  windowsMillis: WindowMillis[]
): boolean {
  return windowsMillis.some((w) => startMillis >= w.start && endMillis <= w.end);
}

// Sostituisce overlapsBreak: controllo positivo ("e' dentro una fascia
// aperta") invece che negativo ("si sovrappone alla pausa esclusa") — un
// giorno chiuso (windows = []) risulta gia' correttamente sempre false,
// senza bisogno di un controllo separato sui giorni di chiusura.
export function isWithinAnyWindow(
  startIso: string,
  endIso: string,
  dayKey: string,
  windows: TimeWindow[],
  timezone: string
): boolean {
  const windowsMillis = windowBoundsMillis(dayKey, windows, timezone);
  return isWithinAnyWindowMillis(new Date(startIso).getTime(), new Date(endIso).getTime(), windowsMillis);
}

function windowsEqual(a: TimeWindow[], b: TimeWindow[]): boolean {
  return a.length === b.length && a.every((w, i) => w.start === b[i].start && w.end === b[i].end);
}

function formatClosedWeekdaysList(days: Weekday[]): string {
  const names = days.map((d) => WEEKDAY_NAMES_IT[d - 1]);
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

// Descrizione compatta per il prompt dell'assistente: raggruppa i giorni
// aperti consecutivi con lo stesso identico orario (es. "Mar-Ven: 09:00-13:00
// e 15:00-20:00"), poi elenca i giorni chiusi tutti insieme alla fine (es.
// "chiuso lunedi e domenica") — mai una frase per singolo giorno, che
// sprecherebbe token senza aggiungere informazione quando piu' giorni
// condividono lo stesso orario.
export function formatWeeklyHoursForPrompt(weeklyHours: WeeklyHours): string {
  const closedDays: Weekday[] = [];
  const openGroups: { days: Weekday[]; windows: TimeWindow[] }[] = [];

  for (const day of ALL_WEEKDAYS) {
    const windows = weeklyHours[day] ?? [];
    if (windows.length === 0) {
      closedDays.push(day);
      continue;
    }

    const last = openGroups[openGroups.length - 1];
    const extendsRun = !!last && last.days[last.days.length - 1] === day - 1 && windowsEqual(last.windows, windows);
    if (extendsRun) {
      last.days.push(day);
    } else {
      openGroups.push({ days: [day], windows });
    }
  }

  const openSentences = openGroups.map(({ days, windows }) => {
    const label =
      days.length === 1
        ? WEEKDAY_ABBR_IT[days[0] - 1]
        : `${WEEKDAY_ABBR_IT[days[0] - 1]}-${WEEKDAY_ABBR_IT[days[days.length - 1] - 1]}`;
    const windowsText = windows.map((w) => `${w.start}-${w.end}`).join(' e ');
    return `${label}: ${windowsText}`;
  });

  const closedText = closedDays.length ? `chiuso ${formatClosedWeekdaysList(closedDays)}` : null;
  const sentences = [...openSentences, closedText].filter((s): s is string => Boolean(s));

  return sentences.length ? sentences.join('; ') : 'nessun orario configurato';
}

// true se almeno un giorno ha piu' di una fascia (es. una pausa pranzo):
// l'istruzione al modello su "l'intervallo tra le fasce e' chiuso" ha
// senso solo in quel caso, esattamente come prima appariva solo quando
// breakStart/breakEnd erano configurati.
export function hasAnyDayWithMultipleWindows(weeklyHours: WeeklyHours): boolean {
  return ALL_WEEKDAYS.some((day) => (weeklyHours[day] ?? []).length > 1);
}

// Forma usata dal form di React Hook Form: al massimo due fasce per
// giorno (il caso reale non ne ha mai bisogno di piu'), stringa vuota per
// "non impostato" — stesso convenzione gia' in uso per breakStart/breakEnd
// prima di questo modulo, perche' un <input type="time"> nativo manda
// sempre una stringa, mai undefined.
export interface DayFormValues {
  closed: boolean;
  window1Start: string;
  window1End: string;
  window2Start: string;
  window2End: string;
}

export function weeklyHoursToFormValues(hours: WeeklyHours): DayFormValues[] {
  return ALL_WEEKDAYS.map((day) => {
    const windows = hours[day] ?? [];
    if (windows.length === 0) {
      return { closed: true, window1Start: '', window1End: '', window2Start: '', window2End: '' };
    }
    return {
      closed: false,
      window1Start: windows[0].start,
      window1End: windows[0].end,
      window2Start: windows[1]?.start ?? '',
      window2End: windows[1]?.end ?? '',
    };
  });
}

// Ignora deliberatamente il testo residuo negli input orario quando
// closed e' true: un <input> disabilitato non svuota da solo il suo
// valore, quindi non possiamo fidarci che sia vuoto solo perche' il
// giorno e' segnato come chiuso.
export function formValuesToWeeklyHours(days: DayFormValues[]): WeeklyHours {
  const result = {} as WeeklyHours;

  ALL_WEEKDAYS.forEach((weekday, index) => {
    const day = days[index];
    if (!day || day.closed) {
      result[weekday] = [];
      return;
    }

    const windows: TimeWindow[] = [{ start: day.window1Start, end: day.window1End }];
    if (day.window2Start && day.window2End) {
      windows.push({ start: day.window2Start, end: day.window2End });
    }
    result[weekday] = windows;
  });

  return result;
}
