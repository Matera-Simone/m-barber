'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ActionResult } from '@/app/actions';
import { deleteConversationSession } from '@/lib/ai';
import { deleteAppointmentEventsForPhone, logAppointmentEvent } from '@/lib/appointmentEvents';
import {
  cancelAppointmentRecord,
  deleteAppointmentsForPhone,
  findActiveAppointments,
} from '@/lib/appointments';
import { getAuthenticatedCalendarForBusiness, getBusiness } from '@/lib/businesses';
import { cancelAppointment, hasEnoughNotice } from '@/lib/calendar';
import {
  completePasswordReset,
  deleteClient,
  generatePasswordResetCode,
  getClientName,
  registerClient,
  setFreedSlotAlertsEnabled,
  updateClientEmail,
  verifyClientPassword,
} from '@/lib/clients';
import {
  CLIENT_SESSION_COOKIE,
  createClientSessionToken,
  verifyClientSessionToken,
} from '@/lib/clientSession';
import { formatLocalDateTime } from '@/lib/dateFormat';
import { sendPasswordResetEmail } from '@/lib/email';
import { parsePushSubscriptionJson, removeSubscription, saveSubscription } from '@/lib/pushSubscriptions';
import {
  clientAuthFormSchema,
  clientEmailUpdateFormSchema,
  clientPasswordResetFormSchema,
  clientPasswordResetRequestSchema,
  clientRegisterFormSchema,
} from '@/lib/schemas';
import { broadcastFreedSlot, notifyOwnerPush } from '@/lib/webPush';

const SESSION_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 giorni

async function setClientSessionCookie(phone: string): Promise<void> {
  const token = await createClientSessionToken(phone);
  cookies().set(CLIENT_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  });
}

// Come signInAction per l-admin: niente redirect() qui dentro, questa
// azione viene chiamata in modo imperativo da un componente client
// (handleSubmit), non come action= di un form nativo — redirect() non
// arriverebbe in modo affidabile al chiamante (bug gia' verificato altrove
// in questo progetto). Il reindirizzamento dopo il successo lo fa il
// componente client con router.push('/account').
export async function registerClientAction(input: unknown): Promise<ActionResult> {
  const parsed = clientRegisterFormSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const result = await registerClient(
    parsed.data.phone,
    parsed.data.password,
    parsed.data.name,
    parsed.data.email
  );
  if (!result.success) {
    return { success: false, error: result.reason };
  }

  await setClientSessionCookie(parsed.data.phone);
  return { success: true };
}

export async function loginClientAction(input: unknown): Promise<ActionResult> {
  const parsed = clientAuthFormSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const ok = await verifyClientPassword(parsed.data.phone, parsed.data.password);
  if (!ok) {
    // Messaggio generico a prescindere dal motivo esatto (numero
    // inesistente, senza password ancora, o password sbagliata): stesso
    // principio del login admin, non rivelare quale dei tre sia il caso.
    return { success: false, error: 'Numero o password non corretti.' };
  }

  await setClientSessionCookie(parsed.data.phone);
  return { success: true };
}

// Sempre { success: true } se l-input e' valido, a prescindere che l-email
// sia davvero registrata: stesso principio di loginClientAction, mai
// rivelare se un'email esiste (altrimenti questo stesso form diventerebbe
// un modo per scoprire quali indirizzi hanno un account). Il codice parte
// via email (lib/email.ts, account Gmail dedicato via SMTP) — non
// WhatsApp: vedi il commento su generatePasswordResetCode in
// lib/clients.ts sul perche'.
export async function requestPasswordResetAction(input: unknown): Promise<ActionResult> {
  const parsed = clientPasswordResetRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const code = await generatePasswordResetCode(parsed.data.email);
  if (code) {
    // Stesso principio di notifyOwner: un fallimento dell-invio qui non
    // deve mai far scoprire (via un errore diverso) che l-email era
    // registrata — solo loggato, mai propagato al cliente.
    try {
      await sendPasswordResetEmail(parsed.data.email, code);
      // Conferma positiva nei log: senza, "nessun errore" non distingueva
      // un'email davvero partita da una mai tentata.
      console.info('Recupero password: codice inviato via email.');
    } catch (err) {
      console.error("Errore nel mandare il codice di recupero via email:", err);
    }
  }

  return { success: true };
}

export async function resetClientPasswordAction(input: unknown): Promise<ActionResult> {
  const parsed = clientPasswordResetFormSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const result = await completePasswordReset(parsed.data.email, parsed.data.code, parsed.data.password);
  if (!result.success) {
    return { success: false, error: result.reason };
  }

  return { success: true };
}

// Form nativo (nessun JS client): stesso motivo di signOutAction per
// l-admin, il logout non fallisce in un modo che il cliente debba vedere.
export async function logoutClientAction(): Promise<void> {
  cookies().delete(CLIENT_SESSION_COOKIE);
  redirect('/account/login');
}

async function requireClientPhone(): Promise<string | null> {
  const token = cookies().get(CLIENT_SESSION_COOKIE)?.value;
  const session = token ? await verifyClientSessionToken(token) : null;
  return session?.phone ?? null;
}

// Per i clienti registrati prima che l'email diventasse obbligatoria
// (vedi lib/schemas.ts): senza questa, resterebbero senza nessun modo di
// recuperare la password in futuro. Il telefono viene sempre dalla
// sessione verificata, mai da un parametro passato dal client — stesso
// principio di sicurezza gia' applicato al resto di questo file.
export async function updateClientEmailAction(input: unknown): Promise<ActionResult> {
  const phone = await requireClientPhone();
  if (!phone) {
    return { success: false, error: 'Sessione scaduta, accedi di nuovo.' };
  }

  const parsed = clientEmailUpdateFormSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const result = await updateClientEmail(phone, parsed.data.email);
  if (!result.success) {
    return { success: false, error: result.reason };
  }
  return { success: true };
}

/**
 * Cancellazione vera, non solo un ripensamento di bookkeeping (quella e'
 * l'azione admin separata su RecentAppointments, che non tocca Calendar):
 * stesso percorso whitelistato gia' usato da cancel_appointment via
 * WhatsApp/chat (lib/ai.ts) — cancella l'evento reale su Calendar, poi la
 * riga su Supabase, con lo stesso controllo di preavviso minimo. Nessuna
 * notifica WhatsApp (disattivata in questa fase, vedi CLAUDE.md): il
 * professionista viene avvisato via notifica push sul suo dispositivo.
 *
 * findActiveAppointments(phone) non solo trova l'appuntamento: verifica
 * anche che appartenga davvero a questo cliente. Un appointmentId che
 * non e' nella sua stessa lista (di un altro cliente, o inesistente)
 * restituisce onestamente "non trovato", mai un'azione su dati di
 * qualcun altro.
 */
export async function cancelClientAppointmentAction(appointmentId: string): Promise<ActionResult> {
  const phone = await requireClientPhone();
  if (!phone) {
    return { success: false, error: 'Sessione scaduta, accedi di nuovo.' };
  }

  const business = await getBusiness();
  if (!business) {
    return { success: false, error: 'Configurazione del salone non disponibile al momento.' };
  }

  const appointments = await findActiveAppointments(phone);
  const appointment = appointments.find((a) => a.id === appointmentId);
  if (!appointment) {
    return { success: false, error: 'Prenotazione non trovata.' };
  }

  if (!hasEnoughNotice(appointment.startTime, business.minNoticeHours)) {
    return {
      success: false,
      error: `Per cancellare con meno di ${business.minNoticeHours} ${business.minNoticeHours === 1 ? 'ora' : 'ore'} di anticipo, contatta direttamente il salone.`,
    };
  }

  const calendar = await getAuthenticatedCalendarForBusiness(business);
  const outcome = await cancelAppointment(calendar, appointment.calendarEventId);
  if (!outcome.success) {
    return { success: false, error: 'Non sono riuscito a cancellare, riprova.' };
  }

  const clientName = await getClientName(phone);
  await logAppointmentEvent({
    businessId: business.id,
    eventType: 'cancelled',
    actor: 'client_account',
    phoneNumber: phone,
    clientName,
    serviceName: appointment.serviceName,
    startTime: appointment.startTime,
  });

  const saved = await cancelAppointmentRecord(appointment.id);
  const label = clientName ?? `+${phone}`;
  const when = formatLocalDateTime(appointment.startTime, business.timezone);

  if (saved) {
    await notifyOwnerPush(business.id, {
      title: 'Prenotazione cancellata',
      body: `${label} ha cancellato ${appointment.serviceName} del ${when}.`,
      url: '/',
    });
  } else {
    // Stesso disallineamento gia' gestito altrove nel progetto (vedi
    // lib/ai.ts): l'evento e' stato davvero cancellato su Calendar, solo
    // la riga non si e' aggiornata — segnalato in modo distinto, mai con
    // lo stesso messaggio di successo pieno.
    console.error(
      `ATTENZIONE: evento Calendar ${appointment.calendarEventId} cancellato ma la riga appointments ${appointment.id} non si e' aggiornata.`
    );
    await notifyOwnerPush(business.id, {
      title: 'ATTENZIONE: verifica su Calendar',
      body: `${label} ha cancellato ${appointment.serviceName} del ${when}, ma non si e' aggiornato nel sistema di prenotazione: verificare a mano.`,
      url: '/',
    });
  }

  // Lo slot e' realmente libero su Calendar a prescindere da "saved": la
  // scrittura vera (cancelAppointment) e' gia' andata a buon fine sopra.
  await broadcastFreedSlot(business, {
    serviceName: appointment.serviceName,
    startTime: appointment.startTime,
  });

  return { success: true };
}

/**
 * Cancellazione account vera e irreversibile, per conformita' Google
 * Play (diritto alla cancellazione). Ordine deliberato: prima si
 * cancellano per davvero su Calendar gli appuntamenti ancora attivi
 * (principio 4 di CLAUDE.md, mai lasciare il mondo reale disallineato
 * per rincorrere una cancellazione lato database), solo dopo si eliminano
 * i dati Supabase — e tra questi, la riga clients (l'account stesso, vedi
 * lib/clients.ts) per ultima: un fallimento a meta' lascia l'account
 * ancora presente e funzionante, con al massimo dati collegati non
 * ancora ripuliti (recuperabile riprovando), mai un cliente "sparito" con
 * dati orfani in giro senza piu' un account a cui ricondurli.
 *
 * appointment_events viene eliminato anche lui (non solo anonimizzato):
 * decisione presa insieme all'utente, non assunta qui — quel log serve
 * al resoconto dell'admin, ma la richiesta esplicita di cancellazione
 * copre anche quello.
 */
export async function deleteClientAccountAction(): Promise<ActionResult> {
  const phone = await requireClientPhone();
  if (!phone) {
    return { success: false, error: 'Sessione scaduta, accedi di nuovo.' };
  }

  const business = await getBusiness();
  if (!business) {
    return { success: false, error: 'Configurazione del salone non disponibile al momento.' };
  }

  const clientName = await getClientName(phone);
  const activeAppointments = await findActiveAppointments(phone);

  if (activeAppointments.length > 0) {
    const calendar = await getAuthenticatedCalendarForBusiness(business);
    for (const appointment of activeAppointments) {
      const outcome = await cancelAppointment(calendar, appointment.calendarEventId);
      if (!outcome.success) {
        return {
          success: false,
          error:
            "Non sono riuscito a cancellare una prenotazione ancora attiva: contatta il salone per completare l'eliminazione dell'account.",
        };
      }
      await logAppointmentEvent({
        businessId: business.id,
        eventType: 'cancelled',
        actor: 'client_account',
        phoneNumber: phone,
        clientName,
        serviceName: appointment.serviceName,
        startTime: appointment.startTime,
      });
      await broadcastFreedSlot(business, {
        serviceName: appointment.serviceName,
        startTime: appointment.startTime,
      });
    }
  }

  const [eventsDeleted, appointmentsDeleted, conversationDeleted] = await Promise.all([
    deleteAppointmentEventsForPhone(phone),
    deleteAppointmentsForPhone(phone),
    deleteConversationSession(phone),
  ]);
  if (!eventsDeleted || !appointmentsDeleted || !conversationDeleted) {
    return { success: false, error: 'Non sono riuscito a eliminare tutti i dati collegati. Riprova.' };
  }

  const accountDeleted = await deleteClient(phone);
  if (!accountDeleted) {
    return { success: false, error: "Non sono riuscito a eliminare l'account. Riprova." };
  }

  cookies().delete(CLIENT_SESSION_COOKIE);

  const label = clientName ?? `+${phone}`;
  await notifyOwnerPush(business.id, {
    title: 'Account cliente eliminato',
    body:
      activeAppointments.length > 0
        ? `${label} ha eliminato il proprio account. Le prenotazioni attive sono state cancellate.`
        : `${label} ha eliminato il proprio account.`,
    url: '/',
  });

  return { success: true };
}

// Stessa tabella push_subscriptions gia' usata per il professionista
// (app/actions.ts), distinta solo dal numero di telefono salvato sulla
// riga: qui viene sempre da requireClientPhone (la sessione verificata),
// mai da un parametro passato dal client — stesso principio di sicurezza
// gia' applicato al resto di questo file (un cliente autenticato agisce
// solo a nome proprio).
export async function subscribeClientToPushAction(subscriptionJson: unknown): Promise<ActionResult> {
  const phone = await requireClientPhone();
  if (!phone) {
    return { success: false, error: 'Sessione scaduta, accedi di nuovo.' };
  }

  const subscription = parsePushSubscriptionJson(subscriptionJson);
  if (!subscription) {
    return { success: false, error: 'Iscrizione non valida.' };
  }

  const business = await getBusiness();
  if (!business) {
    return { success: false, error: 'Configurazione del salone non trovata.' };
  }

  const ok = await saveSubscription(business.id, subscription, phone);
  if (!ok) {
    return { success: false, error: "Errore nel salvare l'iscrizione. Riprova." };
  }
  return { success: true };
}

// "Mettimi in coda" / "Non avvisarmi più" in Home (FreedSlotAlertCard):
// solo la preferenza sul cliente, l'iscrizione push resta com'e' (serve
// anche ai promemoria). Telefono sempre dalla sessione verificata.
export async function setFreedSlotAlertsAction(enabled: boolean): Promise<ActionResult> {
  const phone = await requireClientPhone();
  if (!phone) {
    return { success: false, error: 'Sessione scaduta, accedi di nuovo.' };
  }

  const ok = await setFreedSlotAlertsEnabled(phone, enabled === true);
  if (!ok) {
    return { success: false, error: 'Non sono riuscito a salvare la scelta, riprova.' };
  }
  return { success: true };
}

export async function unsubscribeClientFromPushAction(endpoint: string): Promise<ActionResult> {
  const phone = await requireClientPhone();
  if (!phone) {
    return { success: false, error: 'Sessione scaduta, accedi di nuovo.' };
  }

  const ok = await removeSubscription(endpoint);
  if (!ok) {
    return { success: false, error: "Errore nel rimuovere l'iscrizione. Riprova." };
  }
  return { success: true };
}
