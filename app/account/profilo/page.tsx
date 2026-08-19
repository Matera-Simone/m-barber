import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AccountShell from '@/app/components/AccountShell';
import DeleteAccountButton from '@/app/components/DeleteAccountButton';
import { getClientName } from '@/lib/clients';
import { CLIENT_SESSION_COOKIE, verifyClientSessionToken } from '@/lib/clientSession';

// Stessa riverifica di app/account/page.tsx: il middleware ha gia'
// bloccato le richieste senza sessione prima di arrivare qui.
export default async function ProfiloPage() {
  const token = cookies().get(CLIENT_SESSION_COOKIE)?.value;
  const session = token ? await verifyClientSessionToken(token) : null;

  if (!session) {
    redirect('/account/login');
  }

  const name = await getClientName(session.phone);

  return (
    <AccountShell>
      <main className="mx-auto max-w-sm p-6">
        <header>
          <h1 className="font-heading text-2xl text-ink">Il tuo account</h1>
        </header>

        <section className="mt-8 space-y-3 rounded-2xl border border-hairline bg-surface p-5">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-ink/50">Nome</p>
            <p className="mt-0.5 text-sm text-ink">{name ?? 'Non impostato'}</p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-ink/50">Telefono</p>
            <p className="mt-0.5 text-sm text-ink">+{session.phone}</p>
          </div>
        </section>

        <section className="mt-8 border-t border-hairline pt-6">
          <DeleteAccountButton />
        </section>
      </main>
    </AccountShell>
  );
}
