'use client';

import { useEffect } from 'react';

// Nessuna UI: serve solo a garantire una registrazione attiva del
// service worker su OGNI pagina. Prima di questo fix, /sw.js veniva
// registrato solo da PushNotificationToggle (dashboard admin, solo
// quando il professionista attiva le notifiche) — un cliente su /chat
// o /account non aveva mai nessuna registrazione. Bug reale segnalato
// dal telefono: senza un service worker registrato, Chrome su Android
// non considera il sito una PWA installabile e offre solo "Aggiungi
// scorciatoia" invece di "Installa app". register() e' idempotente:
// chiamarla di nuovo qui e in PushNotificationToggle non duplica nulla.
export default function RegisterServiceWorker() {
  useEffect(() => {
    if (typeof navigator.serviceWorker === 'undefined') return;
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);

  return null;
}
