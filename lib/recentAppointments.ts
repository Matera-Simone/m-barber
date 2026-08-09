// Nessuna dipendenza da lib/supabase.ts (service role key) qui: questo
// modulo e' importato sia dal server (lib/appointments.ts) sia dal
// componente client RecentAppointments — se importasse il client service
// role, webpack lo porterebbe nel bundle del browser, dove quella
// variabile d'ambiente non esiste (solo le NEXT_PUBLIC_* arrivano al
// client). Bug reale riprodotto: "Error: supabaseKey is required" in
// browser, prima di questa separazione.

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

// Numero di righe mostrate dal riquadro "vivo" della dashboard: condiviso
// tra il render iniziale server-side e il refetch lato client dopo un
// evento Realtime, cosi' le due chiamate restano sempre coerenti tra loro.
export const RECENT_APPOINTMENTS_LIMIT = 5;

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
    // riquadro mostra (vedi il filtro rimosso in listRecentAppointments):
    // qualunque altro valore ricadrebbe qui su 'cancelled', ma non
    // dovrebbe mai accadere nella pratica.
    status: row.status === 'confirmed' ? 'confirmed' : 'cancelled',
  };
}
