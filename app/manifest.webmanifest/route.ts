import { NextResponse } from 'next/server';

// Route handler esplicito (non la convenzione speciale app/manifest.ts):
// quella convenzione, verificato empiricamente, si comporta come un
// singolo manifest globale che nessun campo "manifest" nei layout figli
// riesce a sovrascrivere — bug reale corretto qui, vedi app/layout.tsx.
export function GET() {
  return NextResponse.json(
    {
      name: 'M-Barber App',
      short_name: 'M-Barber App',
      // "/login" (pubblica), non "/": la root richiede una sessione admin
      // e senza sessione il middleware la reindirizza a /login con un 307 —
      // PWABuilder (e qualunque crawler che non segue la navigazione come
      // un browser reale) leggeva quel redirect invece della pagina vera e
      // non rilevava il service worker. Un professionista gia' loggato che
      // riapre l'app installata non se ne accorge: /login stesso lo
      // rimanda a "/" (vedi middleware.ts, redirect gia' esistente per chi
      // e' autenticato). scope esplicito a "/" perche' l'app installata
      // deve restare libera di navigare oltre /login (dashboard,
      // impostazioni), non solo dentro quella singola pagina.
      start_url: '/login',
      scope: '/',
      display: 'standalone',
      // Bianco (non #15181B, il colore reale dell'app): questo campo
      // colora solo lo splash screen nativo mostrato all'avvio, prima
      // che il nostro contenuto inizi a caricare — deve restare
      // consistente con quello, non con lo sfondo scuro dell'app che si
      // vede DOPO. theme_color resta scuro apposta: quello colora la UI
      // del sistema MENTRE si usa l'app, che e' scura.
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
