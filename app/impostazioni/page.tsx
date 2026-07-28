import { getBusiness } from '@/lib/businesses';
import { listServices } from '@/lib/services';
import AssistantSettingsForm from '../components/AssistantSettingsForm';
import AvailabilityForm from '../components/AvailabilityForm';
import BusinessLoadError from '../components/BusinessLoadError';
import DashboardNav from '../components/DashboardNav';
import ServicesSection from '../components/ServicesSection';

export const dynamic = 'force-dynamic';

const SECTION_CLASSNAME =
  'rounded-2xl border border-hairline bg-white p-6 shadow-[0_1px_2px_rgba(31,35,40,0.04),0_10px_28px_-8px_rgba(31,35,40,0.14)] sm:p-8';

export default async function Impostazioni() {
  const business = await getBusiness();

  if (!business) {
    return <BusinessLoadError />;
  }

  const services = await listServices(business.id);

  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6 sm:p-10">
      <header className="space-y-4">
        <div>
          <h1 className="font-heading text-2xl text-ink">Configurazione del salone</h1>
          <p className="mt-1 text-sm text-ink/60">
            Queste impostazioni guidano l&apos;assistente virtuale su WhatsApp. Il calendario
            resta quello di Google Calendar: qui non si prenota, si configura.
          </p>
        </div>
        <DashboardNav current="impostazioni" />
      </header>

      <section aria-labelledby="availability-heading" className={SECTION_CLASSNAME}>
        <p className="text-xs font-semibold uppercase tracking-widest text-ink/50">Orari</p>
        <h2 id="availability-heading" className="mt-1 font-heading text-xl text-ink">
          Quando sono disponibile
        </h2>
        <div className="mt-6">
          <AvailabilityForm business={business} />
        </div>
      </section>

      <section aria-labelledby="services-heading" className={SECTION_CLASSNAME}>
        <p className="text-xs font-semibold uppercase tracking-widest text-ink/50">Catalogo</p>
        <h2 id="services-heading" className="mt-1 font-heading text-xl text-ink">
          Cosa vendo
        </h2>
        <div className="mt-6">
          <ServicesSection services={services} />
        </div>
      </section>

      <section aria-labelledby="assistant-heading" className={SECTION_CLASSNAME}>
        <p className="text-xs font-semibold uppercase tracking-widest text-ink/50">Assistente</p>
        <h2 id="assistant-heading" className="mt-1 font-heading text-xl text-ink">
          Come si comporta il mio assistente
        </h2>
        <div className="mt-6">
          <AssistantSettingsForm business={business} />
        </div>
      </section>
    </main>
  );
}
