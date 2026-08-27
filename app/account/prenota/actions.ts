'use server';

import { cookies } from 'next/headers';
import { logAppointmentEvent } from '@/lib/appointmentEvents';
import { hasActiveAppointmentOnDay, insertAppointment } from '@/lib/appointments';
import {
  addMinutesIso,
  buildCalendarClient,
  checkAvailability,
  checkDayAvailability,
  checkMonthAvailability,
  bookAppointment,
  hasEnoughNotice,
} from '@/lib/calendar';
import { getClientName } from '@/lib/clients';
import { CLIENT_SESSION_COOKIE, verifyClientSessionToken } from '@/lib/clientSession';
import { getBusiness, updateGoogleTokenCache, type BusinessRecord } from '@/lib/businesses';
import { formatLocalDateTime, formatOwnerDateTime, toDayKey } from '@/lib/dateFormat';
import { getAuthenticatedGoogleClient } from '@/lib/googleAuth';
import { listServices } from '@/lib/services';
import { notifyOwner } from '@/lib/whatsapp';

// Il telefono viene sempre da qui, mai da un parametro passato dal
// client: un cliente autenticato deve poter prenotare solo a nome
// proprio, non a nome di un numero a scelta (principio di sicurezza
// gia' applicato a registerClientAction/loginClientAction).
async function requireClientPhone(): Promise<string | null> {
  const token = cookies().get(CLIENT_SESSION_COOKIE)?.value;
  const session = token ? await verifyClientSessionToken(token) : null;
  return session?.phone ?? null;
}

async function loadAuthenticatedCalendar(business: BusinessRecord) {
  const { client, refreshedToken } = await getAuthenticatedGoogleClient({
    accessToken: business.googleAccessToken,
    expiresAt: business.googleAccessTokenExpiresAt,
  });
  if (refreshedToken) {
    await updateGoogleTokenCache(business.id, refreshedToken.accessToken, refreshedToken.expiresAt);
  }
  return buildCalendarClient(client);
}

export type DayAvailabilityResult =
  | { success: true; hasAvailability: boolean; freeSlots: string[] }
  | { success: false; error: string };

export async function getDayAvailabilityAction(
  serviceId: string,
  dayKey: string
): Promise<DayAvailabilityResult> {
  const phone = await requireClientPhone();
  if (!phone) {
    return { success: false, error: 'Sessione scaduta, accedi di nuovo.' };
  }

  const business = await getBusiness();
  if (!business) {
    return { success: false, error: 'Configurazione del salone non disponibile al momento.' };
  }

  const services = await listServices(business.id);
  const service = services.find((s) => s.id === serviceId);
  if (!service) {
    return { success: false, error: 'Servizio non trovato.' };
  }

  const calendar = await loadAuthenticatedCalendar(business);
  // A differenza del motore conversazionale (che vuole solo qualche
  // alternativa, non l'intero elenco — vedi il default in
  // lib/calendar.ts), l'agenda a bottoni deve mostrare tutti gli orari
  // liberi della giornata, mattina e pomeriggio: nessun tetto qui.
  const result = await checkDayAvailability(
    calendar,
    dayKey,
    service,
    business,
    Number.POSITIVE_INFINITY
  );
  return { success: true, ...result };
}

export type MonthAvailabilityResult =
  | { success: true; availableDayKeys: string[] }
  | { success: false; error: string };

// Per il calendario visuale: quali giorni del mese hanno ALMENO uno slot
// libero, cosi' i giorni senza disponibilita' si disattivano subito nella
// griglia invece che dopo averli gia' selezionati. Una sola chiamata reale
// a Google Calendar per l'intero mese (vedi checkMonthAvailability), non
// una per giorno. Il Set interno non attraversa il confine della Server
// Action (non e' serializzabile), da qui esce sempre come array ordinario.
export async function getMonthAvailabilityAction(
  serviceId: string,
  monthKey: string,
  fromDayKey: string
): Promise<MonthAvailabilityResult> {
  const phone = await requireClientPhone();
  if (!phone) {
    return { success: false, error: 'Sessione scaduta, accedi di nuovo.' };
  }

  const business = await getBusiness();
  if (!business) {
    return { success: false, error: 'Configurazione del salone non disponibile al momento.' };
  }

  const services = await listServices(business.id);
  const service = services.find((s) => s.id === serviceId);
  if (!service) {
    return { success: false, error: 'Servizio non trovato.' };
  }

  const calendar = await loadAuthenticatedCalendar(business);
  const availableDays = await checkMonthAvailability(calendar, monthKey, fromDayKey, service, business);
  return { success: true, availableDayKeys: Array.from(availableDays) };
}

export type ConfirmBookingResult =
  | { success: true; service: string; dateTime: string }
  | { success: false; error: string };

export async function confirmBookingAction(
  serviceId: string,
  startIso: string
): Promise<ConfirmBookingResult> {
  const phone = await requireClientPhone();
  if (!phone) {
    return { success: false, error: 'Sessione scaduta, accedi di nuovo.' };
  }

  const business = await getBusiness();
  if (!business) {
    return { success: false, error: 'Configurazione del salone non disponibile al momento.' };
  }

  const services = await listServices(business.id);
  const service = services.find((s) => s.id === serviceId);
  if (!service) {
    return { success: false, error: 'Servizio non trovato.' };
  }

  if (!hasEnoughNotice(startIso, business.minNoticeHours)) {
    return {
      success: false,
      error: `Serve almeno ${business.minNoticeHours} ${business.minNoticeHours === 1 ? 'ora' : 'ore'} di preavviso: scegli un altro orario.`,
    };
  }

  // Regola del salone: un cliente non puo' avere piu' di un appuntamento
  // attivo lo stesso giorno — stessa regola applicata da book_appointment
  // nel motore AI (lib/ai.ts), un solo posto dove vive il controllo
  // (hasActiveAppointmentOnDay in lib/appointments.ts).
  const dayKey = toDayKey(new Date(startIso), business.timezone);
  if (await hasActiveAppointmentOnDay(phone, dayKey, business.timezone)) {
    return {
      success: false,
      error: 'Hai gia una prenotazione attiva per questo giorno: non e possibile prenotarne un altra lo stesso giorno.',
    };
  }

  const calendar = await loadAuthenticatedCalendar(business);
  const end = addMinutesIso(startIso, service.durationMinutes);

  // Stessa prevenzione doppie prenotazioni del motore AI: bookAppointment
  // di per se' non riverifica nulla, scrive e basta (vedi lib/calendar.ts).
  // La' la sicurezza viene dal fatto che si scrive solo dopo una conferma
  // esplicita legata a una proposta appena controllata; qui, senza quello
  // stato di conversazione, riverifichiamo lo slot appena prima di
  // scrivere, cosi' un'agenda aperta da un po' o una prenotazione
  // concorrente non porta a un doppio appuntamento sullo stesso orario.
  const { available } = await checkAvailability(calendar, startIso, end);
  if (!available) {
    return {
      success: false,
      error: 'Questo orario e stato appena occupato, scegline un altro.',
    };
  }

  const clientName = await getClientName(phone);
  const label = clientName ?? `+${phone}`;
  const summary = `${service.name} - ${label}`;
  const description = `Cliente: +${phone} · Prenotato da /account`;

  const outcome = await bookAppointment(calendar, startIso, end, summary, description);
  if (!outcome.success) {
    return { success: false, error: 'Non sono riuscito a completare la prenotazione, riprova.' };
  }

  await logAppointmentEvent({
    businessId: business.id,
    eventType: 'created',
    actor: 'client_account',
    phoneNumber: phone,
    clientName,
    serviceName: service.name,
    startTime: startIso,
  });

  const saved = await insertAppointment({
    businessId: business.id,
    phoneNumber: phone,
    serviceName: service.name,
    durationMinutes: service.durationMinutes,
    calendarEventId: outcome.eventId,
    startTime: startIso,
    endTime: end,
    clientName,
  });

  if (saved) {
    await notifyOwner(
      business,
      `Nuova prenotazione (dal portale cliente): ${service.name}, cliente ${label}, orario ${formatOwnerDateTime(startIso, business.timezone)}.`
    );
  } else {
    // Stesso caso di disallineamento gia' gestito in lib/ai.ts: l'evento
    // esiste per davvero su Calendar ma non nel nostro sistema, quindi va
    // segnalato in modo distinto dal normale avviso di successo.
    await notifyOwner(
      business,
      `ATTENZIONE: appuntamento creato su Calendar (${service.name}, cliente ${label}, ${formatOwnerDateTime(startIso, business.timezone)}) ma NON salvato nel sistema di prenotazione: verificare a mano su Calendar.`
    );
  }

  return {
    success: true,
    service: service.name,
    dateTime: formatLocalDateTime(startIso, business.timezone),
  };
}
