// Cache reale, ma deliberatamente ristretta: la dashboard e l'area
// cliente mostrano stato in tempo reale (WhatsApp collegato,
// prenotazioni, disponibilita') — cachare una pagina o una risposta API
// rischierebbe di mostrare dati vecchi, peggio che non avere l'app
// offline. Per questo la cache qui riguarda SOLO due categorie sicure:
// (1) gli asset statici di Next.js sotto /_next/static/, il cui percorso
// contiene un hash del contenuto (immutabili per costruzione: un nuovo
// deploy genera percorsi nuovi, mai lo stesso percorso con contenuto
// diverso, quindi cache-first non puo' mai servire qualcosa di
// obsoleto); (2) una pagina offline statica precaricata, mostrata SOLO
// quando la rete non risponde a una navigazione — mai una copia vecchia
// della pagina vera.
const CACHE_VERSION = 'v1';
const STATIC_CACHE = `static-${CACHE_VERSION}`;
const PRECACHE_URLS = ['/offline.html', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_URLS)));
});

// Cancella le cache di versioni precedenti (es. dopo un cambio di
// CACHE_VERSION in un deploy futuro): senza questo, ogni deploy
// lascerebbe la cache vecchia inutilizzata per sempre.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== STATIC_CACHE).map((key) => caches.delete(key))))
  );
});

function isImmutableStaticAsset(url) {
  return url.pathname.startsWith('/_next/static/');
}

// Bug reale segnalato dal telefono (vedi git blame): senza NESSUN
// handler "fetch" (anche vuoto), Chrome su Android non considera il
// sito una PWA installabile e offre solo "Aggiungi scorciatoia" invece
// di "Installa app" — a prescindere dal manifest, che era gia' corretto.
// Restava vero anche prima di questa cache reale; resta vero ora.
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Le navigazioni (le pagine vere e proprie, incluse dashboard e area
  // cliente) vanno sempre in rete: mai servite dalla cache. Solo se la
  // rete non risponde affatto (offline) mostriamo la pagina statica
  // precaricata, invece dell'errore di sistema del browser.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
    return;
  }

  if (isImmutableStaticAsset(new URL(request.url))) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          caches.open(STATIC_CACHE).then((cache) => cache.put(request, response.clone()));
          return response;
        });
      })
    );
    return;
  }

  // Tutto il resto (chiamate API, webhook, immagini dei servizi non
  // hashate) non viene intercettato: nessun event.respondWith() qui, il
  // browser gestisce la richiesta esattamente come senza service
  // worker — stesso comportamento di prima di questa modifica.
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'AI Receptionist', body: event.data.text() };
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'AI Receptionist', {
      body: payload.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: payload.url || '/' },
    })
  );
});

// Un tocco sulla notifica porta alla dashboard (o alla url indicata),
// riusando una finestra dell'app gia' aperta se ce n'e' una invece di
// aprirne sempre una nuova.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url.includes(targetUrl) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
