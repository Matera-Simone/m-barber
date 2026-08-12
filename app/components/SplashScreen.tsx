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
        phase === 'entering' ? 'opacity-0 duration-0' : ''
      } ${phase === 'visible' ? 'opacity-100 duration-300' : ''} ${
        phase === 'leaving' ? 'pointer-events-none opacity-0 duration-300' : ''
      }`}
      style={{ transitionDuration: phase === 'leaving' ? `${FADE_MS}ms` : undefined }}
    >
      <Image
        src="/icon-512.png"
        alt=""
        width={128}
        height={128}
        priority
        className={`h-32 w-32 transition-transform ease-out ${
          phase === 'entering' ? 'scale-90' : 'scale-100'
        }`}
        style={{ transitionDuration: '300ms' }}
      />
    </div>
  );
}
