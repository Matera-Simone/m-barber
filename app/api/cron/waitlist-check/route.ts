import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedCalendarForBusiness, getBusiness } from '@/lib/businesses';
import { addMinutesIso, checkAvailability } from '@/lib/calendar';
import { formatOwnerDateTime, toDayKey } from '@/lib/dateFormat';
import { findActiveWaitlistEntriesForBusiness, markWaitlistEntryNotified } from '@/lib/waitlist';
import { notifyClientPush } from '@/lib/webPush';

// Stesso motivo di maxDuration sugli altri cron: il ciclo fa una vera
// chiamata Calendar + un eventuale invio push + un update Supabase per
// ogni richiesta attiva, in sequenza.
export const maxDuration = 30;

// Stesso meccanismo di /api/cron/appointment-hour-reminder (vedi il
// commento li'): il piano Hobby di Vercel non permette crons piu'
// frequenti di uno al giorno, quindi questo gira ogni ~10 minuti tramite
// pg_cron + pg_net di Supabase, non tramite Vercel Cron. Un posto puo'
// liberarsi in due modi — una cancellazione fatta dentro l'app, oppure il
// professionista che cancella direttamente su Google Calendar (il punto
// cieco gia' documentato in CLAUDE.md) — quindi l'unico modo affidabile di
// scoprirlo e' un controllo periodico reale contro Calendar, non un evento
// agganciato alle sole cancellazioni interne.
//
// Un controllo Calendar per singola richiesta, non raggruppato per giorno
// (a differenza di getDaySchedule): con i volumi di un salone il numero di
// richieste attive contemporaneamente e' trascurabile, non vale la pena
// ottimizzare in anticipo qualcosa che potrebbe non servire mai.
//
// Avviso una tantum: appena una richiesta risulta libera, il cliente viene
// notificato e la richiesta passa a "notified" — non resta sotto controllo
// per sempre. Se qualcun altro la riprende prima che il cliente confermi,
// lo scopre provando a prenotare (stessa rete di sicurezza gia' presente
// in confirmBookingAction, che riverifica lo slot appena prima di
// scrivere).
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Non autorizzato.' }, { status: 401 });
  }

  const business = await getBusiness();
  if (!business) {
    console.error('Cron lista d-attesa: nessun salone configurato su Supabase.');
    return NextResponse.json({ error: 'Salone non configurato.' }, { status: 500 });
  }

  const entries = await findActiveWaitlistEntriesForBusiness(business.id);
  if (entries.length === 0) {
    return NextResponse.json({ total: 0, notified: 0, failed: 0 });
  }

  const calendar = await getAuthenticatedCalendarForBusiness(business);

  let notified = 0;
  let failed = 0;

  for (const entry of entries) {
    try {
      const end = addMinutesIso(entry.startTime, entry.durationMinutes);
      const { available } = await checkAvailability(calendar, entry.startTime, end);
      if (!available) continue;

      // Giorno/orario nel link: BookingFlow (app/account/prenota) apre
      // gia' su questo giorno preciso e seleziona da solo lo slot se
      // risulta ancora libero al tocco — un tap in meno proprio nel
      // momento in cui contano di piu' i secondi (vedi il "prenota subito"
      // nel testo).
      const dayKey = toDayKey(new Date(entry.startTime), business.timezone);
      const url = `/account/prenota?servizio=${encodeURIComponent(entry.serviceId)}&giorno=${dayKey}&orario=${encodeURIComponent(entry.startTime)}`;

      await notifyClientPush(entry.phoneNumber, {
        title: 'Si è liberato un posto!',
        body: `${entry.serviceName} alle ${formatOwnerDateTime(entry.startTime, business.timezone)}: prenota subito prima che se lo prenda qualcun altro.`,
        url,
      });
      await markWaitlistEntryNotified(entry.id);
      notified += 1;
    } catch (err) {
      // Stesso principio degli altri cron: un fallimento su una singola
      // richiesta non deve impedire il controllo delle altre.
      console.error(`Cron lista d-attesa: errore per la richiesta ${entry.id}:`, err);
      failed += 1;
    }
  }

  return NextResponse.json({ total: entries.length, notified, failed });
}
