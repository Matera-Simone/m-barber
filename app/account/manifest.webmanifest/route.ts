import { NextResponse } from 'next/server';

// Manifest dedicato all'area cliente (/account), separato da quello
// della dashboard admin (app/manifest.webmanifest/route.ts, start_url
// "/"): un cliente che installa una qualunque pagina sotto /account da
// home screen (login, registrazione, dashboard, prenotazione) deve
// riaprire /account, non la dashboard del professionista — bug reale
// confermato dal vivo (due volte, per due cause diverse): la prima
// senza questo manifest (icona installata che apriva "/", rediretta dal
// middleware al login del professionista); la seconda perche' Safari su
// iPhone leggeva comunque il manifest della root al momento
// dell'installazione — vedi il commento in app/account/layout.tsx.
//
// Route handler invece della convenzione speciale manifest.ts di
// Next.js (che si applica solo alla directory app radice, e comunque
// impedirebbe a qualunque layout figlio di sovrascrivere il proprio
// <link rel="manifest">): qui serve un secondo manifest, distinto, per
// un intero sotto-albero di pagine.
export function GET() {
  return NextResponse.json(
    {
      name: 'M-Barber App',
      short_name: 'M-Barber App',
      description:
        'Prenota il tuo appuntamento al salone M-Barber in pochi tocchi, direttamente dal telefono.',
      // "/account/login" (pubblica), non "/account": senza sessione
      // cliente il middleware reindirizza "/account" a "/account/login" con
      // un 307 — stesso bug gia' corretto per il manifest admin
      // (app/manifest.webmanifest/route.ts): PWABuilder leggeva quel
      // redirect invece della pagina vera e non rilevava il service
      // worker. Un cliente gia' loggato che riapre l'app installata non se
      // ne accorge: /account/login lo rimanda a /account (vedi
      // middleware.ts, CLIENT_AUTHENTICATED_REDIRECT_PATHS). scope resta
      // "/account": /account/login e' comunque un suo sottopercorso.
      start_url: '/account/login',
      // id: identifica l'app installata indipendentemente da eventuali
      // cambi futuri di start_url (es. se un giorno cambiasse ancora per un
      // altro bug di redirect come questo) - senza, il browser ne deduce
      // uno dallo start_url attuale, e un cambio successivo farebbe
      // trattare l'app gia' installata come una nuova installazione.
      id: '/account',
      scope: '/account',
      display: 'standalone',
      orientation: 'portrait',
      categories: ['business', 'lifestyle'],
      // Bianco, non il colore reale dell'app (#15181B): vedi lo stesso
      // commento in app/manifest.webmanifest/route.ts.
      background_color: '#FFFFFF',
      theme_color: '#15181B',
      // "any" (trasparente) resta per i contesti che sanno gestirla da
      // soli; "maskable" e' l'icona reale usata per l'icona home/splash
      // adattiva Android — deve avere per forza uno sfondo pieno: un logo
      // nero su un'icona trasparente diventerebbe invisibile su uno sfondo
      // di sistema scuro (bug reale segnalato dal telefono). Sfondo bianco
      // puro (#FFFFFF), lo stesso identico valore di background_color qui
      // sopra: un bianco anche solo leggermente diverso (es. #FEFEFE)
      // aveva gia' causato una cucitura visibile nello splash nativo in un
      // ciclo precedente di questo progetto.
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/icon-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
        { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
      // form_factor "narrow" per tutti: sono screenshot reali del flusso
      // mobile (schermate della prenotazione), mai adattati a desktop.
      screenshots: [
        {
          src: '/screenshots/scelta-servizio.png',
          sizes: '985x2048',
          type: 'image/png',
          form_factor: 'narrow',
        },
        {
          src: '/screenshots/selezione-orario.png',
          sizes: '1011x2048',
          type: 'image/png',
          form_factor: 'narrow',
        },
        {
          src: '/screenshots/riepilogo-prenotazione.png',
          sizes: '1001x2048',
          type: 'image/png',
          form_factor: 'narrow',
        },
        {
          src: '/screenshots/conferma.png',
          sizes: '1007x2048',
          type: 'image/png',
          form_factor: 'narrow',
        },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json' } }
  );
}
