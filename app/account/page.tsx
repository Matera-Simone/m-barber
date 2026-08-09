import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import AccountShell from '@/app/components/AccountShell';
import AppointmentCancelButton from '@/app/components/AppointmentCancelButton';
import { findActiveAppointments } from '@/lib/appointments';
import { getBusiness } from '@/lib/businesses';
import { getClientName } from '@/lib/clients';
import { CLIENT_SESSION_COOKIE, verifyClientSessionToken } from '@/lib/clientSession';
import { formatDayHeader, formatLocalDateTime, formatTimeOnly, toDayKey } from '@/lib/dateFormat';

// Aritmetica pura sulla chiave del giorno (YYYY-MM-DD), non su un
// timestamp +24h: un giorno di calendario dopo "oggi" nel fuso del
// salone, corretto anche a cavallo dell'ora legale/solare — stessa
// tecnica di nextOpenDayKey in BookingFlow.tsx.
function addDaysToDayKey(dayKey: string, delta: number): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

function relativeDayBadge(startIso: string, timezone: string): string | null {
  const dayKey = toDayKey(new Date(startIso), timezone);
  const todayKey = toDayKey(new Date(), timezone);
  if (dayKey === todayKey) return 'Oggi';
  if (dayKey === addDaysToDayKey(todayKey, 1)) return 'Domani';
  return null;
}

// Il middleware ha gia' verificato la sessione prima di far arrivare la
// richiesta qui: questa riverifica serve solo a leggere il numero dal
// token (il middleware non lo passa avanti), non e' un secondo cancello
// di sicurezza — se per qualunque motivo il token risultasse comunque
// invalido qui, il redirect e' la stessa difesa in profondita' che il
// middleware applicherebbe.
export default async function AccountPage() {
  const token = cookies().get(CLIENT_SESSION_COOKIE)?.value;
  const session = token ? await verifyClientSessionToken(token) : null;

  if (!session) {
    redirect('/account/login');
  }

  const [name, business, appointments] = await Promise.all([
    getClientName(session.phone),
    getBusiness(),
    findActiveAppointments(session.phone),
  ]);

  // Solo un default di formattazione se il salone non e' raggiungibile in
  // questo momento (non un dato di business inventato, principio 5): le
  // prenotazioni mostrate sono comunque quelle reali, cambia solo il fuso
  // usato per visualizzarle.
  const timezone = business?.timezone ?? 'Europe/Rome';
  // findActiveAppointments ordina gia' per start_time crescente: il primo
  // e' sempre il prossimo appuntamento in ordine cronologico, non l'ultimo
  // creato — una nuova prenotazione compare al suo posto nella lista, non
  // in testa.
  const [next, ...others] = appointments;
  const badge = next ? relativeDayBadge(next.startTime, timezone) : null;

  return (
    <AccountShell>
      <main className="mx-auto max-w-sm p-6">
        <header>
          <h1 className="font-heading text-2xl text-ink">
            {name ? `Ciao, ${name}` : 'Bentornato'}
          </h1>
          <p className="mt-1 text-sm text-ink/60">Sei connesso come {session.phone}.</p>
        </header>

        {!next ? (
          <div className="mt-8 rounded-2xl border-2 border-dashed border-hairline p-8 text-center">
            <p className="text-sm text-ink/60">Non hai ancora nessuna prenotazione.</p>
            <Link
              href="/account/prenota"
              className="mt-4 inline-block rounded-lg bg-rust px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-rust-hover"
            >
              Prenota
            </Link>
          </div>
        ) : (
          <>
            <section className="mt-8">
              <p className="text-xs font-medium uppercase tracking-wide text-ink/50">
                Prossimo appuntamento
              </p>
              <div className="mt-2 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-rust/30 bg-gradient-to-br from-rust/20 via-rust/10 to-transparent p-5">
                <div className="min-w-0">
                  {badge && (
                    <span className="inline-block rounded-full bg-rust px-2.5 py-0.5 text-xs font-medium text-white">
                      {badge}
                    </span>
                  )}
                  <p className="mt-2 font-heading text-xl text-ink">{next.serviceName}</p>
                  <p className="mt-1 text-sm text-ink/70">
                    {formatDayHeader(toDayKey(new Date(next.startTime), timezone), timezone)}
                  </p>
                  <p className="mt-1 font-mono text-lg text-ink">
                    {formatTimeOnly(next.startTime, timezone)}
                  </p>
                </div>
                <AppointmentCancelButton appointmentId={next.id} />
              </div>
            </section>

            {others.length > 0 && (
              <section className="mt-8">
                <p className="text-xs font-medium uppercase tracking-wide text-ink/50">
                  Prenotazioni
                </p>
                <div className="mt-2 space-y-2">
                  {others.map((appointment) => (
                    <div
                      key={appointment.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-surface px-4 py-3"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2 w-2 flex-shrink-0 rounded-full bg-moss"
                          aria-hidden="true"
                        />
                        <span>
                          <p className="text-sm font-medium text-ink">{appointment.serviceName}</p>
                          <p className="font-mono text-xs text-ink/60">
                            {formatLocalDateTime(appointment.startTime, timezone)}
                          </p>
                        </span>
                      </span>
                      <AppointmentCancelButton appointmentId={appointment.id} />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </AccountShell>
  );
}
