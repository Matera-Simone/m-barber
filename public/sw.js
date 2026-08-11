// Service worker minimale, solo per le notifiche push al professionista:
// nessuna cache qui, deliberatamente — la dashboard mostra stato in
// tempo reale (WhatsApp collegato, prenotazioni), una cache offline
// rischierebbe di mostrare dati vecchi (stesso motivo per cui il
// manifest PWA di questo progetto non ne ha mai avuta una).
//
// Bug reale segnalato dal telefono: senza NESSUN handler "fetch" (anche
// vuoto), Chrome su Android non considera il sito una PWA installabile
// e offre solo "Aggiungi scorciatoia" (un bookmark che apre il sito
// dentro la UI del browser) invece di "Installa app" — a prescindere
// dal manifest, che era gia' corretto. Questo handler non chiama mai
// event.respondWith(): il browser gestisce ogni richiesta esattamente
// come farebbe senza service worker, nessuna cache introdotta.
self.addEventListener('fetch', () => {});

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
