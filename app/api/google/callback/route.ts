import { NextRequest, NextResponse } from 'next/server';
import { getOAuthClient } from '@/lib/googleAuth';

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  if (!code) {
    return NextResponse.json({ error: 'Codice mancante nella risposta di Google' }, { status: 400 });
  }

  const oauth2Client = getOAuthClient();
  const { tokens } = await oauth2Client.getToken(code);

  // Solo per il setup iniziale: il refresh_token va copiato a mano in
  // .env.local (GOOGLE_REFRESH_TOKEN). In produzione, con piu professionisti,
  // questo verra salvato cifrato in Supabase invece che passare da qui.
  return NextResponse.json({
    messaggio:
      'Copia il valore di refresh_token in .env.local come GOOGLE_REFRESH_TOKEN.',
    refresh_token: tokens.refresh_token,
  });
}
