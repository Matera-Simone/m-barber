import type { ReactNode } from 'react';
import AccountManifestLink from '@/app/components/AccountManifestLink';

// Copre login/registrati/dashboard/prenota con un solo montaggio dello
// scambio del link del manifest (vedi AccountManifestLink): un cliente
// puo' installare la PWA da qualunque di queste pagine, non solo dalla
// dashboard. Nessun'altra chrome qui — l'hamburger/sidebar restano solo
// nell'area autenticata (AccountShell, montato dalle singole pagine
// dashboard/prenota), login e registrati devono restare pagine semplici.
export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AccountManifestLink />
      {children}
    </>
  );
}
