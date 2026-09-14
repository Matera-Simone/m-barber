import { NextRequest, NextResponse } from 'next/server';
import { cancelAppointmentRecord, listConfirmedAppointments } from '@/lib/appointments';
import { logAppointmentEvent } from '@/lib/appointmentEvents';
import { getAuthenticatedCalendarForBusiness, getBusiness } from '@/lib/businesses';
import { checkAvailability } from '@/lib/calendar';
import { broadcastFreedSlot } from '@/lib/webPush';

// Stesso motivo di maxDuration sugli altri cron: il ciclo fa una vera
// chiamata Calendar + un eventuale invio push broadcast + un update
// Supabase per ogni appuntamento confermato, in sequenza.
export const maxDuration = 30;

// Nome della route rimasto "waitlist-check" (non piu' accurato: qui non
// c'e' piu' nessuna lista d'attesa, vedi CLAUDE.md) per non dover
// rifare l'aggiornamento manuale del job pg_cron su Supabase una terza
// volta — l'indirizzo conta, non il nome della cartella.
//
// Su richiesta esplicita del professionista: la notifica "si e' liberato
// un posto" deve arrivare a TUTTI i clienti con le notifiche attive,
// qualunque sia il flusso che ha liberato lo slot — cancellazione o
// spostamento fatto dal cliente (via app o via chat AI), o dal
// professionista direttamente su Google Calendar (il punto cieco gia'
// documentato in CLAUDE.md) — non solo una richiesta scelta dal singolo
// cliente. Le cancellazioni/gli spostamenti fatti dentro l'app avvisano
// gia' subito (broadcastFreedSlot chiamata direttamente nei rispettivi
// punti: app/account/actions.ts, lib/ai.ts); questo cron e' l'unico modo
// di scoprire quelli fatti direttamente su Calendar, che non passano da
// nessun nostro codice — gira ogni ~10 minuti tramite pg_cron + pg_net di
// Supabase (il piano Hobby di Vercel non permette crons piu' frequenti
// di uno al giorno).
//
// Confronta ogni appuntamento che risulta ancora "confermato" da noi con
// la verita' di Calendar: se lo slot e' libero, l'evento e' stato
// cancellato (o spostato altrove) direttamente su Calendar senza mai
// passare da qui — allineiamo il nostro stato alla realta' (segnandolo
// cancellato, cosi' un futuro reschedule/cancel di quel cliente non lo
// troverebbe piu' "attivo" per errore) e mandiamo l'avviso broadcast.
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Non autorizzato.' }, { status: 401 });
  }

  const business = await getBusiness();
  if (!business) {
    console.error('Cron slot liberati: nessun salone configurato su Supabase.');
    return NextResponse.json({ error: 'Salone non configurato.' }, { status: 500 });
  }

  const nowIso = new Date().toISOString();
  const confirmed = (await listConfirmedAppointments(business.id)).filter(
    (appointment) => appointment.startTime > nowIso
  );
  if (confirmed.length === 0) {
    return NextResponse.json({ total: 0, freed: 0, failed: 0 });
  }

  const calendar = await getAuthenticatedCalendarForBusiness(business);

  let freed = 0;
  let failed = 0;

  for (const appointment of confirmed) {
    try {
      const { available } = await checkAvailability(calendar, appointment.startTime, appointment.endTime);
      if (!available) continue;

      await cancelAppointmentRecord(appointment.id);
      await logAppointmentEvent({
        businessId: business.id,
        eventType: 'cancelled',
        actor: 'admin',
        phoneNumber: appointment.phoneNumber,
        clientName: appointment.clientName,
        serviceName: appointment.serviceName,
        startTime: appointment.startTime,
      });
      await broadcastFreedSlot(business, {
        serviceName: appointment.serviceName,
        startTime: appointment.startTime,
      });
      freed += 1;
    } catch (err) {
      // Stesso principio degli altri cron: un fallimento su un singolo
      // appuntamento non deve impedire il controllo degli altri.
      console.error(`Cron slot liberati: errore per l'appuntamento ${appointment.id}:`, err);
      failed += 1;
    }
  }

  return NextResponse.json({ total: confirmed.length, freed, failed });
}
