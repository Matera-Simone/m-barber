'use client';

import { Menu } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import AccountSidebar from './AccountSidebar';

/**
 * Guscio condiviso tra la dashboard (/account) e il flow di prenotazione
 * (/account/prenota): barra in alto con l'apertura del drawer e il drawer
 * stesso — un solo posto dove vive questo stato, cosi' resta coerente
 * ovunque venga montato.
 */
export default function AccountShell({ children }: { children: ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col">
      <div className="sticky top-0 z-30 flex h-14 flex-shrink-0 items-center border-b border-hairline bg-paper px-4">
        <button
          type="button"
          onClick={() => setIsSidebarOpen(true)}
          aria-label="Apri il menu"
          className="flex h-11 w-11 items-center justify-center rounded-lg text-ink transition-colors hover:bg-hairline/40"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1">{children}</div>

      <AccountSidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />
    </div>
  );
}
