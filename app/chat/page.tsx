'use client';

import { useEffect } from 'react';
import ChatPanel from '@/app/components/ChatPanel';

export default function ChatPage() {
  // Next.js (14.2.5) collega sempre e solo il manifest della root
  // (app/manifest.ts, quello della dashboard) tramite <link
  // rel="manifest">, anche quando questo segmento dichiara un manifest
  // diverso nella sua metadata — verificato empiricamente, non risolvibile
  // lato server con l'API Metadata. Corretto qui, lato client: puntiamo
  // il tag esistente al manifest dedicato a /chat prima che il browser
  // possa proporne l'installazione. Specifico di essere una pagina a se'
  // stante (installabile da home screen): non appartiene a ChatPanel, che
  // e' riusato anche nell'overlay del floating action button.
  useEffect(() => {
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'manifest';
      document.head.appendChild(link);
    }
    link.href = '/chat/manifest.webmanifest';
  }, []);

  return (
    <main className="mx-auto h-dvh max-w-sm">
      <ChatPanel />
    </main>
  );
}
