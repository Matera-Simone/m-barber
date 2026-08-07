'use client';

import { useEffect } from 'react';

/**
 * Next.js (14.2.5) collega sempre e solo il manifest della root
 * (app/manifest.ts, quello della dashboard admin) tramite <link
 * rel="manifest">, anche quando un segmento annidato dichiara un
 * manifest diverso nella sua metadata — verificato empiricamente, non
 * risolvibile lato server con l'API Metadata (stesso limite gia'
 * riscontrato e corretto per /chat). Corretto qui, lato client:
 * puntiamo il tag esistente al manifest dedicato a /account prima che
 * il browser possa proporne l'installazione — montato una sola volta
 * nel layout di /account, cosi' vale per login/registrati/dashboard/
 * prenota senza ripetere l'effetto in ciascuna pagina.
 */
export default function AccountManifestLink() {
  useEffect(() => {
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'manifest';
      document.head.appendChild(link);
    }
    link.href = '/account/manifest.webmanifest';
  }, []);

  return null;
}
