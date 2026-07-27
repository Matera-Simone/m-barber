const WHATSAPP_API_VERSION = 'v20.0';

export type IncomingMessage = { from: string; text: string; id: string } | null;

/**
 * Traduce il payload grezzo del webhook Meta in un messaggio semplice.
 * Funzione pura e testabile: e' l'unico punto che conosce la forma del
 * payload di WhatsApp — il resto del sistema non deve saperne nulla.
 *
 * id e' il message.id univoco assegnato da Meta a ogni messaggio: serve al
 * chiamante (route.ts) per la deduplicazione dei retry di consegna, non
 * viene interpretato qui.
 */
export function parseIncomingMessage(body: unknown): IncomingMessage {
  const entry = (body as any)?.entry?.[0];
  const change = entry?.changes?.[0];
  const message = change?.value?.messages?.[0];

  if (!message || message.type !== 'text') {
    // Ignoriamo conferme di lettura, stati, media non testuali per ora.
    return null;
  }

  return {
    from: message.from,
    text: message.text.body,
    id: message.id,
  };
}

/**
 * Verifica reale della connessione WhatsApp: legge i dati del numero
 * configurato dalla Graph API. Un token scaduto o revocato, o un
 * phone_number_id sbagliato, fanno fallire questa chiamata esattamente
 * come fallirebbe un invio vero (sendWhatsAppMessage) — non e' un
 * controllo sulla sola presenza delle env var, e' lo stesso percorso che
 * userebbe un invio reale.
 */
export async function checkWhatsAppConnection(): Promise<boolean> {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;

  try {
    const res = await fetch(
      `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${phoneNumberId}?fields=display_phone_number`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    return res.ok;
  } catch (err) {
    console.error('Errore nel verificare la connessione WhatsApp:', err);
    return false;
  }
}

export async function sendWhatsAppMessage(to: string, text: string) {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;

  const res = await fetch(
    `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: text },
      }),
    }
  );

  if (!res.ok) {
    const errorBody = await res.text();
    throw new Error(`Invio WhatsApp fallito: ${res.status} ${errorBody}`);
  }

  return res.json();
}
