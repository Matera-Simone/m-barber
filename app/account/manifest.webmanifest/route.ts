import { NextResponse } from 'next/server';

// Manifest dedicato all'area cliente (/account), separato da quello
// della dashboard admin (app/manifest.ts, start_url "/"): un cliente che
// installa una qualunque pagina sotto /account da home screen (login,
// registrazione, dashboard, prenotazione) deve riaprire /account, non la
// dashboard del professionista — bug reale confermato dal vivo: senza
// questo manifest, l'icona installata apriva "/" e il middleware
// admin (correttamente, dal suo punto di vista) reindirizzava al login
// del PROFESSIONISTA, non a quello del cliente. Stesso motivo di scope
// diverso gia' applicato a /chat.
//
// Route handler invece della convenzione speciale manifest.ts di
// Next.js (che si applica alla directory app radice): qui serve un
// secondo manifest, distinto, per un intero sotto-albero di pagine.
export function GET() {
  return NextResponse.json(
    {
      name: 'Il tuo account',
      short_name: 'Account',
      start_url: '/account',
      scope: '/account',
      display: 'standalone',
      background_color: '#15181B',
      theme_color: '#15181B',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json' } }
  );
}
