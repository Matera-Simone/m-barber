import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// Bug reale segnalato da un cliente su iPhone: installando la PWA da
// /account, l'icona apriva sempre il login del PROFESSIONISTA. Causa:
// con la root su app/manifest.ts (convenzione speciale di Next.js),
// questo campo veniva ignorato — il fix precedente (AccountManifestLink,
// uno scambio del <link rel="manifest"> via DOM subito dopo l'hydration)
// funzionava su Chrome/Android (che rivaluta l'installabilita' quando il
// link cambia) ma non su Safari, che legge il manifest dalla risposta
// HTML del primo caricamento — sempre quello (sbagliato) della root, mai
// arrivando a vedere lo scambio lato client. Sostituita la convenzione
// file con un route handler esplicito (vedi app/manifest.webmanifest/
// route.ts): senza quella convenzione, questo campo "manifest" viene
// rispettato normalmente, gia' nell'HTML servito dal server.
export const metadata: Metadata = {
  // title/description: senza questi, /account eredita quelli della root
  // (pensati per la dashboard admin) — bug reale segnalato dal vivo, un
  // link ad /account/registrati mostrava ancora "AI Receptionist" nella
  // sua anteprima (WhatsApp/Messaggi/social), il nome vecchio del
  // progetto prima del rebranding.
  title: 'M-Barber App',
  description: 'Prenota il tuo appuntamento da Marco Barber & Patch',
  manifest: '/account/manifest.webmanifest',
  // Stesso nome della dashboard admin (richiesta esplicita): qui non e'
  // per ereditarieta' dalla root, e' impostato di proposito anche qui —
  // se un domani i due nomi dovessero tornare a divergere, questo campo
  // e' gia' il punto giusto dove cambiarlo per /account.
  appleWebApp: {
    capable: true,
    title: 'M-Barber App',
    statusBarStyle: 'default',
  },
};

// Nessun'altra chrome qui — l'hamburger/sidebar restano solo
// nell'area autenticata (AccountShell, montato dalle singole pagine
// dashboard/prenota), login e registrati devono restare pagine semplici.
export default function AccountLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
