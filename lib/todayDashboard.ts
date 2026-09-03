import type { RecentAppointmentItem } from './recentAppointments';
import { findServiceByName } from './recentServices';
import type { ServiceRecord } from './services';

// Logica pura (nessuna chiamata a Supabase qui), condivisa tra il render
// server-side di Home (app/page.tsx) e l'aggiornamento client-side dentro
// RecentAppointments — un solo posto dove vive il calcolo di KPI/prossimo
// appuntamento, mai due formule che potrebbero divergere.

export interface TodayKpis {
  appointmentsCount: number;
  revenueEuros: number;
  workMinutes: number;
}

function isConfirmed(item: RecentAppointmentItem): boolean {
  return item.status === 'confirmed';
}

export function appointmentDurationMinutes(item: RecentAppointmentItem): number {
  return Math.round((new Date(item.endTime).getTime() - new Date(item.startTime).getTime()) / 60_000);
}

// L'incasso previsto conta solo i servizi ancora presenti nel catalogo con
// un prezzo configurato (principio 5, CLAUDE.md: mai inventare un prezzo).
// Un servizio rinominato/rimosso dal catalogo dopo la prenotazione, o senza
// prezzo impostato, contribuisce 0 alla somma — non blocca il calcolo degli
// altri appuntamenti.
export function computeTodayKpis(items: RecentAppointmentItem[], catalog: ServiceRecord[]): TodayKpis {
  const confirmed = items.filter(isConfirmed);

  const revenueEuros = confirmed.reduce((sum, item) => {
    const service = findServiceByName(catalog, item.serviceName);
    return sum + (service?.priceEuros ?? 0);
  }, 0);
  const workMinutes = confirmed.reduce((sum, item) => sum + appointmentDurationMinutes(item), 0);

  return { appointmentsCount: confirmed.length, revenueEuros, workMinutes };
}

// Il primo appuntamento confermato di oggi ancora nel futuro rispetto a
// `nowMs` — items arriva gia' ordinato per start_time crescente (stessa
// query di listTodayAppointments/RECENT_APPOINTMENTS_COLUMNS), ma qui non
// ci si affida a quell'ordine: un evento Realtime potrebbe consegnare le
// righe in un ordine diverso.
export function findNextAppointment(
  items: RecentAppointmentItem[],
  nowMs: number
): RecentAppointmentItem | null {
  const upcoming = items
    .filter(isConfirmed)
    .filter((item) => new Date(item.startTime).getTime() > nowMs)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  return upcoming[0] ?? null;
}

// "3h 30m" per il KPI "Tempo di lavoro", riusata anche dal countdown sopra
// l'ora (formatMinutesUntil) per restare nello stesso stile invece di due
// formati diversi per la stessa unita' di misura.
export function formatWorkDuration(totalMinutes: number): string {
  if (totalMinutes <= 0) return '0 min';

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

// "Tra 23 minuti" per la card "Prossimo appuntamento". nowMs viene sempre
// passato dal chiamante (mai new Date() qui dentro): il server lo calcola
// una volta al momento della request, il client lo ricalcola dal proprio
// orologio dopo il mount — questa funzione resta pura e testabile in
// entrambi i casi.
export function formatMinutesUntil(startIso: string, nowMs: number): string {
  const diffMinutes = Math.round((new Date(startIso).getTime() - nowMs) / 60_000);

  if (diffMinutes <= 0) return 'Adesso';
  if (diffMinutes < 60) return `Tra ${diffMinutes} minut${diffMinutes === 1 ? 'o' : 'i'}`;
  return `Tra ${formatWorkDuration(diffMinutes)}`;
}

// Dove inserire la riga "ADESSO" nella timeline: appena prima del primo
// appuntamento ancora nel futuro (items arriva gia' ordinato per
// start_time crescente). Se `now` e' dopo tutti gli appuntamenti di oggi,
// la riga va in fondo; se e' prima del primo, va in cima — in entrambi i
// casi l'indice restituito e' valido per un array.splice/insert.
export function nowLineIndex(items: RecentAppointmentItem[], nowMs: number): number {
  const idx = items.findIndex((item) => new Date(item.startTime).getTime() > nowMs);
  return idx === -1 ? items.length : idx;
}
