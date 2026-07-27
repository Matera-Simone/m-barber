import { listConfirmedAppointments } from '@/lib/appointments';
import { getBusiness } from '@/lib/businesses';
import { listServices } from '@/lib/services';
import { getSystemStatus } from '@/lib/systemStatus';
import AppointmentsTable from './components/AppointmentsTable';
import AssistantSettingsForm from './components/AssistantSettingsForm';
import AvailabilityForm from './components/AvailabilityForm';
import ServicesSection from './components/ServicesSection';
import StatusBanner from './components/StatusBanner';

// I dati cambiano anche da fuori questa pagina (prenotazioni create via
// WhatsApp, non solo dalle Server Actions qui sopra): una versione
// statica generata in build mostrerebbe uno snapshot vecchio finche' non
// scatta una revalidazione esplicita. Sempre dinamica, dati sempre freschi.
export const dynamic = 'force-dynamic';

const SECTION_CLASSNAME =
  'rounded-2xl border border-hairline bg-white p-6 shadow-[0_1px_2px_rgba(31,35,40,0.04),0_10px_28px_-8px_rgba(31,35,40,0.14)] sm:p-8';

export default async function Home() {
  const business = await getBusiness();

  if (!business) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <p className="text-sm text-brick">
          Non riesco a caricare la configurazione del salone da Supabase. Controlla la
          connessione e riprova.
        </p>
      </main>
    );
  }

  const [services, appointments, status] = await Promise.all([
    listServices(business.id),
    listConfirmedAppointments(business.id),
    getSystemStatus(),
  ]);

  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6 sm:p-10">
      <header>
        <h1 className="font-heading text-2xl text-ink">Configurazione del salone</h1>
        <p className="mt-1 text-sm text-ink/60">
          Queste impostazioni guidano l&apos;assistente virtuale su WhatsApp. Il calendario
          resta quello di Google Calendar: qui non si prenota, si configura.
        </p>
      </header>

      <section
        aria-labelledby="status-heading"
        className={SECTION_CLASSNAME}
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-ink/50">Stato</p>
        <h2 id="status-heading" className="mt-1 font-heading text-xl text-ink">
          Sta funzionando?
        </h2>
        <div className="mt-6">
          <StatusBanner status={status} timezone={business.timezone} />
        </div>
      </section>

      <section
        aria-labelledby="availability-heading"
        className={SECTION_CLASSNAME}
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-ink/50">Orari</p>
        <h2 id="availability-heading" className="mt-1 font-heading text-xl text-ink">
          Quando sono disponibile
        </h2>
        <div className="mt-6">
          <AvailabilityForm business={business} />
        </div>
      </section>

      <section
        aria-labelledby="services-heading"
        className={SECTION_CLASSNAME}
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-ink/50">Catalogo</p>
        <h2 id="services-heading" className="mt-1 font-heading text-xl text-ink">
          Cosa vendo
        </h2>
        <div className="mt-6">
          <ServicesSection services={services} />
        </div>
      </section>

      <section
        aria-labelledby="assistant-heading"
        className={SECTION_CLASSNAME}
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-ink/50">Assistente</p>
        <h2 id="assistant-heading" className="mt-1 font-heading text-xl text-ink">
          Come si comporta il mio assistente
        </h2>
        <div className="mt-6">
          <AssistantSettingsForm business={business} />
        </div>
      </section>

      <section
        aria-labelledby="appointments-heading"
        className={SECTION_CLASSNAME}
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-ink/50">Agenda</p>
        <h2 id="appointments-heading" className="mt-1 font-heading text-xl text-ink">
          Prossimi appuntamenti
        </h2>
        <div className="mt-6">
          <AppointmentsTable appointments={appointments} timezone={business.timezone} />
        </div>
      </section>
    </main>
  );
}
