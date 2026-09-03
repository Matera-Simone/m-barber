import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        // Tema scuro: ink/paper mantengono lo stesso RUOLO di sempre in
        // tutto il resto del codice (ink = testo primario, paper =
        // superficie/sfondo primario, hairline = divisore sottile) — solo
        // i valori sono invertiti, un solo punto dove farlo invece di
        // toccare ogni singolo componente che usa questi token (il
        // sistema di design "inchiostro/carta" era gia' applicato in modo
        // consistente ovunque, verificato prima di questo cambio).
        ink: '#EDEBE6',
        paper: '#15181B',
        hairline: '#33383D',
        // Superficie di card in evidenza (piu' chiara dello sfondo "paper"
        // sotto di lei), distinta apposta dal token paper: usata dove una
        // card deve risaltare sullo sfondo scuro invece di confondersi con
        // esso (agenda di prenotazione, card della dashboard).
        surface: '#262B30',
        rust: { DEFAULT: '#B8722E', hover: '#9C5F26' },
        moss: { DEFAULT: '#2E6F64', hover: '#255A51' },
        brick: { DEFAULT: '#B23B2E', hover: '#8F2F25' },
        // Verde acido: accento su richiesta esplicita per i CTA principali
        // ("Nuovo appuntamento", "Salva") e per segnalare in modo sempre
        // visibile (non solo all'hover) quali elementi di /impostazioni
        // sono toccabili — testo nero sopra, mai bianco (contrasto basso
        // su un verde cosi' chiaro).
        acid: { DEFAULT: '#C6FF00', hover: '#AEDB00' },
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
        // Comparsa molto leggera di una sezione al primo render (dashboard
        // cliente): fade + un piccolo scivolamento verticale, mai un
        // ingresso vistoso. Puro CSS (nessun JS/client component): parte da
        // sola al paint iniziale, coerente con AccountPage che resta un
        // Server Component.
        'fade-slide-in': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'pulse-dot': 'pulse-dot 2.5s ease-in-out infinite',
        'row-enter': 'row-enter 1.8s ease-out',
        'row-exit': 'row-exit 1.8s ease-in',
        'confirm-glow': 'confirm-glow 1.8s ease-out',
        'fade-slide-in': 'fade-slide-in 0.4s ease-out both',
      },
    },
  },
  plugins: [],
};

export default config;
