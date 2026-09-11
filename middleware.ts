import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { CLIENT_SESSION_COOKIE, verifyClientSessionToken } from './lib/clientSession';

// Whitelist di percorsi raggiungibili senza login (principio 3 di
// CLAUDE.md: whitelist, non blacklist): tutto il resto della dashboard
// richiede una sessione valida. /api/whatsapp/webhook e' Meta che ci
// chiama, non puo' fare login — protetto gia' dal suo verify token, non
// dal login del professionista. /manifest.webmanifest e le icone devono
// restare raggiungibili anche da chi non ha ancora fatto login: e'
// il browser stesso a leggerli per proporre l'installazione della PWA,
// non il professionista autenticato. /services (immagini delle
// illustrazioni servizio) e' sotto lo stesso cancello per lo stesso
// motivo delle icone PWA: e' il browser stesso a richiederle come
// risorsa statica, non un professionista autenticato — e la sessione
// cliente (/account/*) e' comunque un cancello del tutto separato da
// questo (vedi sotto), quindi senza questa whitelist il caricamento
// fallirebbe anche per un cliente gia' loggato nell'area account. Bug
// reale trovato dal vivo: senza questa riga, la richiesta dell'immagine
// veniva rediretta a /login (redirect 307), non un 404.
//
// /chat e /api/webchat (canale pubblico via QR/link condiviso, separato
// dall'area cliente /account) sono stati rimossi: mai stati messi in
// circolazione, l'area cliente installabile resta solo /account.
// /offline.html e /sw.js: precaricati dal service worker all'installazione
// (cache.addAll) e servito quello statico quando la rete non risponde a una
// navigazione — senza questa riga, cache.addAll avrebbe cachato la risposta
// di redirect a /login invece della pagina offline vera.
// /.well-known/assetlinks.json: verifica Digital Asset Links richiesta da
// Google Play per il pacchetto TWA (collega l'app Android al dominio) — la
// legge un servizio automatico di Google, senza sessione e senza seguire
// redirect: senza questa riga sarebbe stata rediretta a /login come ogni
// altro percorso non pubblico.
// /screenshots (immagini elencate nel manifest /account per la scheda di
// installazione): stesso motivo di /services e delle icone, e' il
// browser/store a richiederle come risorsa statica, non un cliente
// autenticato.
// /privacy: informativa pubblica richiesta per la pubblicazione su
// Google Play — deve restare leggibile da chiunque abbia il link,
// incluso chi non ha mai fatto login (un cliente potenziale, il
// revisore dello store), non solo dal professionista o da un cliente
// gia' registrato.
// /api/cron/appointment-reminders, /api/cron/appointment-hour-reminder e
// /api/cron/waitlist-check: chiamati rispettivamente da Vercel Cron e da
// pg_cron/pg_net di Supabase, non da un professionista con sessione —
// protetti dal proprio controllo Authorization: Bearer CRON_SECRET (vedi i
// route handler), non dal login qui.
const PUBLIC_PATHS = [
  '/login',
  '/api/whatsapp/webhook',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/services',
  '/offline.html',
  '/privacy',
  '/sw.js',
  '/.well-known/assetlinks.json',
  '/screenshots',
  '/api/cron/appointment-reminders',
  '/api/cron/appointment-hour-reminder',
  '/api/cron/waitlist-check',
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

// Incidente reale del 28/08/2026: supabase.auth.getUser() e' rimasta
// appesa (rete lenta/instabile verso Supabase, non un bug nel nostro
// codice) fino al limite massimo di un Edge Middleware su Vercel (25s),
// facendo scattare un 504 MIDDLEWARE_INVOCATION_TIMEOUT — sito
// interamente irraggiungibile per il professionista, incluse le immagini
// dei servizi (/_next/image passa anch'essa da qui). Due mitigazioni,
// nessuna delle due elimina la dipendenza da Supabase per l'accesso
// autenticato vero e proprio, ma limitano il danno:
//
// 1. I percorsi qui sotto (tutti i PUBLIC_PATHS tranne /login) non hanno
//    mai bisogno di sapere chi e' l'utente — /login invece si', per il
//    redirect verso "/" quando gia' autenticato (vedi sotto) — quindi
//    saltano del tutto la chiamata a Supabase: un blip di rete non li
//    tocca piu'.
// 2. Per /login e per i percorsi protetti, dove la chiamata resta
//    necessaria, getUserWithTimeout impone un limite di 8 secondi (ben
//    sotto i 25s del kill duro di Vercel): se Supabase non risponde in
//    tempo, si procede come "non autenticato" — fallire verso il login
//    e' la scelta sicura, mai il contrario — invece di un 504 che spegne
//    l'intero sito.
const STATIC_PUBLIC_PATHS = PUBLIC_PATHS.filter((path) => path !== '/login');

function isStaticPublicPath(pathname: string): boolean {
  return STATIC_PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

const AUTH_CHECK_TIMEOUT_MS = 8000;

async function getUserWithTimeout(
  supabase: ReturnType<typeof createServerClient>,
  timeoutMs: number
) {
  // clearTimeout nel finally: senza, il timer resterebbe pianificato anche
  // quando getUser() risponde subito (il caso normale), un handle inutile
  // tenuto vivo fino allo scadere degli 8 secondi per ogni singola richiesta.
  let timeoutId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<{ data: { user: null } }>((resolve) => {
    timeoutId = setTimeout(() => resolve({ data: { user: null } }), timeoutMs);
  });
  try {
    return await Promise.race([supabase.auth.getUser(), timeout]);
  } finally {
    clearTimeout(timeoutId!);
  }
}

// Area cliente (/account): autenticazione minimale distinta (lib/clientSession.ts,
// cookie client_session), non Supabase Auth — deliberatamente non
// riusa/tocca nulla della sessione admin sotto. Un cliente loggato non
// deve mai poter soddisfare il controllo admin, e viceversa: i due rami
// restano completamente separati, cookie diversi, nessun controllo in
// comune.
const CLIENT_AREA_PREFIX = '/account';
// /account/manifest.webmanifest deve restare raggiungibile senza sessione
// per lo stesso motivo del manifest admin e delle icone PWA sopra: e' il
// browser stesso a leggerlo per proporre l'installazione, anche da
// /account/login prima che il cliente abbia mai fatto accesso. Bug reale
// corretto: senza questa riga, la richiesta del manifest veniva
// rediretta a /account/login (redirect, non un 404), impedendo
// l'installazione della PWA proprio da quella pagina.
const CLIENT_PUBLIC_PATHS = [
  '/account/login',
  '/account/registrati',
  '/account/recupera-password',
  '/account/manifest.webmanifest',
];
// Sottoinsieme di CLIENT_PUBLIC_PATHS da cui rimandare via un cliente
// GIA' loggato (login/registrati non hanno senso per chi ha gia' una
// sessione). Il manifest resta deliberatamente escluso: bug reale
// riprodotto e corretto qui — prima, un cliente autenticato che provava
// a installare la PWA dalla propria dashboard vedeva la richiesta del
// manifest rediretta a /account (HTML, non il JSON del manifest),
// perche' /account/manifest.webmanifest era incluso anche in questa
// regola. Il caso piu' comune (un cliente gia' loggato che prova a
// installare) e' esattamente quello che questa svista rompeva.
const CLIENT_AUTHENTICATED_REDIRECT_PATHS = [
  '/account/login',
  '/account/registrati',
  '/account/recupera-password',
];

function isClientAreaPath(pathname: string): boolean {
  return pathname === CLIENT_AREA_PREFIX || pathname.startsWith(`${CLIENT_AREA_PREFIX}/`);
}

function isClientPublicPath(pathname: string): boolean {
  return CLIENT_PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

function isClientAuthenticatedRedirectPath(pathname: string): boolean {
  return CLIENT_AUTHENTICATED_REDIRECT_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isClientAreaPath(pathname)) {
    const token = request.cookies.get(CLIENT_SESSION_COOKIE)?.value;
    const session = token ? await verifyClientSessionToken(token) : null;

    if (!session && !isClientPublicPath(pathname)) {
      return NextResponse.redirect(new URL('/account/login', request.url));
    }
    if (session && isClientAuthenticatedRedirectPath(pathname)) {
      return NextResponse.redirect(new URL('/account', request.url));
    }
    return NextResponse.next({ request });
  }

  if (isStaticPublicPath(pathname)) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getUser() (non getSession()) verifica il token con Supabase invece di
  // fidarsi del solo cookie locale: e' la chiamata che Supabase stessa
  // raccomanda in un middleware, dove un cookie manomesso non deve bastare
  // a farsi passare per autenticati. getUserWithTimeout (non la chiamata
  // diretta): vedi il commento sopra STATIC_PUBLIC_PATHS.
  const {
    data: { user },
  } = await getUserWithTimeout(supabase, AUTH_CHECK_TIMEOUT_MS);

  if (!user && !isPublicPath(request.nextUrl.pathname)) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  if (user && request.nextUrl.pathname === '/login') {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
