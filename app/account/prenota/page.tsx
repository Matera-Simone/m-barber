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
// searchParams.giorno (opzionale, dal link della notifica push "si e'
// liberato un posto" — vedi broadcastFreedSlot in lib/webPush.ts e
// app/api/cron/waitlist-check): il giorno in cui si e' liberato uno slot,
// cosi' BookingFlow puo' aprirsi gia' su quel giorno invece di "oggi".
// Solo il giorno, non un orario/servizio precisi: la notifica e' generica
// (chiunque abbia le notifiche attive la riceve, non solo chi lo stava
// aspettando), quindi non sappiamo quale servizio il cliente vuole ne' se
// lo slot esatto sia ancora libero — resta al cliente scegliere servizio
// e orario dalla vera disponibilita' di quel giorno. Mai fidarsi
// ciecamente di un parametro esterno: validato (formato, non nel passato)
// e ignorato del tutto se sospetto — ricade sul comportamento normale
// (giorno = oggi), mai un flusso rotto.
export default async function PrenotaPage({
  searchParams,
}: {
  searchParams: { servizio?: string; giorno?: string };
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

  const candidateDayKey = searchParams.giorno;
  const initialTargetDayKey =
    candidateDayKey && /^\d{4}-\d{2}-\d{2}$/.test(candidateDayKey) && candidateDayKey >= todayKey
      ? candidateDayKey
      : null;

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
        initialDayKey={toDayKey(new Date(), business.timezone)}
        initialServiceId={initialServiceId}
        initialTargetDayKey={initialTargetDayKey}
      />
    </AccountShell>
  );
}
