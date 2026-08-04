import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        ink: '#1F2328',
        paper: '#F7F6F3',
        hairline: '#E3E0DA',
        rust: { DEFAULT: '#B8722E', hover: '#9C5F26' },
        moss: { DEFAULT: '#2E6F64', hover: '#255A51' },
        brick: { DEFAULT: '#B23B2E', hover: '#8F2F25' },
      },
      fontFamily: {
        heading: ['var(--font-heading)', 'serif'],
        sans: ['var(--font-sans)', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
      keyframes: {
        // Puntino "recente": pulsazione lenta di scala+opacita', non un
        // lampeggio (niente animate-pulse di default, troppo rapido).
        'pulse-dot': {
          '0%, 100%': { transform: 'scale(1)', opacity: '1' },
          '50%': { transform: 'scale(1.15)', opacity: '0.6' },
        },
        // Riga davvero nuova nel riquadro "vivo" (arrivata via Supabase
        // Realtime): scivola da destra mentre appare, con un bagliore
        // ambra (rust, stessa palette) che resta per il primo tratto e poi
        // si dissolve — un solo keyframe invece di due animazioni separate
        // da sincronizzare.
        'row-enter': {
          '0%': {
            opacity: '0',
            transform: 'translateX(24px)',
            backgroundColor: 'rgba(184, 114, 46, 0.18)',
          },
          '60%': {
            opacity: '1',
            transform: 'translateX(0)',
            backgroundColor: 'rgba(184, 114, 46, 0.18)',
          },
          '100%': {
            opacity: '1',
            transform: 'translateX(0)',
            backgroundColor: 'rgba(184, 114, 46, 0)',
          },
        },
        // Speculare a 'row-enter': una riga cancellata scivola via verso
        // destra mentre sfuma, invece di scomparire di scatto.
        'row-exit': {
          '0%': {
            opacity: '1',
            transform: 'translateX(0)',
            backgroundColor: 'rgba(184, 114, 46, 0)',
          },
          '40%': {
            opacity: '1',
            transform: 'translateX(0)',
            backgroundColor: 'rgba(184, 114, 46, 0.18)',
          },
          '100%': {
            opacity: '0',
            transform: 'translateX(24px)',
            backgroundColor: 'rgba(184, 114, 46, 0.18)',
          },
        },
        // Card di conferma prenotazione nella chat web: stesso pattern di
        // 'row-enter' (bagliore che resta e poi si dissolve), ma verde
        // (moss, non rust) e senza lo scivolamento orizzontale — qui la
        // card appare in un flusso verticale di messaggi, non entra di
        // lato in una lista.
        'confirm-glow': {
          '0%': { opacity: '0', backgroundColor: 'rgba(46, 111, 100, 0.18)' },
          '60%': { opacity: '1', backgroundColor: 'rgba(46, 111, 100, 0.18)' },
          '100%': { opacity: '1', backgroundColor: 'rgba(46, 111, 100, 0)' },
        },
      },
      animation: {
        'pulse-dot': 'pulse-dot 2.5s ease-in-out infinite',
        'row-enter': 'row-enter 1.8s ease-out',
        'row-exit': 'row-exit 1.8s ease-in',
        'confirm-glow': 'confirm-glow 1.8s ease-out',
      },
    },
  },
  plugins: [],
};

export default config;
