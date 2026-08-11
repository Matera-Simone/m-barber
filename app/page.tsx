import {
  RECENT_APPOINTMENTS_LIMIT,
  groupUpcomingAppointmentsByDay,
  listConfirmedAppointments,
  listRecentAppointments,
} from '@/lib/appointments';
import { getBusiness, updateGoogleTokenCache } from '@/lib/businesses';
import { buildCalendarClient, getGoogleCalendarUrl } from '@/lib/calendar';
import { getAuthenticatedGoogleClient } from '@/lib/googleAuth';
import { getSystemStatus } from '@/lib/systemStatus';
import AdminReportChat from './components/AdminReportChat';
import AdminShell from './components/AdminShell';
import BusinessLoadError from './components/BusinessLoadError';
import DuplicateWarning from './components/DuplicateWarning';
import PushNotificationToggle from './components/PushNotificationToggle';
import RecentAppointments from './components/RecentAppointments';
import StatusBanner from './components/StatusBanner';

// I dati cambiano anche da fuori questa pagina (prenotazioni create via
// WhatsApp): una versione statica generata in build mostrerebbe uno
// snapshot vecchio. Sempre dinamica, dati sempre freschi.
export const dynamic = 'force-dynamic';

const SECTION_CLASSNAME =
  'rounded-2xl border border-hairline bg-surface p-6 shadow-[0_1px_2px_rgba(0,0,0,0.3),0_10px_28px_-8px_rgba(0,0,0,0.45)] sm:p-8';

export default async function Home() {
  const business = await getBusiness();

  if (!business) {
    return <BusinessLoadError />;
  }

  // Stessa cache del token OAuth di askReceptionist (lib/ai.ts): senza
  // questa, il controllo "Google Calendar collegato" di getSystemStatus
  // rifarebbe per intero lo scambio OAuth ad ogni caricamento di Home
  // (~250-500ms misurati), causa concreta del ritardo notato navigando
  // avanti e indietro tra Home e Impostazioni.
  const authResult = await getAuthenticatedGoogleClient({
    accessToken: business.googleAccessToken,
    expiresAt: business.googleAccessTokenExpiresAt,
  });
  const calendarClient = buildCalendarClient(authResult.client);
  if (authResult.refreshedToken) {
    await updateGoogleTokenCache(
      business.id,
      authResult.refreshedToken.accessToken,
      authResult.refreshedToken.expiresAt
    );
  }

  const [appointments, recentAppointments, status] = await Promise.all([
    listConfirmedAppointments(business.id),
    listRecentAppointments(business.id, RECENT_APPOINTMENTS_LIMIT),
    getSystemStatus(calendarClient),
  ]);

  // La dashboard non deve duplicare l'agenda che Google Calendar mostra
  // gia': qui non c'e' piu' la tabella completa, solo un link per andarci
  // e un avviso quando c'e' un'anomalia che Calendar da solo non
  // segnalerebbe (righe identiche per telefono+servizio+orario). Riusa la
  // stessa logica di rilevamento gia' scritta per l'ex tabella.
  const dayGroups = groupUpcomingAppointmentsByDay(appointments, business.timezone);
  const duplicateDayKeys = dayGroups.flatMap((group) =>
    group.appointments.filter((a) => a.isDuplicate).map(() => group.dayKey)
  );
  const calendarUrl = getGoogleCalendarUrl();

  return (
    <AdminShell>
      <main className="mx-auto max-w-3xl space-y-8 p-6 sm:p-10">
        <header>
          <h1 className="font-heading text-2xl text-ink">Configurazione del salone</h1>
          <p className="mt-1 text-sm text-ink/60">
            Queste impostazioni guidano l&apos;assistente virtuale su WhatsApp. Il calendario
            resta quello di Google Calendar: qui non si prenota, si configura.
          </p>
        </header>

        <section aria-labelledby="status-heading" className={SECTION_CLASSNAME}>
          <p className="text-xs font-semibold uppercase tracking-widest text-ink/50">Stato</p>
          <h2 id="status-heading" className="mt-1 font-heading text-xl text-ink">
            Sta funzionando?
          </h2>
          <div className="mt-6">
            <StatusBanner status={status} timezone={business.timezone} />
          </div>
        </section>

        <section aria-labelledby="agenda-heading" className={SECTION_CLASSNAME}>
          <p className="text-xs font-semibold uppercase tracking-widest text-ink/50">Agenda</p>
          <div className="mt-1">
            <RecentAppointments
              initialItems={recentAppointments}
              timezone={business.timezone}
              businessId={business.id}
            />
          </div>
          <div className="mt-6 space-y-4">
            <a
              href={calendarUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-rust hover:text-rust-hover"
            >
              Apri Google Calendar →
            </a>
            <PushNotificationToggle />
            <DuplicateWarning
              count={duplicateDayKeys.length}
              dayKeys={duplicateDayKeys}
              timezone={business.timezone}
              calendarUrl={calendarUrl}
            />
          </div>
        </section>

        <section aria-labelledby="report-heading" className={SECTION_CLASSNAME}>
          <p className="text-xs font-semibold uppercase tracking-widest text-ink/50">Resoconto</p>
          <h2 id="report-heading" className="mt-1 font-heading text-xl text-ink">
            Chi ha prenotato, spostato o cancellato
          </h2>
          <div className="mt-6">
            <AdminReportChat />
          </div>
        </section>
      </main>
    </AdminShell>
  );
}
