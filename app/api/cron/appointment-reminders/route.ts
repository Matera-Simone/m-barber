import { NextRequest, NextResponse } from 'next/server';
import { findAppointmentsNeedingReminder, markReminderSent } from '@/lib/appointments';
import { getBusiness } from '@/lib/businesses';
import { addDaysToDayKey, formatTimeOnly, toDayKey } from '@/lib/dateFormat';
import { notifyClientPush } from '@/lib/webPush';

// Stesso motivo di maxDuration su /api/whatsapp/webhook e /api/webchat: il
// ciclo manda un invio push + un update Supabase per ogni appuntamento di
// domani, in sequenza, non in parallelo — con piu' di qualche appuntamento
// il tetto di default (10s) rischia di non bastare.
export const maxDuration = 30;

// Invocato una volta al giorno da Vercel Cron (vedi vercel.json): manda un
// promemoria push ai clienti con un appuntamento confermato "domani" (nel
// fuso del salone), uno per volta, e segna reminder_sent_at solo dopo un
// invio davvero tentato — cosi' un cron rilanciato a mano lo stesso giorno
// non ne trova piu' di gia' avvisati (query di findAppointmentsNeedingReminder,
// non un controllo qui). Autenticato con lo stesso schema standard di
// Vercel Cron: header "Authorization: Bearer $CRON_SECRET", impostato come
// variabile d'ambiente su Vercel (mai in questo file).
//
// vercel.json fissa lo schedule a "0 7 * * *" (07:00 UTC, JSON non
// supporta commenti quindi la nota vive qui): diventa le 09:00 con l'ora
// legale (CEST, UTC+2) e le 08:00 con l'ora solare (CET, UTC+1) — un
// singolo orario fisso in UTC non puo' seguire il cambio d'ora del fuso
// del salone. Comunque "il giorno prima" resta corretto: tomorrowKey e'
// calcolato da business.timezone, solo l'ora esatta dell'invio scivola
// di un'ora nei due cambi stagionali.
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Non autorizzato.' }, { status: 401 });
  }

  const business = await getBusiness();
  if (!business) {
    console.error('Cron promemoria: nessun salone configurato su Supabase.');
    return NextResponse.json({ error: 'Salone non configurato.' }, { status: 500 });
  }

  const todayKey = toDayKey(new Date(), business.timezone);
  const tomorrowKey = addDaysToDayKey(todayKey, 1);

  const appointments = await findAppointmentsNeedingReminder(business.id, tomorrowKey, business.timezone);

  let sent = 0;
  let failed = 0;

  for (const appointment of appointments) {
    try {
      await notifyClientPush(appointment.phoneNumber, {
        title: 'Promemoria appuntamento',
        body: `Domani alle ${formatTimeOnly(appointment.startTime, business.timezone)} hai ${appointment.serviceName} da ${business.name}.`,
      });
      await markReminderSent(appointment.id);
      sent += 1;
    } catch (err) {
      // Un fallimento su un singolo cliente (es. invio push) non deve
      // impedire i promemoria degli altri nello stesso giro — mai
      // interrompere il ciclo a meta'.
      console.error(`Cron promemoria: errore per l'appuntamento ${appointment.id}:`, err);
      failed += 1;
    }
  }

  return NextResponse.json({ dayKey: tomorrowKey, total: appointments.length, sent, failed });
}
