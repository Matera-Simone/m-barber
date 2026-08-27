import Image from 'next/image';
import type { ReactNode } from 'react';

// Valori esadecimali diretti (non i token Tailwind ink/paper/rust/moss):
// dentro un <svg> servono comunque valori concreti, e "ink"/"paper" qui
// vanno usati per il RUOLO visivo che avevano prima del tema scuro (ink
// chiaro per dettagli/lame, paper scuro per lo sfondo del badge) — dopo
// l'inversione dei token in tailwind.config.ts i nomi Tailwind sono
// invertiti rispetto al loro significato originale, quindi qui e' piu
// chiaro nominare i colori per quello che sono davvero.
const LIGHT = '#EDEBE6'; // lame, dettagli, testurizzazioni
const DARK = '#15181B'; // sfondo del badge
const RUST = '#B8722E'; // ambra
const MOSS = '#2E6F64'; // verde

const BADGE_SIZE = 54;

// Sfondo comune del badge (rounded, scuro): ogni illustrazione disegna
// solo la propria scena sopra, mai il proprio sfondo — cosi' una nuova
// icona futura (vedi CLAUDE.md/istruzioni) eredita automaticamente lo
// stesso badge, senza doverlo ridisegnare. width/height 100% (non un
// pixel fisso): l'SVG e' vettoriale, si scala pulito al contenitore che
// lo ospita (la card del servizio, non piu' un badge piccolo fisso),
// mentre il viewBox mantiene invariate le coordinate interne di ogni
// scena disegnata sotto.
function IconBadge({ children }: { children: ReactNode }) {
  return (
    <svg
      width="100%"
      height="100%"
      viewBox={`0 0 ${BADGE_SIZE} ${BADGE_SIZE}`}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="0" y="0" width={BADGE_SIZE} height={BADGE_SIZE} rx="14" fill={DARK} />
      {children}
    </svg>
  );
}

// Illustrazione generica per un servizio che non corrisponde a nessuna
// delle scene sopra: mantiene lo stesso stile (forme piene multicolore),
// mai un'icona a tratto minimale — vedi le istruzioni per le icone future.
function GenericServiceIcon() {
  return (
    <IconBadge>
      <circle cx="27" cy="27" r="11" fill={RUST} />
      <circle cx="38" cy="18" r="4" fill={MOSS} />
      <path d="M16 14l1.6 3.6L21 19l-3.4 1.4L16 24l-1.6-3.6L11 19l3.4-1.4Z" fill={LIGHT} />
    </IconBadge>
  );
}

function normalizeServiceName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

type IllustrationResult =
  | { type: 'image'; src: string; key: string }
  | { type: 'svg'; Icon: () => JSX.Element; key: string };

// Corrispondenza per parola chiave, non per nome esatto: un salone puo'
// chiamare il servizio "Taglio uomo" o "Taglio classico" e deve comunque
// vedere l'illustrazione giusta, non quella generica. L'ordine conta: le
// combinazioni piu' specifiche (barba+taglio, rasatura, shampoo) vanno
// verificate prima delle singole parole chiave che le comporrebbero —
// "taglio" da solo e' l'ultima delle parole chiave specifiche apposta,
// altrimenti intercetterebbe anche "Taglio e Barba"/"Shampoo e Taglio".
//
// "Taglio", "Taglio e Barba", "Barba" (da sola), "Shampoo" e "Rasatura"
// puntano a illustrazioni fotografiche fornite direttamente dall'utente
// (public/services/*.png), non a scene disegnate come il fallback
// generico: per aggiungere un nuovo servizio in futuro con lo stesso
// trattamento, aggiungi il file in public/services/ e una riga qui con
// type: 'image'. Per un servizio senza immagine fornita, scrivi invece
// una nuova funzione Icon*() nello stesso stile di GenericServiceIcon
// sotto (badge scuro, forme piene multicolore ambra/moss/chiaro, mai
// solo tratto) — mai un'icona a tratto minimale come fallback per una
// categoria nuova.
//
// La chiave restituita non ha alcun ruolo visivo: serve solo a rendere
// testabile quale illustrazione e' stata scelta per un dato nome (vedi
// data-service-icon sotto), senza dover ispezionare le forme SVG o il
// src dell'immagine nei test.
function pickIllustration(name: string): IllustrationResult {
  const normalized = normalizeServiceName(name);

  if (normalized.includes('rasatura')) {
    return { type: 'image', src: '/services/rasatura.png', key: 'rasatura' };
  }
  if (normalized.includes('shampoo')) {
    return { type: 'image', src: '/services/shampoo-taglio.png', key: 'shampoo-taglio' };
  }
  if (normalized.includes('barba') && normalized.includes('taglio')) {
    return { type: 'image', src: '/services/taglio-barba.png', key: 'taglio-barba' };
  }
  if (normalized.includes('barba')) {
    return { type: 'image', src: '/services/solo-barba.png', key: 'solo-barba' };
  }
  if (normalized.includes('taglio')) return { type: 'image', src: '/services/taglio.png', key: 'taglio' };
  return { type: 'svg', Icon: GenericServiceIcon, key: 'generico' };
}

export default function ServiceIllustration({
  name,
  className,
  sizes,
}: {
  name: string;
  className?: string;
  // Larghezza (in px CSS) da comunicare a next/image per scegliere la
  // variante giusta nello srcset — di default 200, sufficiente per le
  // piccole icone (badge da 40-56px in Home/conferma prenotazione). Bug
  // reale corretto: con questo default le card grandi del flusso di
  // prenotazione (~160-180px) risultavano sgranate — non perche' il file
  // fosse a bassa risoluzione, ma perche' queste illustrazioni sono tutte
  // panoramiche (~16:9) mentre il contenitore e' un quadrato: next/image
  // scala in base alla LARGHEZZA richiesta, ma object-cover ritaglia in
  // base all'ALTEZZA (il lato piu' corto) — un file ridimensionato a 640px
  // di larghezza e' alto solo ~340px, che il browser deve poi ri-ingrandire
  // via CSS per coprire un riquadro quadrato più alto di quello. Le card
  // grandi passano quindi un valore piu' alto (vedi BookingFlow.tsx) per
  // richiedere una variante con margine sufficiente anche sull'altezza.
  sizes?: string;
}) {
  const result = pickIllustration(name);

  if (result.type === 'image') {
    return (
      <Image
        src={result.src}
        alt=""
        fill
        // Bug reale: erano <img> semplici, cosi' il browser scaricava il
        // file originale intero (fino a 3,4MB) anche se la card che lo
        // mostra e' larga ~160px — bastava a spiegare il caricamento
        // lento segnalato dal telefono. next/image lo ridimensiona e
        // comprime sul serio (Vercel in produzione, la cache locale di
        // Next in sviluppo), servendo un file molto piu' piccolo.
        sizes={sizes ?? '200px'}
        data-service-icon={result.key}
        className={className ?? 'object-cover'}
      />
    );
  }

  const { Icon, key } = result;
  return (
    <span
      className={className ?? 'flex h-full w-full items-center justify-center'}
      data-service-icon={key}
    >
      <Icon />
    </span>
  );
}
