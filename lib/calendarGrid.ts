// Logica pura (nessuna chiamata a Supabase/Google qui) per costruire la
// griglia di un calendario mensile: usata dal calendario visuale della
// selezione data nel flusso di prenotazione (BookingFlow.tsx). Separata da
// lib/calendar.ts (che e' invece l'integrazione vera con Google Calendar)
// per non confondere i due domini.

// Stessa tecnica di isoWeekdayOf gia' usata altrove nel progetto (1=lunedi'
// ... 7=domenica, non lo 0=domenica di getUTCDay): serve qui per allineare
// il primo giorno del mese alla colonna giusta della griglia LUN..DOM.
export function isoWeekdayOf(dayKey: string): number {
  const [year, month, day] = dayKey.split('-').map(Number);
  const jsWeekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return jsWeekday === 0 ? 7 : jsWeekday;
}

// "YYYY-MM" dalla chiave di un giorno: sottostringa diretta, nessun
// calcolo — dayKey e' sempre "YYYY-MM-DD" per costruzione.
export function monthKeyOf(dayKey: string): string {
  return dayKey.slice(0, 7);
}

// Sposta una chiave mese di `delta` mesi (positivo o negativo), gestendo
// da solo il cambio di anno: Date.UTC normalizza un mese fuori range
// (es. mese 13 diventa gennaio dell'anno dopo), non serve calcolarlo a mano.
export function addMonths(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Giorno 0 del mese successivo = ultimo giorno del mese richiesto: Date.UTC
// gestisce da solo mesi da 28/29/30/31 giorni e gli anni bisestili, nessuna
// tabella di lunghezze mesi da mantenere a mano.
function daysInMonth(monthKey: string): number {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Righe da 7 celle (LUN..DOM) per il mese richiesto: null per le celle di
// riempimento prima del giorno 1 o dopo l'ultimo giorno del mese (i giorni
// del mese adiacente non vengono mostrati, per scelta di design — vedi
// BookingFlow.tsx). Solo le righe davvero necessarie: mai una riga finale
// tutta vuota.
export function buildMonthGrid(monthKey: string): (string | null)[][] {
  const total = daysInMonth(monthKey);
  const leadingBlanks = isoWeekdayOf(`${monthKey}-01`) - 1;

  const cells: (string | null)[] = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...Array.from({ length: total }, (_, i) => `${monthKey}-${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7));
  }
  return rows;
}
