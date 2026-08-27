import webpush from 'web-push';
import {
  listSubscriptionsForBusiness,
  listSubscriptionsForPhone,
  removeSubscription,
  type StoredPushSubscription,
} from './pushSubscriptions';

// Nessuna cache di "e' gia' configurato": setVapidDetails e' una
// chiamata sincrona e leggera (imposta solo delle variabili nel modulo
// web-push), rifarla ad ogni invio non costa nulla ed evita di dover
// gestire uno stato di modulo che sopravviverebbe a un cambio delle
// variabili d'ambiente a runtime.
function configureVapid(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    console.error('Notifiche push non configurate: mancano le variabili VAPID.');
    return false;
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

export interface PushMessage {
  title: string;
  body: string;
  url?: string;
}

// Nucleo di invio condiviso tra notifyOwnerPush e notifyClientPush: un
// solo posto dove vive la gestione degli errori (iscrizione scaduta ->
// rimossa, qualunque altro errore solo loggato, mai propagato — vedi i
// commenti sulle due funzioni sotto per il perche').
async function sendToSubscriptions(
  subscriptions: StoredPushSubscription[],
  message: PushMessage
): Promise<void> {
  if (subscriptions.length === 0) return;
  if (!configureVapid()) return;

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify(message)
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          // Iscrizione scaduta o revocata dal browser: non ha senso
          // riprovare in futuro con lo stesso endpoint, la rimuoviamo.
          await removeSubscription(subscription.endpoint);
        } else {
          console.error('Errore nell\'invio della notifica push:', err);
        }
      }
    })
  );
}

/**
 * Avvisa il professionista su tutti i suoi dispositivi con la PWA
 * installata e le notifiche attive — mai un errore per chi chiama
 * (stesso principio di notifyOwner in lib/whatsapp.ts): un problema di
 * invio push non deve mai far fallire l'azione vera (es. la
 * cancellazione di un appuntamento) di cui questa notifica e' solo un
 * effetto secondario.
 */
export async function notifyOwnerPush(businessId: string, message: PushMessage): Promise<void> {
  const subscriptions = await listSubscriptionsForBusiness(businessId);
  await sendToSubscriptions(subscriptions, message);
}

/**
 * Avvisa UN cliente specifico (per numero di telefono) su tutti i suoi
 * dispositivi con le notifiche attive — usata dal promemoria del giorno
 * prima (vedi app/api/cron/appointment-reminders). Stesso principio di
 * notifyOwnerPush: se il cliente non ha mai attivato le notifiche, la
 * lista e' semplicemente vuota, nessun errore per chi chiama.
 */
export async function notifyClientPush(phoneNumber: string, message: PushMessage): Promise<void> {
  const subscriptions = await listSubscriptionsForPhone(phoneNumber);
  await sendToSubscriptions(subscriptions, message);
}
