'use client';

import { CalendarPlus } from 'lucide-react';
import { useEffect, useState } from 'react';

interface AddToCalendarButtonProps {
  icsHref: string;
  googleCalendarUrl: string;
}

// Esportata per i test: Android si riconosce dallo user agent, e' l'unica
// differenza che ci interessa (iOS e computer aprono il file .ics da soli).
export function isAndroidUserAgent(userAgent: string): boolean {
  return /android/i.test(userAgent);
}

/**
 * "Aggiungi al calendario" sul biglietto del prossimo appuntamento. Su
 * iPhone (e computer) un <a> verso il file .ics: Safari propone subito
 * "Aggiungi al calendario". Su Android no — Chrome scarica il file e basta
 * (segnalato dal professionista provandolo sul proprio telefono): li' il
 * link porta a Google Calendar con l'evento gia' compilato, in una nuova
 * scheda per non far perdere l'app.
 *
 * Il render iniziale (server) usa sempre il file .ics: il server non sa
 * su che telefono gira la pagina, lo scopriamo solo dopo il mount.
 */
export default function AddToCalendarButton({ icsHref, googleCalendarUrl }: AddToCalendarButtonProps) {
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    setIsAndroid(isAndroidUserAgent(navigator.userAgent));
  }, []);

  return (
    <a
      href={isAndroid ? googleCalendarUrl : icsHref}
      {...(isAndroid ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-acid/40 px-4 py-2.5 text-sm font-medium text-acid transition-colors hover:bg-acid/10 active:scale-[0.98]"
    >
      <CalendarPlus className="h-4 w-4" aria-hidden="true" />
      Aggiungi al calendario
    </a>
  );
}
