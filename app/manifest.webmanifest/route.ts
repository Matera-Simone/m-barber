import { NextResponse } from 'next/server';

// Route handler esplicito (non la convenzione speciale app/manifest.ts):
// quella convenzione, verificato empiricamente, si comporta come un
// singolo manifest globale che nessun campo "manifest" nei layout figli
// riesce a sovrascrivere — bug reale corretto qui, vedi app/layout.tsx.
export function GET() {
  return NextResponse.json(
    {
      name: 'AI Receptionist — Configurazione',
      short_name: 'Receptionist',
      start_url: '/',
      display: 'standalone',
      // Bianco (non #15181B, il colore reale dell'app): questo campo
      // colora solo lo splash screen nativo mostrato all'avvio, prima che
      // il nostro SplashScreen in-app prenda il controllo — deve
      // combinare con quello, non con lo sfondo scuro dell'app che si
      // vede DOPO lo splash. theme_color resta scuro apposta: quello
      // colora la UI del sistema MENTRE si usa l'app, che e' scura.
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
