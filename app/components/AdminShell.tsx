'use client';

import { Menu } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import AdminReportWidget from './AdminReportWidget';
import AdminSidebar from './AdminSidebar';

/**
 * Guscio condiviso tra Home (/) e Impostazioni: barra in alto con
 * l'apertura del drawer, il drawer stesso, e l'overlay del resoconto —
 * stesso pattern di AccountShell nell'area cliente. Sostituisce la tab
 * bar (DashboardNav) che stava dentro ciascuna pagina.
 */
export default function AdminShell({ children }: { children: ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);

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

      <AdminSidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onOpenReport={() => {
          setIsReportOpen(true);
          setIsSidebarOpen(false);
        }}
      />
      <AdminReportWidget isOpen={isReportOpen} onClose={() => setIsReportOpen(false)} />
    </div>
  );
}
