import { LogOut } from 'lucide-react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  logoutClientAction,
  setFreedSlotAlertsAction,
  subscribeClientToPushAction,
  unsubscribeClientFromPushAction,
} from '@/app/account/actions';
import AccountShell from '@/app/components/AccountShell';
import DeleteAccountButton from '@/app/components/DeleteAccountButton';
import EmailSettingsForm from '@/app/components/EmailSettingsForm';
import FreedSlotAlertCard from '@/app/components/FreedSlotAlertCard';
import PushNotificationToggle from '@/app/components/PushNotificationToggle';
import { getClientEmail, getClientName, getFreedSlotAlertsEnabled } from '@/lib/clients';
import { CLIENT_SESSION_COOKIE, verifyClientSessionToken } from '@/lib/clientSession';

const sectionCardClassName = 'mt-8 rounded-2xl border border-hairline bg-surface p-5';
const sectionTitleClassName = 'font-heading text-lg text-ink';

// Stessa riverifica di app/account/page.tsx: il middleware ha gia'
// bloccato le richieste senza sessione prima di arrivare qui.
export default async function ProfiloPage() {
  const token = cookies().get(CLIENT_SESSION_COOKIE)?.value;
  const session = token ? await verifyClientSessionToken(token) : null;

  if (!session) {
    redirect('/account/login');
  }

  const [name, email, freedSlotAlertsEnabled] = await Promise.all([
    getClientName(session.phone),
    getClientEmail(session.phone),
    getFreedSlotAlertsEnabled(session.phone),
  ]);

  return (
    <AccountShell>
      <main className="mx-auto max-w-sm p-6">
        <header>
          <h1 className="font-heading text-2xl text-ink">Il tuo account</h1>
        </header>

        {/* Ogni sezione e' una card a se' con un titolo bianco (stesso stile
            di FreedSlotAlertCard, "Si libera un posto?"): su richiesta del
            professionista, con le sole etichette grigie piccole di prima il
            profilo sembrava un unico blocco indistinto. */}
        <section className={sectionCardClassName}>
          <h2 className={sectionTitleClassName}>I tuoi dati</h2>
          <div className="mt-3 space-y-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink/50">Nome</p>
              <p className="mt-0.5 text-sm text-ink">{name ?? 'Non impostato'}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink/50">Telefono</p>
              <p className="mt-0.5 text-sm text-ink">+{session.phone}</p>
            </div>
          </div>
        </section>

        <section className={sectionCardClassName}>
          <h2 className={sectionTitleClassName}>Email di recupero</h2>
          <p className="mt-1 text-sm text-ink/60">
            {email
              ? 'Usata per reimpostare la password se la dimentichi.'
              : "Aggiungila per poter recuperare la password se la dimentichi: senza, non c'è modo di reimpostarla da solo."}
          </p>
          <div className="mt-3">
            <EmailSettingsForm initialEmail={email} />
          </div>
        </section>

        <section className={sectionCardClassName}>
          <h2 className={sectionTitleClassName}>Notifiche</h2>
          <p className="mt-1 text-sm text-ink/60">
            Ricevi un promemoria push il giorno prima e un'ora prima del tuo
            appuntamento.
          </p>
          <div className="mt-3">
            <PushNotificationToggle
              subscribeAction={subscribeClientToPushAction}
              unsubscribeAction={unsubscribeClientFromPushAction}
            />
          </div>
        </section>

        {/* Spostata qui dalla Home su richiesta del professionista: accanto
            ai promemoria, dove vivono le altre scelte sulle notifiche.
            Stessa iscrizione push dell'interruttore sopra, preferenza
            "coda" separata (clients.freed_slot_alerts). */}
        <FreedSlotAlertCard
          subscribeAction={subscribeClientToPushAction}
          unsubscribeAction={unsubscribeClientFromPushAction}
          setAlertsAction={setFreedSlotAlertsAction}
          initialAlertsEnabled={freedSlotAlertsEnabled}
        />

        <section className="mt-8">
          <form action={logoutClientAction}>
            <button
              type="submit"
              className="flex w-full items-center gap-2.5 rounded-lg border border-hairline px-4 py-3 text-sm font-medium text-ink/80 transition-colors hover:bg-hairline/40"
            >
              <LogOut className="h-4 w-4 flex-shrink-0" />
              Esci
            </button>
          </form>
        </section>

        <section className="mt-8 border-t border-hairline pt-6">
          <DeleteAccountButton />
        </section>
      </main>
    </AccountShell>
  );
}
