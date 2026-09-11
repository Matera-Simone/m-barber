import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import AccountShell from '@/app/components/AccountShell';
import AppointmentCancelButton from '@/app/components/AppointmentCancelButton';
import ServiceIllustration from '@/app/components/ServiceIllustration';
import WaitlistCancelButton from '@/app/components/WaitlistCancelButton';
import { findActiveAppointments, findPastAppointments } from '@/lib/appointments';
import { getBusiness } from '@/lib/businesses';
import { getClientName } from '@/lib/clients';
import { CLIENT_SESSION_COOKIE, verifyClientSessionToken } from '@/lib/clientSession';
import {
  formatDayHeader,
  formatLocalDateTime,
  formatRelativeDayLabel,
  formatTimeOnly,
  toDayKey,
} from '@/lib/dateFormat';
import { findServiceByName, pickRecentServices } from '@/lib/recentServices';
import { listServices } from '@/lib/services';
import { findVisibleWaitlistEntries } from '@/lib/waitlist';

// Quanti appuntamenti passati leggere per dedurre i servizi piu' usati di
// recente: non serve tutto lo storico, solo gli ultimi.
const PAST_APPOINTMENTS_LOOKBACK = 5;

const sectionLabelClassName = 'text-xs font-medium uppercase tracking-wide text-ink/50';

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

  const business = await getBusiness();
  // Solo un default di formattazione se il salone non e' raggiungibile in
  // questo momento (non un dato di business inventato, principio 5): le
  // prenotazioni mostrate sono comunque quelle reali, cambia solo il fuso
  // usato per visualizzarle.
  const timezone = business?.timezone ?? 'Europe/Rome';

  const [name, appointments, pastAppointments, services, waitlistEntries] = await Promise.all([
    getClientName(session.phone),
    findActiveAppointments(session.phone),
    findPastAppointments(session.phone, PAST_APPOINTMENTS_LOOKBACK),
    business ? listServices(business.id) : Promise.resolve([]),
    findVisibleWaitlistEntries(session.phone),
  ]);

  // findActiveAppointments ordina gia' per start_time crescente: il primo
  // e' sempre il prossimo appuntamento in ordine cronologico, non l'ultimo
  // creato — una nuova prenotazione compare al suo posto nella lista, non
  // in testa.
  const [next, ...others] = appointments;
  const relativeLabel = next
    ? formatRelativeDayLabel(toDayKey(new Date(next.startTime), timezone), timezone)
    : null;

  // Solo il primo nome nel saluto (brief: "semplice e leggibile") — mai
  // inventato, resta null se il nome non e' ancora noto (vedi sopra).
  const firstName = name ? name.split(' ')[0] : null;

  const lastAppointment = pastAppointments[0] ?? null;
  const lastAppointmentService = lastAppointment
    ? findServiceByName(services, lastAppointment.serviceName)
    : null;
  // Nessun tetto artificiale: un cliente si e' lamentato che un servizio
  // del catalogo (bug reale, non teorico) restava fuori solo perche' il
  // riempimento dal catalogo si fermava al secondo posto in ordine
  // alfabetico — "Prenota di nuovo" propone sempre l'intero catalogo,
  // con i servizi usati di recente in testa.
  const recentServices = pickRecentServices(
    pastAppointments.map((a) => a.serviceName),
    services,
    services.length
  );

  return (
    <AccountShell>
      <main className="mx-auto max-w-sm px-5 pb-10 pt-6 sm:max-w-md">
        <header className="animate-fade-slide-in">
          <h1 className="font-heading text-2xl text-ink">
            {firstName ? `Ciao ${firstName} \u{1F44B}` : 'Ciao \u{1F44B}'}
          </h1>
          <p className="mt-1 text-sm text-ink/60">
            {business ? `Bentornato da ${business.name}` : 'Bentornato'}
          </p>
        </header>

        <section className="mt-6 animate-fade-slide-in [animation-delay:60ms]">
          <p className={sectionLabelClassName}>Prossimo appuntamento</p>

          {!next ? (
            <div className="mt-2 rounded-2xl border-2 border-dashed border-hairline p-8 text-center">
              <p className="text-sm text-ink/60">Non hai ancora appuntamenti.</p>
              <Link
                href="/account/prenota"
                className="mt-4 inline-block text-sm font-medium text-acid transition-transform active:scale-95 hover:text-acid-hover"
              >
                Prenota il tuo prossimo taglio →
              </Link>
            </div>
          ) : (
            <div className="mt-2 rounded-2xl border border-acid/30 bg-surface p-5 shadow-lg shadow-black/20">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="relative h-16 w-16 flex-shrink-0 overflow-hidden rounded-xl">
                    <ServiceIllustration name={next.serviceName} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-heading text-xl leading-tight text-ink">{next.serviceName}</p>
                    <p className="mt-1 text-sm uppercase tracking-wide text-ink/70">
                      {formatDayHeader(toDayKey(new Date(next.startTime), timezone), timezone)}
                    </p>
                    <p className="mt-1 font-mono text-3xl text-ink">
                      {formatTimeOnly(next.startTime, timezone)}
                    </p>
                  </div>
                </div>
                <AppointmentCancelButton appointmentId={next.id} />
              </div>

              {relativeLabel && (
                <span className="mt-4 inline-block rounded-full bg-acid px-2.5 py-0.5 text-xs font-medium text-black">
                  {relativeLabel}
                </span>
              )}
            </div>
          )}
        </section>

        {others.length > 0 && (
          <section className="mt-8 animate-fade-slide-in [animation-delay:100ms]">
            <p className={sectionLabelClassName}>Altri appuntamenti</p>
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

        {waitlistEntries.length > 0 && (
          <section className="mt-8 animate-fade-slide-in [animation-delay:120ms]">
            <p className={sectionLabelClassName}>Lista d&apos;attesa</p>
            <div className="mt-2 space-y-2">
              {waitlistEntries.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ${
                    entry.status === 'notified' ? 'border-acid/40 bg-acid/10' : 'border-hairline bg-surface'
                  }`}
                >
                  <span className="min-w-0">
                    <p className="text-sm font-medium text-ink">{entry.serviceName}</p>
                    <p className="font-mono text-xs text-ink/60">
                      {formatLocalDateTime(entry.startTime, timezone)}
                    </p>
                    <p
                      className={`mt-0.5 text-xs font-medium ${
                        entry.status === 'notified' ? 'text-acid' : 'text-ink/50'
                      }`}
                    >
                      {entry.status === 'notified' ? 'Si è liberato!' : 'In attesa che si liberi'}
                    </p>
                  </span>
                  {entry.status === 'notified' ? (
                    <Link
                      href={`/account/prenota?servizio=${entry.serviceId}`}
                      className="flex-shrink-0 rounded-full bg-acid px-3 py-2 text-xs font-semibold text-black transition-colors hover:bg-acid-hover"
                    >
                      Prenota ora
                    </Link>
                  ) : (
                    <WaitlistCancelButton entryId={entry.id} />
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="mt-8 animate-fade-slide-in [animation-delay:140ms]">
          <p className={sectionLabelClassName}>Prenota di nuovo</p>
          {services.length > 0 ? (
            <div className="mt-2 grid grid-cols-2 gap-3">
              {recentServices.map((service) => (
                <Link
                  key={service.id}
                  href={`/account/prenota?servizio=${service.id}`}
                  className="flex flex-col overflow-hidden rounded-2xl border border-hairline bg-surface text-left text-ink transition-all active:scale-[0.98] hover:border-acid/40"
                >
                  {/* Stesso pattern (aspect-square + sizes="400px") gia'
                      usato per le card servizio piu' grandi dell'app, in
                      BookingFlow.tsx: mai un secondo stile per la stessa
                      cosa. */}
                  <div className="relative aspect-square w-full overflow-hidden bg-paper">
                    <ServiceIllustration name={service.name} sizes="400px" />
                  </div>
                  <div className="p-3">
                    <span className="block truncate font-medium leading-snug">{service.name}</span>
                    <span className="mt-0.5 block text-sm text-ink/60">
                      {service.durationMinutes} min
                      {service.priceEuros !== null ? ` · ${service.priceEuros} €` : ''}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-ink/50">Nessun servizio disponibile al momento.</p>
          )}
        </section>

        {lastAppointment && (
          <section className="mt-8 animate-fade-slide-in [animation-delay:180ms]">
            <p className={sectionLabelClassName}>Ultimo appuntamento</p>
            <div className="mt-2 flex items-center justify-between gap-3 border-t border-hairline pt-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{lastAppointment.serviceName}</p>
                <p className="font-mono text-xs text-ink/60">
                  {formatLocalDateTime(lastAppointment.startTime, timezone)}
                </p>
              </div>
              <Link
                href={
                  lastAppointmentService
                    ? `/account/prenota?servizio=${lastAppointmentService.id}`
                    : '/account/prenota'
                }
                className="flex-shrink-0 text-sm font-medium text-acid transition-transform active:scale-95 hover:text-acid-hover"
              >
                Prenota di nuovo →
              </Link>
            </div>
          </section>
        )}
      </main>
    </AccountShell>
  );
}
