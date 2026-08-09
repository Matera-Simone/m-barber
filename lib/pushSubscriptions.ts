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
 */
export async function saveSubscription(
  businessId: string,
  subscription: PushSubscriptionKeys
): Promise<boolean> {
  const { error } = await supabase.from(PUSH_SUBSCRIPTIONS_TABLE).upsert(
    {
      business_id: businessId,
      endpoint: subscription.endpoint,
      p256dh: subscription.p256dh,
      auth: subscription.auth,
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

export async function listSubscriptionsForBusiness(
  businessId: string
): Promise<StoredPushSubscription[]> {
  const { data, error } = await supabase
    .from(PUSH_SUBSCRIPTIONS_TABLE)
    .select('endpoint, p256dh, auth')
    .eq('business_id', businessId);

  if (error) {
    console.error('Errore nel caricare le iscrizioni push da Supabase:', error);
    return [];
  }
  return data ?? [];
}
