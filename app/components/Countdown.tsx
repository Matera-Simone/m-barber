'use client';

import { useEffect, useState } from 'react';

interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

// Esportata per i test: la matematica del countdown, senza timer.
export function splitRemaining(ms: number): CountdownParts {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3_600),
    minutes: Math.floor((totalSeconds % 3_600) / 60),
    seconds: totalSeconds % 60,
  };
}

function Segment({ value, label }: { value: number | null; label: string }) {
  const text = value === null ? '--' : String(value).padStart(2, '0');
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center rounded-lg bg-paper/70 px-1 py-2">
      {/* key sul valore: ogni cambio rimonta lo span e fa ripartire
          l'animazione, cosi' la cifra "scatta" invece di cambiare e basta. */}
      <span key={text} className="font-mono text-2xl leading-none text-ink motion-safe:animate-digit-in">
        {text}
      </span>
      <span className="mt-1 text-[10px] font-medium uppercase tracking-widest text-ink/50">{label}</span>
    </div>
  );
}

/**
 * Conto alla rovescia dal vivo fino all'inizio dell'appuntamento, sul
 * biglietto in Home cliente. Prima del mount mostra "--" invece dei numeri:
 * l'orologio del server e quello del telefono non coincidono mai al
 * secondo, calcolarlo gia' nel render server darebbe un errore di
 * idratazione. Arrivato a zero non va in negativo: mostra un messaggio.
 */
export default function Countdown({ startTime }: { startTime: string }) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const remainingMs = now === null ? null : new Date(startTime).getTime() - now;

  if (remainingMs !== null && remainingMs <= 0) {
    return <p className="font-heading text-lg text-acid">Ci siamo! Ti aspettiamo.</p>;
  }

  const parts = remainingMs === null ? null : splitRemaining(remainingMs);

  return (
    <div className="flex gap-2" role="timer" aria-label="Tempo mancante all'appuntamento">
      <Segment value={parts?.days ?? null} label="giorni" />
      <Segment value={parts?.hours ?? null} label="ore" />
      <Segment value={parts?.minutes ?? null} label="min" />
      <Segment value={parts?.seconds ?? null} label="sec" />
    </div>
  );
}
