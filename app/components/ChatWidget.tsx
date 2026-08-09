'use client';

import { MessageCircle, X } from 'lucide-react';
import ChatPanel from './ChatPanel';

interface ChatWidgetProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Overlay che mostra la chat (stesso motore, stesso ChatPanel di /chat)
 * sopra la schermata corrente, senza uscirne. Componente controllato: non
 * ha piu' un floating action button proprio ne' uno stato interno — lo
 * stato open/close vive in AccountShell, che lo condivide con la voce
 * "Prenota tramite chat" della sidebar. Un solo ingresso alla chat, non
 * due (prima esisteva anche un FAB indipendente in BookingFlow, rimosso).
 */
export default function ChatWidget({ isOpen, onClose }: ChatWidgetProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-x-4 bottom-6 top-20 z-40 flex flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:h-[32rem] sm:w-96">
      <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
        <span className="flex items-center gap-2 font-heading text-sm text-ink">
          <MessageCircle className="h-4 w-4 text-moss" />
          Assistente
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Chiudi la chat"
          className="flex h-10 w-10 items-center justify-center rounded-full text-ink/60 transition-colors hover:bg-hairline/40 hover:text-ink"
        >
          <X className="h-[18px] w-[18px]" />
        </button>
      </div>
      <div className="flex-1 overflow-hidden">
        <ChatPanel />
      </div>
    </div>
  );
}
