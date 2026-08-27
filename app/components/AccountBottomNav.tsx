'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { ACCOUNT_NAV_ITEMS } from './accountNavItems';

/**
 * Barra di navigazione inferiore fissa, pensata per una PWA mobile-first:
 * stesse tre voci del drawer (ACCOUNT_NAV_ITEMS), mai una seconda lista
 * scollegata. Il drawer resta com'era (contiene anche "Esci", che qui non
 * ha posto) invece di essere rimosso: e' un accesso aggiuntivo, non in
 * conflitto con questo.
 */
export default function AccountBottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navigazione principale"
      className="sticky bottom-0 z-30 flex h-16 flex-shrink-0 items-stretch border-t border-hairline bg-paper/95 backdrop-blur"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {ACCOUNT_NAV_ITEMS.map(({ href, label, Icon }) => {
        const isActive = href === '/account' ? pathname === '/account' : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={isActive ? 'page' : undefined}
            className={`flex flex-1 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors active:scale-95 ${
              isActive ? 'text-rust' : 'text-ink/50 hover:text-ink/80'
            }`}
          >
            <Icon className="h-5 w-5" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
