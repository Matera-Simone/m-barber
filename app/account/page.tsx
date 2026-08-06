import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getClientName } from '@/lib/clients';
import { CLIENT_SESSION_COOKIE, verifyClientSessionToken } from '@/lib/clientSession';
import { logoutClientAction } from './actions';

// Il middleware ha gia' verificato la sessione prima di far arrivare la
// richiesta qui: questa riverifica serve solo a leggere il numero dal
// token (il middleware non lo passa avanti), non e' un secondo cancello
// di sicurezza — se per qualunque motivo il token risultasse comunque
// invalido qui, il redirect e' la stessa difesa in profondita' che il
// middleware applicherebbe.
export default async function AccountPage() {
  const token = cookies().get(CLIENT_SESSION_COOKIE)?.value;
  const session = token ? await verifyClientSessionToken(token) : null;

  if (!session) {
    redirect('/account/login');
  }

  const name = await getClientName(session.phone);

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <h1 className="font-heading text-2xl text-ink">
        {name ? `Ciao, ${name}` : 'Bentornato'}
      </h1>
      <p className="mt-1 text-sm text-ink/60">Sei connesso come {session.phone}.</p>

      <Link
        href="/account/prenota"
        className="mt-8 w-full rounded-lg bg-rust px-4 py-2 text-center text-sm font-medium text-white transition-colors hover:bg-rust-hover"
      >
        Prenota un appuntamento
      </Link>

      <form action={logoutClientAction} className="mt-4">
        <button
          type="submit"
          className="w-full rounded-lg border border-hairline bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-hairline/40"
        >
          Esci
        </button>
      </form>
    </main>
  );
}
