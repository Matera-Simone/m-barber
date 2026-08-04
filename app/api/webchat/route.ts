import { NextRequest, NextResponse } from 'next/server';
import { askReceptionist, getVisibleHistory } from '@/lib/ai';
import { webchatMessageSchema, webchatPhoneSchema } from '@/lib/schemas';

// Una singola risposta puo' incatenare piu' round-trip verso Gemini e
// Google Calendar nello stesso turno (es. uno slot occupato seguito da
// check_day_availability): il tetto di default delle funzioni serverless
// Vercel (10s sul piano Hobby se non dichiarato) rischierebbe di troncare
// la richiesta a meta'. Stesso rischio, stessa correzione, sul webhook
// WhatsApp.
export const maxDuration = 30;

/**
 * Riceve un messaggio dalla chat web pubblica (app/chat/page.tsx) e lo
 * inoltra allo stesso motore del webhook WhatsApp — nessuna differenza di
 * ragionamento tra i due canali (principio 1 di CLAUDE.md). L'unica
 * differenza reale e' che la risposta torna qui come testo diretto nel
 * corpo HTTP, invece di essere spedita da sendWhatsAppMessage.
 *
 * Nessuna deduplica per id messaggio (a differenza del webhook WhatsApp,
 * dove serve contro i retry di consegna di Meta): qui non esiste un
 * sistema esterno che ripete la stessa richiesta, il rischio di doppio
 * invio e' un doppio click lato cliente, gestito disabilitando l'invio
 * nel frontend mentre una richiesta e' in corso.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = webchatMessageSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: 'Richiesta non valida.' }, { status: 400 });
  }

  try {
    const { reply, awaitingConfirmation, bookingConfirmed } = await askReceptionist({
      from: parsed.data.phone,
      text: parsed.data.message,
    });
    return NextResponse.json({ reply, awaitingConfirmation, bookingConfirmed });
  } catch (err) {
    console.error('Errore nella chat web:', err);
    return NextResponse.json({ error: 'Si e verificato un problema, riprova.' }, { status: 500 });
  }
}

/**
 * Sola lettura: recupera la trascrizione visibile per un numero gia'
 * noto (chiamato solo quando app/chat/page.tsx trova un numero salvato
 * in localStorage, prima di mostrare la chat vuota). Nessuna modifica
 * allo stato — non chiama askReceptionist, non tocca conversation_sessions.
 */
export async function GET(req: NextRequest) {
  const parsed = webchatPhoneSchema.safeParse(req.nextUrl.searchParams.get('phone') ?? '');

  if (!parsed.success) {
    return NextResponse.json({ error: 'Numero di telefono non valido.' }, { status: 400 });
  }

  try {
    const messages = await getVisibleHistory(parsed.data);
    return NextResponse.json({ messages });
  } catch (err) {
    console.error('Errore nel recuperare la cronologia della chat web:', err);
    return NextResponse.json({ error: 'Si e verificato un problema, riprova.' }, { status: 500 });
  }
}
