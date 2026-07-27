import { formatDayHeader, toDayKey } from '@/lib/dateFormat';
import { groupUpcomingAppointmentsByDay } from '@/lib/appointments';
import type { AppointmentListItem } from '@/lib/appointments';

export default function AppointmentsTable({
  appointments,
  timezone,
}: {
  appointments: AppointmentListItem[];
  timezone: string;
}) {
  const dayGroups = groupUpcomingAppointmentsByDay(appointments, timezone);
  const todayKey = toDayKey(new Date(), timezone);

  return (
    <div className="space-y-6">
      <p className="text-xs font-medium text-ink/50">
        Sola lettura — le modifiche si fanno solo su WhatsApp.
      </p>

      {dayGroups.length === 0 && (
        <p className="text-sm text-ink/60">Nessun appuntamento in programma.</p>
      )}

      {dayGroups.map((group) => {
        const isToday = group.dayKey === todayKey;
        const count = group.appointments.length;

        return (
          <div
            key={group.dayKey}
            className={`overflow-x-auto rounded-xl border ${
              isToday ? 'border-moss' : 'border-hairline'
            }`}
          >
            <p
              className={`px-4 py-3 text-sm font-semibold ${
                isToday ? 'bg-moss/10 text-moss' : 'bg-paper text-ink'
              }`}
            >
              {formatDayHeader(group.dayKey, timezone)} · {count} appuntament{count === 1 ? 'o' : 'i'}
            </p>
            <table className="min-w-full divide-y divide-hairline text-sm">
              <thead className="bg-paper">
                <tr>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink/50"
                  >
                    Nome e cognome
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink/50"
                  >
                    Telefono
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink/50"
                  >
                    Orario
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {group.appointments.map((appointment) => (
                  <tr key={appointment.id} className={appointment.isDuplicate ? 'bg-brick/5' : undefined}>
                    <td className="px-4 py-3 text-ink">
                      {appointment.clientName ?? appointment.phoneNumber}
                      {appointment.isDuplicate && (
                        <span className="ml-2 rounded-full bg-brick/10 px-2 py-0.5 text-xs font-medium text-brick">
                          Possibile duplicato
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">{appointment.phoneNumber}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-ink">
                      {formatLocalTime(appointment.startTime, timezone)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

// Solo l'orario, non anche la data: la data e' gia' nell'intestazione del
// gruppo, ripeterla per ogni riga sarebbe ridondante.
function formatLocalTime(iso: string, timezone: string): string {
  return new Date(iso).toLocaleTimeString('it-IT', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
  });
}
