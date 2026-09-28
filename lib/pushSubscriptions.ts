import { supabase } from './supabase';

const PUSH_SUBSCRIPTIONS_TABLE = 'push_subscriptions';

export interface PushSubscriptionKeys {
  endpoint: string;
  p256dh: string;
  auth: string;
}

// Forma minimale che il browser restituisce da PushSubscription.toJSON():
// { endpoint, keys: { p256dh, auth } }. Validata qui (non ci fidiamo del
// client) prima di salvarla.
export function parsePushSubscriptionJson(json: unknown): PushSubscriptionKeys | null {
  if (typeof json !== 'object' || json === null) return null;
  const { endpoint, keys } = json as { endpoint?: unknown; keys?: unknown };
  if (typeof endpoint !== 'string' || !endpoint) return null;
  if (typeof keys !== 'object' || keys === null) return null;
  const { p256dh, auth } = keys as { p256dh?: unknown; auth?: unknown };
  if (typeof p256dh !== 'string' || !p256dh) return null;
  if (typeof auth !== 'string' || !auth) return null;
  return { endpoint, p256dh, auth };
}

/**
 * Upsert su endpoint (unique): lo stesso dispositivo che si "ri-iscrive"
 * (es. dopo aver revocato e riconcesso il permesso) aggiorna la riga
 * esistente invece di duplicarla.
 *
 * phoneNumber e' null per un'iscrizione del professionista (dashboard
 * admin), valorizzato per quella di un cliente (area /account) — stessa
 * tabella per entrambe, distinta solo da questo campo: notifyOwnerPush
 * continua a leggere per business_id (a prescindere da chi si e'
 * iscritto), notifyClientPush filtra invece per questo numero.
 */
export async function saveSubscription(
  businessId: string,
  subscription: PushSubscriptionKeys,
  phoneNumber: string | null = null
): Promise<boolean> {
  const { error } = await supabase.from(PUSH_SUBSCRIPTIONS_TABLE).upsert(
    {
      business_id: businessId,
      endpoint: subscription.endpoint,
      p256dh: subscription.p256dh,
      auth: subscription.auth,
      phone_number: phoneNumber,
    },
    { onConflict: 'endpoint' }
  );

  if (error) {
    console.error("Errore nel salvare l'iscrizione push su Supabase:", error);
    return false;
  }
  return true;
}

export async function removeSubscription(endpoint: string): Promise<boolean> {
  const { error } = await supabase.from(PUSH_SUBSCRIPTIONS_TABLE).delete().eq('endpoint', endpoint);

  if (error) {
    console.error("Errore nel rimuovere l'iscrizione push su Supabase:", error);
    return false;
  }
  return true;
}

export interface StoredPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

// Bug reale trovato in produzione (non solo teorico): senza .is('phone_number',
// null), questa query restituiva anche le iscrizioni dei clienti (stesso
// business_id), quindi notifyOwnerPush mandava le notifiche riservate al
// professionista (es. "X ha cancellato...") a ogni cliente iscritto — una
// fuga di dati reale, non solo un fastidio. phone_number IS NULL e' l'unico
// modo per distinguere "iscrizione del professionista" da "iscrizione di un
// cliente" nella stessa tabella (vedi saveSubscription).
export async function listSubscriptionsForBusiness(
  businessId: string
): Promise<StoredPushSubscription[]> {
  const { data, error } = await supabase
    .from(PUSH_SUBSCRIPTIONS_TABLE)
    .select('endpoint, p256dh, auth')
    .eq('business_id', businessId)
    .is('phone_number', null);

  if (error) {
    console.error('Errore nel caricare le iscrizioni push da Supabase:', error);
    return [];
  }
  return data ?? [];
}

// Tutti i dispositivi su cui QUESTO cliente ha attivato le notifiche
// (puo' averne piu' di uno — telefono e tablet, per esempio): usata dal
// promemoria del giorno prima, mai per l'invio al professionista (quello
// resta su listSubscriptionsForBusiness, phone_number sempre null li').
export async function listSubscriptionsForPhone(phoneNumber: string): Promise<StoredPushSubscription[]> {
  const { data, error } = await supabase
    .from(PUSH_SUBSCRIPTIONS_TABLE)
    .select('endpoint, p256dh, auth')
    .eq('phone_number', phoneNumber);

  if (error) {
    console.error('Errore nel caricare le iscrizioni push del cliente da Supabase:', error);
    return [];
  }
  return data ?? [];
}

// Tutti i dispositivi di TUTTI i clienti di questo salone (non un singolo
// numero): per la notifica broadcast "si e' liberato un posto" (vedi
// broadcastFreedSlot in lib/webPush.ts), mandata a chiunque abbia le
// notifiche attive, non solo a chi aveva chiesto proprio quello slot —
// non esiste piu' quella richiesta personale. Speculare a
// listSubscriptionsForBusiness (.is('phone_number', null), le iscrizioni
// del professionista): qui invece .not(...'is', null), ogni riga con un
// numero di telefono valorizzato appartiene a un cliente. business_id
// filtrato per lo stesso motivo gia' documentato li' — bug reale gia'
// successo in passato per la mancanza di questo filtro.
// Il numero viene restituito insieme all'iscrizione per permettere a
// broadcastFreedSlot di escludere chi ha disattivato gli avvisi "posto
// liberato" (clients.freed_slot_alerts) pur avendo le notifiche attive
// per i promemoria.
export interface ClientPushSubscription extends StoredPushSubscription {
  phoneNumber: string;
}

export async function listSubscriptionsForAllClientsOfBusiness(
  businessId: string
): Promise<ClientPushSubscription[]> {
  const { data, error } = await supabase
    .from(PUSH_SUBSCRIPTIONS_TABLE)
    .select('endpoint, p256dh, auth, phone_number')
    .eq('business_id', businessId)
    .not('phone_number', 'is', null);

  if (error) {
    console.error('Errore nel caricare le iscrizioni push dei clienti da Supabase:', error);
    return [];
  }
  return (data ?? []).map(
    (row: { endpoint: string; p256dh: string; auth: string; phone_number: string }) => ({
      endpoint: row.endpoint,
      p256dh: row.p256dh,
      auth: row.auth,
      phoneNumber: row.phone_number,
    })
  );
}
