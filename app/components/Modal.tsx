'use client';

import type { ReactNode } from 'react';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Guscio di modale condiviso — estratto dalla modale che viveva solo
 * dentro AvailabilityForm, ora riusato anche da ServicesSection: un solo
 * posto dove vive l'overlay/la struttura, invece di due copie che
 * potrebbero disallinearsi in stile. Bottom-sheet su mobile (scivola dal
 * basso, piu' comoda da raggiungere con il pollice di una modale
 * centrata), centrata da sm: in su — stessa scelta gia' vista altrove nel
 * progetto (es. AccountSidebar).
 */
export default function Modal({ title, onClose, children }: ModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div onClick={onClose} aria-hidden="true" className="absolute inset-0 bg-black/70" />
      <div className="relative max-h-[85vh] w-full overflow-y-auto rounded-t-2xl border border-hairline bg-surface p-5 sm:max-w-sm sm:rounded-xl">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-ink/60 transition-colors hover:bg-hairline/40 hover:text-ink active:bg-hairline/40"
          >
            ✕
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
