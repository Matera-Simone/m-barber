'use server';

import { revalidatePath } from 'next/cache';
import { logAppointmentEvent } from '@/lib/appointmentEvents';
import { cancelAppointmentRecord } from '@/lib/appointments';
import { getBusiness, updateAssistantSettings, updateAvailability } from '@/lib/businesses';
import { parsePushSubscriptionJson, removeSubscription, saveSubscription } from '@/lib/pushSubscriptions';
import { assistantSettingsFormSchema, availabilityFormSchema, serviceFormSchema } from '@/lib/schemas';
import { createService, deleteService, updateService } from '@/lib/services';
import { formValuesToWeeklyHours } from '@/lib/weeklyHours';

export type ActionResult = { success: true } | { success: false; error: string };

// I form usano React Hook Form: vengono chiamati come funzione con un
// oggetto tipizzato (non FormData), cosi' il resolver di Zod lato client e
// questa validazione lato server condividono lo stesso schema senza
// bisogno di parsing intermedio.
export async function updateAvailabilityAction(input: unknown): Promise<ActionResult> {
  const parsed = availabilityFormSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const business = await getBusiness();
  if (!business) {
    return { success: false, error: 'Configurazione del salone non trovata.' };
  }

  const ok = await updateAvailability(business.id, {
    weeklyHours: formValuesToWeeklyHours(parsed.data.days),
  });
  if (!ok) {
    return { success: false, error: 'Errore nel salvare gli orari. Riprova.' };
  }

  revalidatePath('/');
  return { success: true };
}

export async function updateAssistantSettingsAction(input: unknown): Promise<ActionResult> {
  const parsed = assistantSettingsFormSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const business = await getBusiness();
  if (!business) {
    return { success: false, error: 'Configurazione del salone non trovata.' };
  }

  const ok = await updateAssistantSettings(business.id, {
    ...parsed.data,
    ownerPhoneNumber: parsed.data.ownerPhoneNumber || null,
  });
  if (!ok) {
    return { success: false, error: 'Errore nel salvare le impostazioni. Riprova.' };
  }

  revalidatePath('/');
  return { success: true };
}

// Bug reale corretto: prima restituivano Promise<void> (nessun segnale
// di successo/errore, solo un console.error silenzioso). ServicesSection
// chiama queste action direttamente e chiude la modale di modifica dopo
// l'await — senza un esito vero, chiudeva la modale anche quando il
// salvataggio falliva davvero, un successo finto (principio 7, CLAUDE.md:
// il testo/la UI non e' mai piu' permissivo dell'esito reale). Stesso
// pattern ActionResult gia' usato da updateAvailabilityAction/
// updateAssistantSettingsAction sopra — stessa validazione Zod invariata.
export async function createServiceAction(formData: FormData): Promise<ActionResult> {
  const parsed = serviceFormSchema.safeParse({
    name: formData.get('name'),
    durationMinutes: formData.get('durationMinutes'),
    priceEuros: formData.get('priceEuros'),
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const business = await getBusiness();
  if (!business) {
    return { success: false, error: 'Configurazione del salone non trovata.' };
  }

  const ok = await createService(business.id, parsed.data);
  if (!ok) {
    return { success: false, error: 'Errore nel creare il servizio. Riprova.' };
  }

  revalidatePath('/');
  return { success: true };
}

export async function updateServiceAction(id: string, formData: FormData): Promise<ActionResult> {
  const parsed = serviceFormSchema.safeParse({
    name: formData.get('name'),
    durationMinutes: formData.get('durationMinutes'),
    priceEuros: formData.get('priceEuros'),
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dati non validi.' };
  }

  const ok = await updateService(id, parsed.data);
  if (!ok) {
    return { success: false, error: 'Errore nel salvare il servizio. Riprova.' };
  }

  revalidatePath('/');
  return { success: true };
}

export async function deleteServiceAction(id: string): Promise<ActionResult> {
  const ok = await deleteService(id);
  if (!ok) {
    return { success: false, error: "Errore nell'eliminare il servizio. Riprova." };
  }

  revalidatePath('/');
  return { success: true };
}

// subscriptionJson arriva da PushSubscription.toJSON() nel browser: non
// ci fidiamo della sua forma, la validiamo prima di salvarla (vedi
// parsePushSubscriptionJson).
export async function subscribeToPushAction(subscriptionJson: unknown): Promise<ActionResult> {
  const subscription = parsePushSubscriptionJson(subscriptionJson);
  if (!subscription) {
    return { success: false, error: 'Iscrizione non valida.' };
  }

  const business = await getBusiness();
  if (!business) {
    return { success: false, error: 'Configurazione del salone non trovata.' };
  }

  const ok = await saveSubscription(business.id, subscription);
  if (!ok) {
    return { success: false, error: "Errore nel salvare l'iscrizione. Riprova." };
  }
  return { success: true };
}

export async function unsubscribeFromPushAction(endpoint: string): Promise<ActionResult> {
  const ok = await removeSubscription(endpoint);
  if (!ok) {
    return { success: false, error: "Errore nel rimuovere l'iscrizione. Riprova." };
  }
  return { success: true };
}

/**
 * Non una vera cancellazione: qui l'evento su Calendar e' gia' stato
 * cancellato dal professionista stesso, direttamente, prima di questa
 * azione — non c'e' nulla da cancellare su Calendar (a differenza di
 * cancelClientAppointmentAction in app/account/actions.ts, che invece
 * cancella davvero un appuntamento ancora valido). Questa corregge solo
 * il bookkeeping di Supabase per farlo coincidere con la realta' gia'
 * accaduta, e per lo stesso motivo non avvisa nessuno: e' il
 * professionista stesso a confermare di aver gia' verificato la
 * cancellazione su Calendar prima di premere il cestino (vedi il testo
 * di conferma nell'interfaccia).
 */
export async function markAppointmentCancelledAction(
  id: string,
  info: { phoneNumber: string; clientName: string | null; serviceName: string; startTime: string }
): Promise<ActionResult> {
  const ok = await cancelAppointmentRecord(id);
  if (!ok) {
    return { success: false, error: 'Errore nel salvare, riprova.' };
  }

  // I dati arrivano dal chiamante (la riga che l'admin sta gia' guardando
  // in RecentAppointments), non da una nuova query: evita un giro a
  // Supabase in piu' solo per il log, che qui e' un accessorio del
  // resoconto, non l'azione principale.
  const business = await getBusiness();
  if (business) {
    await logAppointmentEvent({
      businessId: business.id,
      eventType: 'cancelled',
      actor: 'admin',
      phoneNumber: info.phoneNumber,
      clientName: info.clientName,
      serviceName: info.serviceName,
      startTime: info.startTime,
    });
  }

  revalidatePath('/');
  return { success: true };
}
