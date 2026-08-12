'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

type Phase = 'entering' | 'visible' | 'leaving' | 'done';

const VISIBLE_MS = 700;
const FADE_MS = 350;

/**
 * Schermata bianca con il logo al centro, mostrata per un istante
 * all'apertura dell'app e poi sfumata via — il sistema nativo
 * (Android/iOS) non supporta transizioni per il proprio splash screen,
 * quindi questa vive dentro l'app stessa. Monta una sola volta nel root
 * layout: React non ri-monta il layout radice durante la navigazione
 * client-side fra pagine, quindi compare solo all'avvio effettivo
 * (icona da home screen, refresh), non a ogni cambio pagina.
 *
 * Bug reale segnalato dal vivo: lo sfondo del CONTENITORE partiva da
 * opacity-0 (per poi salire a 100 una volta montato l'effetto) — nel
 * primo istante, prima che l'hydration di React finisse di eseguire
 * l'effetto, il contenitore era li' ma invisibile, lasciando vedere lo
 * sfondo scuro reale del <body> (bg-paper) dietro di lui. Risultato:
 * un flash nero visibile prima del bianco, l'opposto di quanto voluto.
 * Il contenitore ora e' bianco e opaco fin dal primissimo render (anche
 * lato server, prima di qualunque JS): solo il LOGO al suo interno
 * anima l'ingresso, mai lo sfondo — cosi' non c'e' mai nulla dietro da
 * lasciare intravedere.
 */
export default function SplashScreen() {
  const [phase, setPhase] = useState<Phase>('entering');

  useEffect(() => {
    const toVisible = setTimeout(() => setPhase('visible'), 20);
    const toLeaving = setTimeout(() => setPhase('leaving'), 20 + VISIBLE_MS);
    const toDone = setTimeout(() => setPhase('done'), 20 + VISIBLE_MS + FADE_MS);
    return () => {
      clearTimeout(toVisible);
      clearTimeout(toLeaving);
      clearTimeout(toDone);
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-white transition-opacity ease-out ${
        phase === 'leaving' ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      style={{ transitionDuration: `${FADE_MS}ms` }}
    >
      <Image
        src="/icon-512.png"
        alt=""
        width={128}
        height={128}
        priority
        className={`h-32 w-32 transition-all ease-out ${
          phase === 'entering' ? 'scale-90 opacity-0' : 'scale-100 opacity-100'
        }`}
        style={{ transitionDuration: '300ms' }}
      />
    </div>
  );
}
