'use client';

import { MessageCircle, X } from 'lucide-react';
import AdminReportChat from './AdminReportChat';

interface AdminReportWidgetProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Overlay che mostra il resoconto (AdminReportChat) sopra la pagina
 * corrente — stesso pattern gia' usato per ChatWidget nell'area cliente
 * (rimosso da li', riusato qui): componente controllato, lo stato
 * open/close vive in AdminShell e si apre dalla voce "Resoconto" della
 * sidebar, raggiungibile da qualunque pagina admin (Home o
 * Impostazioni), non piu' solo una sezione fissa in Home.
 */
export default function AdminReportWidget({ isOpen, onClose }: AdminReportWidgetProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-x-4 bottom-6 top-20 z-40 flex flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:h-[32rem] sm:w-96">
      <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
        <span className="flex items-center gap-2 font-heading text-sm text-ink">
          <MessageCircle className="h-4 w-4 text-moss" />
          Resoconto
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Chiudi il resoconto"
          className="flex h-10 w-10 items-center justify-center rounded-full text-ink/60 transition-colors hover:bg-hairline/40 hover:text-ink"
        >
          <X className="h-[18px] w-[18px]" />
        </button>
      </div>
      <div className="flex-1 overflow-hidden">
        <AdminReportChat />
      </div>
    </div>
  );
}
