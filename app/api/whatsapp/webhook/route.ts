import { NextRequest, NextResponse } from 'next/server';
import { parseIncomingMessage, sendWhatsAppMessage } from '@/lib/whatsapp';
import { askReceptionist } from '@/lib/ai';
import { claimMessage } from '@/lib/processedMessages';

// Una singola risposta puo' incatenare piu' round-trip verso Gemini e
// Google Calendar nello stesso turno (es. uno slot occupato seguito da
// check_day_availability): il tetto di default delle funzioni serverless
// Vercel (10s sul piano Hobby se non dichiarato) rischierebbe di troncare
// la richiesta a meta', prima ancora che sendWhatsAppMessage parta.
export const maxDuration = 30;

/**
 * Meta chiama questo endpoint una sola volta, al momento di collegare il
 * webhook nella dashboard, per verificare che l'URL sia davvero tuo.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }
  return new NextResponse('Forbidden', { status: 403 });
}

/**
 * Meta manda qui ogni evento (messaggi, stati di consegna, ecc.).
 * Per ora gestiamo solo i messaggi di testo in arrivo.
 */
export async function POST(req: NextRequest) {
  const body = await req.json();

  try {
    const message = parseIncomingMessage(body);

    if (!message) {
      // Stato di consegna, media, o altro che non gestiamo ancora.
      return NextResponse.json({ status: 'ignored' });
    }

    // Meta puo' ritentare la consegna dello stesso messaggio (es. se il
    // webhook non risponde abbastanza in fretta): senza questo controllo,
    // una conferma valida verrebbe accettata di nuovo a ogni retry, ed
    // eseguita come se fosse una nuova conferma del cliente — causa
    // verificata di prenotazioni duplicate in produzione.
    const claim = await claimMessage(message.id);
    if (claim === 'duplicate') {
      return NextResponse.json({ status: 'duplicate' });
    }

    const { reply } = await askReceptionist(message);
    await sendWhatsAppMessage(message.from, reply);

    return NextResponse.json({ status: 'ok' });
  } catch (err) {
    console.error('Errore nel webhook WhatsApp:', err);
    // Rispondiamo comunque 200: un errore 500 farebbe ritentare a Meta la
    // stessa richiesta all'infinito, il che non aiuta in questa fase.
    return NextResponse.json({ status: 'error' });
  }
}
