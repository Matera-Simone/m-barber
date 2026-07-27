import { NextResponse } from 'next/server';
import { getOAuthClient } from '@/lib/googleAuth';

/**
 * Da usare una sola volta in fase di setup: visita questa route nel
 * browser, autorizza con il tuo account Google (deve essere tra gli utenti
 * di test dell'app, in modalita "Testing"), e verrai rimandato a
 * /api/google/callback con il refresh_token da copiare in .env.local.
 */
export async function GET() {
  const oauth2Client = getOAuthClient();
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent', // forza il rilascio di un nuovo refresh_token ogni volta
    scope: ['https://www.googleapis.com/auth/calendar'],
  });
  return NextResponse.redirect(url);
}
