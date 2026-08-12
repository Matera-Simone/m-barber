import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// app/chat/page.tsx e' un Client Component ('use client'): l'export
// metadata non e' supportato li', deve vivere in un Server Component —
// da qui questo layout dedicato, invece di aggiungerlo direttamente
// alla pagina.
//
// Bug reale corretto: con la root su app/manifest.ts (la convenzione
// speciale di file di Next.js), nessun campo "manifest" esplicito in un
// layout figlio riusciva a sovrascrivere il <link rel="manifest">
// risultante — restava sempre quello della root, silenziosamente
// (verificato empiricamente, Next.js 14.2.5). Confermato dal vivo su
// iPhone: Safari legge il manifest dalla pagina servita al primo
// caricamento, non da uno scambiato via DOM lato client subito dopo —
// un cliente che installava da /account finiva sempre sul login del
// professionista, perche' quel manifest (start_url "/") era l'unico che
// Safari vedeva in tempo. Sostituita la convenzione file con un route
// handler esplicito (app/manifest.webmanifest/route.ts): senza quella
// convenzione speciale, il campo "manifest" qui sotto viene rispettato
// normalmente, gia' nell'HTML servito dal server — nessun DOM lato
// client necessario.
export const metadata: Metadata = {
  title: 'Prenota il tuo appuntamento',
  manifest: '/chat/manifest.webmanifest',
  // Sovrascrive interamente (non un merge parziale) l'appleWebApp della
  // root: senza questo, l'icona installata su iPhone da /chat avrebbe
  // l'etichetta "Receptionist" (quella della dashboard admin) sotto
  // un'icona comunque identica — le tre PWA sarebbero indistinguibili
  // sulla home screen di iOS.
  appleWebApp: {
    capable: true,
    title: 'Prenota',
    statusBarStyle: 'default',
  },
};

export default function ChatLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
