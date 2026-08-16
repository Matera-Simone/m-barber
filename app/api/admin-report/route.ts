import { NextRequest, NextResponse } from 'next/server';
import { askAdminReport } from '@/lib/adminReport';
import { adminReportRequestSchema } from '@/lib/schemas';

// Stesso motivo di maxDuration su /api/whatsapp/webhook: la chiamata a
// Gemini con l'intero elenco di eventi nel prompt puo' richiedere piu'
// del tetto di default (10s sul piano Hobby).
export const maxDuration = 30;

/**
 * Riceve una domanda del professionista sullo storico delle prenotazioni
 * (chi ha prenotato/spostato/cancellato cosa) e la inoltra al motore
 * dedicato in lib/adminReport.ts — deliberatamente separato da
 * askReceptionist (lib/ai.ts): qui non c'e' un cliente, nessuna scrittura,
 * nessuna whitelist, solo lettura. Nessuna sessione persistita lato
 * server: il client rimanda l'intera cronologia della conversazione ad
 * ogni turno (vedi adminReportRequestSchema).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = adminReportRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: 'Richiesta non valida.' }, { status: 400 });
  }

  try {
    const reply = await askAdminReport(parsed.data.history, parsed.data.message);
    return NextResponse.json({ reply });
  } catch (err) {
    console.error('Errore nel resoconto admin:', err);
    return NextResponse.json({ error: 'Si e verificato un problema, riprova.' }, { status: 500 });
  }
}
