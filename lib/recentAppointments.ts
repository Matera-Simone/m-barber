// Nessuna dipendenza da lib/supabase.ts (service role key) qui: questo
// modulo e' importato sia dal server (lib/appointments.ts) sia dal
// componente client RecentAppointments — se importasse il client service
// role, webpack lo porterebbe nel bundle del browser, dove quella
// variabile d'ambiente non esiste (solo le NEXT_PUBLIC_* arrivano al
// client). Bug reale riprodotto: "Error: supabaseKey is required" in
// browser, prima di questa separazione.

import { toDayKey, zonedTimeToUtcMillis } from './dateFormat';

export interface RecentAppointmentItem {
  id: string;
  serviceName: string;
  phoneNumber: string;
  clientName: string | null;
  startTime: string;
  endTime: string;
  createdAt: string;
  updatedAt: string;
  status: 'confirmed' | 'cancelled';
}

// Confine [inizio, fine) del giorno "oggi" nel fuso del salone, in UTC:
// bug reale segnalato dal vivo, il riquadro "vivo" della dashboard
// mostrava le ultime N righe toccate a prescindere dalla data (poteva
// restare visibile per giorni una cancellazione vecchia). Condiviso tra
// il fetch server-side (lib/appointments.ts, service role) e il refetch
// lato client dopo un evento Realtime (RecentAppointments, anon key +
// RLS): la stessa identica definizione di "oggi" in entrambi i posti,
// mai due calcoli che potrebbero divergere. toDayKey formatta l'istante
// "adesso + 24h reali" nel fuso del salone per ottenere la data di
// domani: funziona anche a cavallo dell'ora legale, perche' e' solo una
// formattazione di calendario (mai ambigua), non un'aritmetica su un
// orario di parete.
export function todayRangeIso(timezone: string): { startIso: string; endIso: string } {
  const now = new Date();
  const todayKey = toDayKey(now, timezone);
  const tomorrowKey = toDayKey(new Date(now.getTime() + 24 * 60 * 60 * 1000), timezone);
  return {
    startIso: new Date(zonedTimeToUtcMillis(todayKey, '00:00', timezone)).toISOString(),
    endIso: new Date(zonedTimeToUtcMillis(tomorrowKey, '00:00', timezone)).toISOString(),
  };
}

// Stesse colonne per il render server-side (lib/appointments.ts, service
// role) e per il refetch lato client dopo un evento Realtime
// (RecentAppointments, anon key + RLS): un solo posto dove aggiungere una
// colonna in futuro.
export const RECENT_APPOINTMENTS_COLUMNS =
  'id, service_name, phone_number, client_name, start_time, end_time, created_at, updated_at, status';

// Stesso motivo: la forma della riga Supabase -> RecentAppointmentItem non
// deve divergere tra le due chiamate.
export function mapRecentAppointmentRow(row: {
  id: string;
  service_name: string;
  phone_number: string;
  client_name: string | null;
  start_time: string;
  end_time: string;
  created_at: string;
  updated_at: string;
  status: string;
}): RecentAppointmentItem {
  return {
    id: row.id,
    serviceName: row.service_name,
    phoneNumber: row.phone_number,
    clientName: row.client_name ?? null,
    startTime: row.start_time,
    endTime: row.end_time,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    // 'confirmed' e 'cancelled' sono gli unici due status che questo
    // riquadro mostra (vedi il filtro rimosso in listTodayAppointments):
    // qualunque altro valore ricadrebbe qui su 'cancelled', ma non
    // dovrebbe mai accadere nella pratica.
    status: row.status === 'confirmed' ? 'confirmed' : 'cancelled',
  };
}
