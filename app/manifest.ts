import type { MetadataRoute } from 'next';

// Route handler nativo di Next.js: servito automaticamente a
// /manifest.webmanifest. Solo per l'installabilita' (icona sulla home) —
// niente service worker, niente cache offline. La dashboard mostra stato
// in tempo reale (WhatsApp collegato, prenotazioni): una cache qui
// rischierebbe di mostrare dati vecchi, lo stesso tipo di bug gia'
// corretto altrove con force-dynamic.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'AI Receptionist — Configurazione',
    short_name: 'Receptionist',
    start_url: '/',
    display: 'standalone',
    background_color: '#15181B',
    theme_color: '#15181B',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
