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
// TEMPORANEO (rimuovere appena rigenerato il refresh token OAuth di
// Google Calendar, incidente del 25/08/2026): il refresh token e'
// scaduto perche' il progetto OAuth su Google Cloud e' ancora in
// modalita' "Testing", che Google forza a scadere dopo 7 giorni
// indipendentemente dall'uso. Il professionista deve poter completare
// da solo, sul proprio telefono, il flusso /api/google/auth ->
// consenso Google -> /api/google/callback (che mostra il nuovo
// refresh_token a schermo) senza avere accesso alla dashboard admin.
// Nessun dato sensibile nostro viene esposto da queste due route in se':
// /api/google/auth si limita a rimandare a un URL di consenso Google
// legittimo, /api/google/callback scambia un "code" a uso unico emesso
// da Google specificamente per l'account che ha appena consentito.
const TEMP_GOOGLE_REAUTH_PATHS = ['/api/google/auth', '/api/google/callback'];

const PUBLIC_PATHS = [
  ...TEMP_GOOGLE_REAUTH_PATHS,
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
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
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
const CLIENT_PUBLIC_PATHS = ['/account/login', '/account/registrati', '/account/manifest.webmanifest'];
// Sottoinsieme di CLIENT_PUBLIC_PATHS da cui rimandare via un cliente
// GIA' loggato (login/registrati non hanno senso per chi ha gia' una
// sessione). Il manifest resta deliberatamente escluso: bug reale
// riprodotto e corretto qui — prima, un cliente autenticato che provava
// a installare la PWA dalla propria dashboard vedeva la richiesta del
// manifest rediretta a /account (HTML, non il JSON del manifest),
// perche' /account/manifest.webmanifest era incluso anche in questa
// regola. Il caso piu' comune (un cliente gia' loggato che prova a
// installare) e' esattamente quello che questa svista rompeva.
const CLIENT_AUTHENTICATED_REDIRECT_PATHS = ['/account/login', '/account/registrati'];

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
  // a farsi passare per autenticati.
  const {
    data: { user },
  } = await supabase.auth.getUser();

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
