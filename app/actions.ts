'use server';

import { revalidatePath } from 'next/cache';
import { getBusiness, updateAssistantSettings, updateAvailability } from '@/lib/businesses';
import { assistantSettingsFormSchema, availabilityFormSchema, serviceFormSchema } from '@/lib/schemas';
import { createService, deleteService, updateService } from '@/lib/services';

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
    ...parsed.data,
    breakStart: parsed.data.breakStart || null,
    breakEnd: parsed.data.breakEnd || null,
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

// I servizi usano form nativi (nessun JS client): niente da mostrare
// inline se la validazione fallisce, ma Zod resta comunque il controllo
// server-side che impedisce di scrivere dati incoerenti su Supabase.
export async function createServiceAction(formData: FormData): Promise<void> {
  const parsed = serviceFormSchema.safeParse({
    name: formData.get('name'),
    durationMinutes: formData.get('durationMinutes'),
  });
  if (!parsed.success) {
    console.error('Dati servizio non validi (creazione):', parsed.error.issues);
    return;
  }

  const business = await getBusiness();
  if (!business) {
    console.error('Impossibile creare il servizio: configurazione del salone non trovata.');
    return;
  }

  await createService(business.id, parsed.data);
  revalidatePath('/');
}

export async function updateServiceAction(id: string, formData: FormData): Promise<void> {
  const parsed = serviceFormSchema.safeParse({
    name: formData.get('name'),
    durationMinutes: formData.get('durationMinutes'),
  });
  if (!parsed.success) {
    console.error('Dati servizio non validi (modifica):', parsed.error.issues);
    return;
  }

  await updateService(id, parsed.data);
  revalidatePath('/');
}

export async function deleteServiceAction(id: string): Promise<void> {
  await deleteService(id);
  revalidatePath('/');
}
