import type { ReactNode } from 'react';
import AccountBottomNav from './AccountBottomNav';

/**
 * Guscio condiviso tra la dashboard (/account), il flow di prenotazione
 * (/account/prenota) e il profilo (/account/profilo): solo la bottom nav
 * fissa — un solo posto dove vive, cosi' resta coerente ovunque venga
 * montata. Il drawer che c'era qui prima (hamburger in alto + sidebar) e'
 * stato rimosso: con Home, Prenota e Profilo gia' tutti raggiungibili
 * dalla bottom nav, era una seconda navigazione ridondante. "Esci" (che
 * viveva solo nel drawer) si trova ora nella pagina Profilo. Nessuno
 * stato client-side rimasto qui: puo' restare un Server Component, e'
 * AccountBottomNav (che usa usePathname) ad essere client, non questo.
 */
export default function AccountShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex-1">{children}</div>
      <AccountBottomNav />
    </div>
  );
}
