import Link from 'next/link';
import { signOutAction } from '@/app/login/actions';

const TABS: Array<{ href: string; label: string; key: 'home' | 'impostazioni' }> = [
  { href: '/', label: 'Home', key: 'home' },
  { href: '/impostazioni', label: 'Impostazioni', key: 'impostazioni' },
];

// current arriva come prop da ciascuna pagina invece di usare usePathname:
// resta un Server Component, senza bisogno di un client component solo per
// evidenziare il tab attivo. Il logout e' un form nativo (Server Action
// direttamente come action), stesso motivo: nessun JS client necessario.
export default function DashboardNav({ current }: { current: 'home' | 'impostazioni' }) {
  return (
    <nav className="flex items-center justify-between border-b border-hairline">
      <div className="flex gap-4">
        {TABS.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={tab.key === current ? 'page' : undefined}
            className={`-mb-px border-b-2 px-1 pb-3 text-sm font-medium transition-colors ${
              tab.key === current
                ? 'border-rust text-ink'
                : 'border-transparent text-ink/50 hover:text-ink'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>
      <form action={signOutAction} className="pb-3">
        <button type="submit" className="text-sm font-medium text-ink/50 hover:text-ink">
          Esci
        </button>
      </form>
    </nav>
  );
}
