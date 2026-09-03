import {
  groupUpcomingAppointmentsByDay,
  listConfirmedAppointments,
  listTodayAppointments,
} from '@/lib/appointments';
import { getBusiness, updateGoogleTokenCache } from '@/lib/businesses';
import { buildCalendarClient, getGoogleCalendarUrl } from '@/lib/calendar';
import { formatDayLabel, formatGreeting, toDayKey } from '@/lib/dateFormat';
import { getAuthenticatedGoogleClient } from '@/lib/googleAuth';
import { listServices } from '@/lib/services';
import { getSystemStatus } from '@/lib/systemStatus';
import { subscribeToPushAction, unsubscribeFromPushAction } from './actions';
import AdminShell from './components/AdminShell';
import BusinessLoadError from './components/BusinessLoadError';
import DuplicateWarning from './components/DuplicateWarning';
import PushNotificationToggle from './components/PushNotificationToggle';
import RecentAppointments from './components/RecentAppointments';

// I dati cambiano anche da fuori questa pagina (prenotazioni create via
// WhatsApp): una versione statica generata in build mostrerebbe uno
// snapshot vecchio. Sempre dinamica, dati sempre freschi — anche perche'
// il saluto e "adesso" sotto devono riflettere il momento reale della
// request, mai uno snapshot congelato in build.
export const dynamic = 'force-dynamic';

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

  const [appointments, recentAppointments, services, status] = await Promise.all([
    listConfirmedAppointments(business.id),
    listTodayAppointments(business.id, business.timezone),
    listServices(business.id),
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

  // Momento reale della request (pagina force-dynamic, mai congelato in
  // build): usato sia per il saluto/la data in intestazione sia come seme
  // per l'orologio di RecentAppointments (countdown, riga "adesso") — cosi'
  // il primo render server e il primo render client mostrano esattamente
  // lo stesso istante, zero rischio di hydration mismatch.
  const now = new Date();
  const todayKey = toDayKey(now, business.timezone);
  const dayLabel = formatDayLabel(todayKey, business.timezone);
  const capitalizedDayLabel = dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1);

  return (
    <AdminShell>
      <main className="mx-auto max-w-[1100px] space-y-8 px-4 py-6 sm:space-y-10 sm:px-10 sm:py-12">
        {/*
          Mobile e' il target vero (il barbiere apre questo tra un cliente
          e l'altro, da telefono): flex-col di default lascia il pulsante
          "+ Nuovo appuntamento" a piena larghezza (align-items: stretch,
          il default di un flex-col) — grande, comodo col pollice, nessuna
          icona illeggibile. Da sm: in su torna accanto al saluto, come su
          desktop.
        */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-heading text-2xl text-ink sm:text-3xl">
              {formatGreeting(now.toISOString(), business.timezone)}, {business.name} 👋
            </h1>
            <p className="mt-1 text-sm text-ink/50">{capitalizedDayLabel}</p>
          </div>
          <a
            href={calendarUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center rounded-lg bg-rust px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-rust-hover active:bg-rust-hover sm:flex-shrink-0"
          >
            + Nuovo appuntamento
          </a>
        </header>

        {!status.calendarConnected && (
          <p className="rounded-lg border border-brick/30 bg-brick/5 px-4 py-3 text-sm font-medium text-brick">
            ⚠ Google Calendar non è sincronizzato — gli appuntamenti mostrati qui potrebbero non
            essere aggiornati.
          </p>
        )}

        <RecentAppointments
          initialItems={recentAppointments}
          timezone={business.timezone}
          businessId={business.id}
          services={services}
          calendarUrl={calendarUrl}
          initialNowMs={now.getTime()}
        />

        <footer className="space-y-3 border-t border-hairline pt-6 text-sm">
          {status.calendarConnected && (
            <span className="flex items-center gap-2 text-ink/50">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-moss" />
              Sincronizzato
            </span>
          )}
          <PushNotificationToggle
            subscribeAction={subscribeToPushAction}
            unsubscribeAction={unsubscribeFromPushAction}
          />
          <DuplicateWarning
            count={duplicateDayKeys.length}
            dayKeys={duplicateDayKeys}
            timezone={business.timezone}
            calendarUrl={calendarUrl}
          />
        </footer>
      </main>
    </AdminShell>
  );
}
