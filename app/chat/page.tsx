'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { normalizePhone, webchatPhoneSchema } from '@/lib/schemas';

// text-base (16px) sotto sm, non text-sm: sotto i 16px iOS Safari zooma
// automaticamente l'intera pagina quando si tocca un input (stesso bug
// gia' corretto sul login).
const inputClassName =
  'mt-1 block w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-base sm:text-sm text-ink placeholder:text-ink/40 focus:border-rust focus:outline-none focus:ring-2 focus:ring-rust/20';
const labelClassName = 'block text-sm font-medium text-ink/80';
const errorClassName = 'mt-1 text-sm text-brick';
const buttonClassName =
  'w-full rounded-lg bg-rust px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-rust-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-rust focus-visible:ring-offset-2 disabled:opacity-50';

const phoneGateSchema = z.object({ phone: webchatPhoneSchema });
type PhoneGateValues = z.infer<typeof phoneGateSchema>;

interface BookingConfirmed {
  service: string;
  dateTime: string;
  action: 'created' | 'rescheduled' | 'cancelled';
}

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  // Presenti solo sui messaggi assistant appena arrivati dal vivo (non
  // sulla cronologia ricaricata da GET /api/webchat): le pillole/la card
  // riguardano solo l'ultimo turno, mai la storia passata.
  awaitingConfirmation?: boolean;
  bookingConfirmed?: BookingConfirmed | null;
}

// Stessa icona del manifest PWA di /chat (public/icon-192.png), nessuna
// nuova identita' grafica: solo l'avatar dell'assistente nei fumetti.
const ASSISTANT_AVATAR_SRC = '/icon-192.png';

// Solo comodita' lato client, nessuna modifica al motore o allo schema
// dati: il numero resta comunque la chiave che askReceptionist gia' usa
// (conversation_sessions/appointments/clients), qui lo ricordiamo solo
// per evitare di richiederlo a ogni apertura della pagina/PWA.
const PHONE_STORAGE_KEY = 'webchat-phone';

export default function ChatPage() {
  const [phone, setPhone] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<PhoneGateValues>({
    resolver: zodResolver(phoneGateSchema),
  });

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  // Letto solo dopo il mount (mai durante il render server/iniziale, dove
  // localStorage non esiste): il phone-gate resta il primo stato mostrato
  // in ogni caso, poi salta subito alla chat se un numero era gia' salvato.
  // Il recupero della cronologia visibile e' un extra di comodita', mai
  // un blocco: se fallisce, resta silenzioso — la chat vuota di oggi e'
  // gia' un fallback valido, nessun errore va mostrato per questo.
  useEffect(() => {
    const saved = localStorage.getItem(PHONE_STORAGE_KEY);
    if (!saved) return;

    setPhone(saved);
    fetch(`/api/webchat?phone=${encodeURIComponent(saved)}`)
      .then((res) => (res.ok ? res.json() : { messages: [] }))
      .then((data) => setMessages(data.messages ?? []))
      .catch(() => {});
  }, []);

  // Next.js (14.2.5) collega sempre e solo il manifest della root
  // (app/manifest.ts, quello della dashboard) tramite <link
  // rel="manifest">, anche quando questo segmento dichiara un manifest
  // diverso nella sua metadata — verificato empiricamente, non risolvibile
  // lato server con l'API Metadata. Corretto qui, lato client: puntiamo
  // il tag esistente al manifest dedicato a /chat prima che il browser
  // possa proporne l'installazione.
  useEffect(() => {
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'manifest';
      document.head.appendChild(link);
    }
    link.href = '/chat/manifest.webmanifest';
  }, []);

  const onPhoneSubmit = (values: PhoneGateValues) => {
    const normalized = normalizePhone(values.phone);
    localStorage.setItem(PHONE_STORAGE_KEY, normalized);
    setPhone(normalized);
  };

  const changeNumber = () => {
    localStorage.removeItem(PHONE_STORAGE_KEY);
    setPhone(null);
    setMessages([]);
    setInput('');
    setError(null);
  };

  // quickReplyText arriva dalle pillole di conferma: stesso identico
  // percorso di un messaggio scritto a mano, solo il testo e' precompilato
  // invece di letto da `input`.
  const sendMessage = async (quickReplyText?: string) => {
    const text = (quickReplyText ?? input).trim();
    if (!text || sending || !phone) return;

    setMessages((prev) => [...prev, { role: 'user', text }]);
    setInput('');
    setSending(true);
    setError(null);

    try {
      const res = await fetch('/api/webchat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, message: text }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Si e verificato un problema, riprova.');
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: data.reply,
            awaitingConfirmation: data.awaitingConfirmation,
            bookingConfirmed: data.bookingConfirmed,
          },
        ]);
      }
    } catch {
      setError('Connessione persa, riprova.');
    } finally {
      setSending(false);
    }
  };

  if (!phone) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
        <h1 className="font-heading text-2xl text-ink">Scrivici</h1>
        <p className="mt-1 text-sm text-ink/60">
          Inserisci il tuo numero di telefono per iniziare a chattare con noi.
        </p>

        <form onSubmit={handleSubmit(onPhoneSubmit)} className="mt-8 space-y-5">
          <div>
            <label htmlFor="phone" className={labelClassName}>
              Numero di telefono
            </label>
            <input
              id="phone"
              type="tel"
              autoComplete="tel"
              placeholder="333 1234567"
              {...register('phone')}
              className={inputClassName}
            />
            {errors.phone && <p className={errorClassName}>{errors.phone.message}</p>}
          </div>

          <button type="submit" className={buttonClassName}>
            Inizia
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto flex h-dvh max-w-sm flex-col p-4">
      <div className="flex items-baseline justify-between">
        <h1 className="font-heading text-xl text-ink">Chat</h1>
        <button
          type="button"
          onClick={changeNumber}
          className="text-xs text-ink/50 underline hover:text-ink/70"
        >
          Non sei tu? Cambia numero
        </button>
      </div>

      <div className="mt-4 flex-1 space-y-3 overflow-y-auto">
        {messages.map((message, index) => {
          const isAssistant = message.role === 'assistant';
          // Le pillole riguardano solo l'ultimo turno: appena arriva un
          // messaggio successivo (pillola toccata o testo scritto a mano),
          // questo non e' piu' l'ultimo e sparisce da solo, senza stato
          // aggiuntivo da gestire.
          const isLast = index === messages.length - 1;

          return (
            <div key={index} className={isAssistant ? 'flex items-start gap-2' : ''}>
              {isAssistant && (
                <img
                  src={ASSISTANT_AVATAR_SRC}
                  alt=""
                  className="mt-0.5 h-6 w-6 flex-shrink-0 rounded-md"
                />
              )}
              <div className={isAssistant ? 'min-w-0 flex-1' : ''}>
                {message.bookingConfirmed ? (
                  <div className="flex max-w-[85%] items-center gap-3 rounded-lg border border-moss/30 bg-moss/5 px-4 py-3 animate-confirm-glow">
                    <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-moss text-sm text-white">
                      ✓
                    </span>
                    <div>
                      <p className="font-heading text-base text-ink">
                        {message.bookingConfirmed.service}
                      </p>
                      <p className="font-mono text-sm text-ink/70">
                        {message.bookingConfirmed.dateTime}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
                      message.role === 'user' ? 'ml-auto bg-rust text-white' : 'bg-hairline/40 text-ink'
                    }`}
                  >
                    {message.text}
                  </div>
                )}
                {isAssistant && isLast && message.awaitingConfirmation && (
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => sendMessage('Sì, confermo')}
                      className="rounded-full bg-rust px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-rust-hover"
                    >
                      Sì, confermo
                    </button>
                    <button
                      type="button"
                      onClick={() => sendMessage('No, altro orario')}
                      className="rounded-full border border-hairline bg-paper px-3.5 py-1.5 text-sm font-medium text-ink transition-colors hover:bg-hairline/40"
                    >
                      No, altro orario
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {sending && (
          <div className="flex items-start gap-2">
            <img
              src={ASSISTANT_AVATAR_SRC}
              alt=""
              className="mt-0.5 h-6 w-6 flex-shrink-0 rounded-md"
            />
            <div className="max-w-[85%] rounded-lg bg-hairline/40 px-3 py-2 text-sm text-ink/60">
              Sta scrivendo…
            </div>
          </div>
        )}
        <div ref={scrollRef} />
      </div>

      {error && <p className={errorClassName}>{error}</p>}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="relative mt-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          placeholder="Scrivi un messaggio…"
          className={`${inputClassName} mt-0 pr-11`}
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Invia"
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-rust/10 text-ink transition-colors hover:bg-rust/20 disabled:opacity-30"
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5">
            <path
              fillRule="evenodd"
              d="M10 3a.75.75 0 01.53.22l4.25 4.25a.75.75 0 01-1.06 1.06L10.75 5.56V16a.75.75 0 01-1.5 0V5.56L6.28 8.53a.75.75 0 01-1.06-1.06l4.25-4.25A.75.75 0 0110 3z"
              clipRule="evenodd"
            />
          </svg>
        </button>
      </form>
    </main>
  );
}
