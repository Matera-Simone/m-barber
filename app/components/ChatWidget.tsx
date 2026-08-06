'use client';

import { useState } from 'react';
import ChatPanel from './ChatPanel';

/**
 * Floating action button che apre la chat (stesso motore, stesso
 * ChatPanel di /chat) in un pannello sopra la schermata corrente, senza
 * uscirne — pensato per restare visibile durante il flow di prenotazione
 * a bottoni, dove uscire perderebbe il progresso (servizio/giorno/slot
 * scelti, stato solo in memoria del componente, non persistito).
 */
export default function ChatWidget() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      {isOpen && (
        <div className="fixed inset-x-4 bottom-24 top-16 z-40 flex flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-2xl sm:inset-x-auto sm:bottom-24 sm:right-6 sm:top-auto sm:h-[32rem] sm:w-96">
          <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
            <span className="font-heading text-sm text-ink">Assistente</span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Chiudi la chat"
              className="flex h-7 w-7 items-center justify-center rounded-full text-ink/60 transition-colors hover:bg-hairline/40 hover:text-ink"
            >
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                <path d="M5.28 4.22a.75.75 0 00-1.06 1.06L8.94 10l-4.72 4.72a.75.75 0 101.06 1.06L10 11.06l4.72 4.72a.75.75 0 101.06-1.06L11.06 10l4.72-4.72a.75.75 0 00-1.06-1.06L10 8.94 5.28 4.22z" />
              </svg>
            </button>
          </div>
          <div className="flex-1 overflow-hidden">
            <ChatPanel />
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-label={isOpen ? 'Chiudi la chat' : 'Apri la chat'}
        className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-rust text-white shadow-lg transition-transform hover:bg-rust-hover motion-safe:hover:scale-105"
      >
        {isOpen ? (
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-6 w-6">
            <path d="M5.28 4.22a.75.75 0 00-1.06 1.06L8.94 10l-4.72 4.72a.75.75 0 101.06 1.06L10 11.06l4.72 4.72a.75.75 0 101.06-1.06L11.06 10l4.72-4.72a.75.75 0 00-1.06-1.06L10 8.94 5.28 4.22z" />
          </svg>
        ) : (
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-6 w-6">
            <path
              fillRule="evenodd"
              d="M2 5.5A2.5 2.5 0 014.5 3h11A2.5 2.5 0 0118 5.5v6a2.5 2.5 0 01-2.5 2.5H11l-3.6 2.7a.75.75 0 01-1.2-.6V14H4.5A2.5 2.5 0 012 11.5v-6z"
              clipRule="evenodd"
            />
          </svg>
        )}
      </button>
    </>
  );
}
