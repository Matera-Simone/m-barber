'use client';

import { Menu } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import AccountSidebar from './AccountSidebar';
import ChatWidget from './ChatWidget';

/**
 * Guscio condiviso tra la dashboard (/account) e il flow di prenotazione
 * (/account/prenota): barra in alto con l'apertura del drawer, il drawer
 * stesso, e l'overlay della chat — un solo posto dove vive questo stato,
 * cosi' la voce "Prenota tramite chat" della sidebar e l'apertura/chiusura
 * restano coerenti ovunque venga montato, senza duplicare ne' il markup
 * ne' un secondo ingresso alla chat (vedi ChatWidget).
 */
export default function AccountShell({ children }: { children: ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);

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

      <AccountSidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onOpenChat={() => {
          setIsChatOpen(true);
          setIsSidebarOpen(false);
        }}
      />
      <ChatWidget isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
    </div>
  );
}
