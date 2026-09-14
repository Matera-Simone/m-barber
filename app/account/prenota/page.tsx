import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AccountShell from '@/app/components/AccountShell';
import { getBusiness } from '@/lib/businesses';
import { CLIENT_SESSION_COOKIE, verifyClientSessionToken } from '@/lib/clientSession';
import { toDayKey } from '@/lib/dateFormat';
import { listServices } from '@/lib/services';
import { getClosedWeekdays } from '@/lib/weeklyHours';
import BookingFlow from './BookingFlow';

// Stessa riverifica di app/account/page.tsx: il middleware ha gia'
// bloccato le richieste senza sessione prima di arrivare qui, questa
// serve solo a leggere il numero dal token per caricare nome e servizi.
//
// searchParams.servizio (opzionale, da /account?"Prenota di nuovo"): id di
// un servizio da preselezionare, per saltare lo schermo di scelta quando
// il cliente arriva da una scorciatoia che lo conosce gia'. Nessuna nuova
// logica di prenotazione: e' lo stesso BookingFlow, solo con uno stato
// iniziale diverso — se l'id non corrisponde a nessun servizio reale (es.
// link vecchio dopo che il servizio e' stato rimosso), si ricade sul
// normale primo schermo di scelta, mai un flusso rotto.
//
// searchParams.giorno/orario (opzionali, dal link della notifica push
// "si e' liberato un posto" — vedi app/api/cron/waitlist-check): giorno e
// istante esatto dello slot per cui il cliente si era messo in coda,
// cosi' BookingFlow puo' aprirsi gia' su quel giorno e selezionare da solo
// lo slot se risulta ancora libero (vedi piu' sotto), invece di lasciare
// il cliente a ricostruirlo a mano mentre qualcun altro potrebbe
// prenotarlo per primo. Mai fidarsi ciecamente di un parametro esterno:
// validati entrambi (formato, coerenza reciproca nel fuso del salone, non
// nel passato) e ignorati del tutto se anche solo uno risulta sospetto —
// ricade sul comportamento normale (giorno = oggi), mai un flusso rotto.
export default async function PrenotaPage({
  searchParams,
}: {
  searchParams: { servizio?: string; giorno?: string; orario?: string };
}) {
  const token = cookies().get(CLIENT_SESSION_COOKIE)?.value;
  const session = token ? await verifyClientSessionToken(token) : null;

  if (!session) {
    redirect('/account/login');
  }

  const business = await getBusiness();
  if (!business) {
    // Principio 5: mai inventare. Senza il salone non sappiamo ne' i
    // servizi ne' gli orari: meglio dirlo che mostrare un flusso rotto.
    return (
      <AccountShell>
        <main className="mx-auto flex min-h-screen max-w-sm flex-col items-center justify-center p-6 text-center">
          <p className="text-sm text-ink/60">
            Non riesco a caricare la configurazione del salone in questo momento. Riprova tra poco.
          </p>
        </main>
      </AccountShell>
    );
  }

  const services = await listServices(business.id);

  const requestedServiceId = searchParams.servizio;
  const initialServiceId = services.some((s) => s.id === requestedServiceId)
    ? requestedServiceId!
    : null;

  const todayKey = toDayKey(new Date(), business.timezone);

  // Solo se il servizio si e' risolto davvero: un giorno/orario per un
  // servizio sconosciuto (link vecchio, servizio nel frattempo rimosso)
  // non avrebbe senso da preselezionare.
  let initialTargetDayKey: string | null = null;
  let initialTargetTime: string | null = null;
  if (initialServiceId && searchParams.giorno && searchParams.orario) {
    const candidateDayKey = searchParams.giorno;
    const candidateTime = searchParams.orario;
    const isValidDayFormat = /^\d{4}-\d{2}-\d{2}$/.test(candidateDayKey);
    const parsedTime = new Date(candidateTime);
    const isValidTime = !Number.isNaN(parsedTime.getTime());
    if (
      isValidDayFormat &&
      isValidTime &&
      candidateDayKey >= todayKey &&
      toDayKey(parsedTime, business.timezone) === candidateDayKey
    ) {
      initialTargetDayKey = candidateDayKey;
      initialTargetTime = candidateTime;
    }
  }

  return (
    <AccountShell>
      <BookingFlow
        services={services.map((s) => ({
          id: s.id,
          name: s.name,
          durationMinutes: s.durationMinutes,
          priceEuros: s.priceEuros,
        }))}
        timezone={business.timezone}
        closedWeekdays={getClosedWeekdays(business.weeklyHours)}
        // Calcolato qui (fuso del salone), non lasciato al client: il
        // dispositivo del cliente potrebbe trovarsi in un fuso diverso da
        // quello del salone, e "oggi" deve essere lo stesso concetto usato
        // dal resto del sistema (checkDayAvailability, hasEnoughNotice).
        initialDayKey={todayKey}
        initialServiceId={initialServiceId}
        initialTargetDayKey={initialTargetDayKey}
        initialTargetTime={initialTargetTime}
      />
    </AccountShell>
  );
}
