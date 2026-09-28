import { cookies } from 'next/headers';
import { findActiveAppointments } from '@/lib/appointments';
import { getBusiness } from '@/lib/businesses';
import { CLIENT_SESSION_COOKIE, verifyClientSessionToken } from '@/lib/clientSession';
import { appointmentCalendarTitle, buildIcsEvent } from '@/lib/icsEvent';

/**
 * "Aggiungi al calendario" dal biglietto del prossimo appuntamento: un
 * file .ics con un URL vero, non un blob generato nel browser — su iOS
 * Safari e' l'unico modo affidabile perche' il telefono proponga
 * direttamente "Aggiungi al calendario" invece di un file da scaricare.
 *
 * Il middleware protegge gia' /account/*: la riverifica della sessione
 * qui serve a leggere il numero, e findActiveAppointments(phone) verifica
 * che l'appuntamento appartenga davvero a questo cliente — un id di
 * qualcun altro (o inesistente) restituisce 404, mai i dati di un altro
 * cliente. Stesso principio di cancelClientAppointmentAction.
 */
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const token = cookies().get(CLIENT_SESSION_COOKIE)?.value;
  const session = token ? await verifyClientSessionToken(token) : null;
  if (!session) {
    return new Response('Non autorizzato', { status: 401 });
  }

  const appointments = await findActiveAppointments(session.phone);
  const appointment = appointments.find((a) => a.id === params.id);
  if (!appointment) {
    return new Response('Appuntamento non trovato', { status: 404 });
  }

  // Solo il nome, mai un dato inventato: il salone non ha un indirizzo
  // configurato, quindi LOCATION resta semplicemente il suo nome.
  const business = await getBusiness();
  const businessName = business?.name ?? null;

  const ics = buildIcsEvent({
    uid: `${appointment.id}@m-barber`,
    title: appointmentCalendarTitle(appointment.serviceName, businessName),
    startTime: appointment.startTime,
    durationMinutes: appointment.durationMinutes,
    location: businessName ?? undefined,
  });

  return new Response(ics, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="appuntamento.ics"',
      // Dato personale e che cambia (spostamenti/cancellazioni): mai in cache.
      'Cache-Control': 'no-store',
    },
  });
}
