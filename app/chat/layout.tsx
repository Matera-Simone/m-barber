import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// app/chat/page.tsx e' un Client Component ('use client'): l'export
// metadata non e' supportato li', deve vivere in un Server Component —
// da qui questo layout dedicato, invece di aggiungerlo direttamente
// alla pagina.
//
// Niente campo "manifest" qui: verificato empiricamente (Next.js
// 14.2.5) che una volta che la root ha un app/manifest.ts (convenzione
// di file, supportata solo li' — un manifest.ts annidato in app/chat/
// risulta 404), nessun campo "manifest" esplicito in un layout figlio
// riesce a sovrascrivere il <link rel="manifest"> risultante: resta
// sempre quello della root, silenziosamente. Il manifest dedicato a
// /chat (app/chat/manifest.webmanifest/route.ts) viene quindi collegato
// via DOM lato client in page.tsx, non da qui.
export const metadata: Metadata = {
  title: 'Prenota il tuo appuntamento',
};

export default function ChatLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
