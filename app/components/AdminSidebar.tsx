'use client';

import { Home, LogOut, MessageCircle, Settings } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOutAction } from '@/app/login/actions';

interface AdminSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenReport: () => void;
}

const NAV_ITEMS = [
  { href: '/', label: 'Home', Icon: Home },
  { href: '/impostazioni', label: 'Impostazioni', Icon: Settings },
];

/**
 * Drawer overlay per la dashboard admin, stesso pattern di
 * AccountSidebar (mai una sidebar fissa, mai una tab bar): scorre da
 * sinistra sopra il contenuto, con uno scrim scuro dietro. Sostituisce
 * DashboardNav (tab bar in cima alla pagina) — stesso Esci, stessi due
 * percorsi, solo la presentazione cambia. La voce "Resoconto" apre
 * AdminReportWidget (overlay separato, gestito da AdminShell) invece di
 * navigare: stesso pattern di "Prenota tramite chat" gia' usato in
 * AccountSidebar per ChatWidget.
 */
export default function AdminSidebar({ isOpen, onClose, onOpenReport }: AdminSidebarProps) {
  const pathname = usePathname();

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden="true"
        className={`fixed inset-0 z-40 bg-black/70 transition-opacity ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      <aside
        aria-hidden={!isOpen}
        className={`fixed inset-y-0 left-0 z-50 w-[270px] transform border-r border-hairline bg-surface transition-transform duration-200 ease-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <nav className="flex h-full flex-col p-4">
          <div className="flex-1 space-y-1">
            {NAV_ITEMS.map(({ href, label, Icon }) => {
              const isActive = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={onClose}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-3 text-sm font-medium transition-colors ${
                    isActive ? 'bg-rust/15 text-rust' : 'text-ink/80 hover:bg-hairline/40'
                  }`}
                >
                  <Icon className="h-4 w-4 flex-shrink-0" />
                  {label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={onOpenReport}
              className="flex w-full items-center gap-2.5 rounded-lg bg-moss/15 px-3 py-3 text-left text-sm font-medium text-moss transition-colors hover:bg-moss/25"
            >
              <MessageCircle className="h-4 w-4 flex-shrink-0" />
              Resoconto
            </button>
          </div>

          <div className="border-t border-hairline pt-4">
            <form action={signOutAction}>
              <button
                type="submit"
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-3 text-left text-sm font-medium text-ink/70 transition-colors hover:bg-hairline/40"
              >
                <LogOut className="h-4 w-4 flex-shrink-0" />
                Esci
              </button>
            </form>
          </div>
        </nav>
      </aside>
    </>
  );
}
