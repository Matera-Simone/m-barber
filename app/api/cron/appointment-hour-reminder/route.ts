import { NextRequest, NextResponse } from 'next/server';
import { findAppointmentsNeedingHourReminder, markHourReminderSent } from '@/lib/appointments';
import { getBusiness } from '@/lib/businesses';
import { formatTimeOnly } from '@/lib/dateFormat';
import { notifyClientPush } from '@/lib/webPush';

// Stesso motivo di maxDuration sugli altri cron: il ciclo manda un invio push
// + un update Supabase per ogni appuntamento nella finestra, in sequenza.
export const maxDuration = 30;

// A differenza di /api/cron/appointment-reminders (una volta al giorno, via
// Vercel Cron — il piano Hobby non permette crons piu' frequenti), questo
// gira ogni ~10 minuti tramite pg_cron + pg_net di Supabase (gratuito,
// pianificato lato database, non lato Vercel — vedi le istruzioni SQL
// comunicate all'utente): cerca gli appuntamenti confermati che iniziano tra
// 50 e 70 minuti da adesso (vedi la costante in lib/appointments.ts per il
// perche' di una finestra e non un singolo istante) e manda un promemoria
// "tra un'ora". Autenticato allo stesso modo del cron giornaliero: header
// "Authorization: Bearer $CRON_SECRET" (stessa variabile d'ambiente, riusata
// per entrambi i cron).
//
// POST, non GET: net.http_post (pg_net) chiama sempre con il metodo POST,
// non configurabile diversamente — bug reale in produzione, corretto qui:
// prima di questo fix la route esponeva solo GET e ogni chiamata di
// Supabase riceveva un 405, quindi il promemoria non veniva mai
// effettivamente eseguito nonostante il cron risultasse "programmato con
// successo" lato Supabase.
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Non autorizzato.' }, { status: 401 });
  }

  const business = await getBusiness();
  if (!business) {
    console.error("Cron promemoria (un'ora prima): nessun salone configurato su Supabase.");
    return NextResponse.json({ error: 'Salone non configurato.' }, { status: 500 });
  }

  const appointments = await findAppointmentsNeedingHourReminder(business.id, new Date());

  let sent = 0;
  let failed = 0;

  for (const appointment of appointments) {
    try {
      await notifyClientPush(appointment.phoneNumber, {
        title: 'Promemoria appuntamento',
        body: `Tra un'ora, alle ${formatTimeOnly(appointment.startTime, business.timezone)}, hai ${appointment.serviceName} da ${business.name}.`,
      });
      await markHourReminderSent(appointment.id);
      sent += 1;
    } catch (err) {
      // Stesso principio del cron giornaliero: un fallimento su un singolo
      // cliente non deve impedire i promemoria degli altri.
      console.error(`Cron promemoria (un'ora prima): errore per l'appuntamento ${appointment.id}:`, err);
      failed += 1;
    }
  }

  return NextResponse.json({ total: appointments.length, sent, failed });
}
