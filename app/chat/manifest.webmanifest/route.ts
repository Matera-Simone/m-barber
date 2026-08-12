import { NextResponse } from 'next/server';

// Manifest dedicato al canale cliente (/chat), separato da quello della
// dashboard (app/manifest.webmanifest/route.ts, start_url "/"): un
// cliente che installa questa pagina da home screen deve riaprire
// /chat, non la dashboard del professionista — da qui start_url e scope
// diversi, non un semplice alias dello stesso manifest.
//
// Route handler invece della convenzione speciale manifest.ts di
// Next.js (che si applica solo alla directory app radice, e comunque
// impedirebbe a qualunque layout figlio di sovrascrivere il proprio
// <link rel="manifest"> — vedi app/chat/layout.tsx): qui serve un
// secondo manifest, distinto, per un solo segmento annidato.
export function GET() {
  return NextResponse.json(
    {
      name: 'Prenota il tuo appuntamento',
      short_name: 'Prenota',
      start_url: '/chat',
      scope: '/chat',
      display: 'standalone',
      // Bianco, non il colore reale dell'app (#15181B): vedi lo stesso
      // commento in app/manifest.webmanifest/route.ts.
      background_color: '#FFFFFF',
      theme_color: '#15181B',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json' } }
  );
}
