'use client';

import { Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface Message {
  role: 'user' | 'model';
  text: string;
}

/**
 * Chat di sola lettura per il professionista: interroga lo storico delle
 * prenotazioni (chi ha prenotato/spostato/cancellato cosa) tramite il
 * motore dedicato in lib/adminReport.ts — deliberatamente separato dalla
 * chat con il motore AI del cliente (nessuna whitelist, nessuna
 * scrittura, solo lettura). Nessuna sessione persistita lato server: la
 * cronologia vive solo in questo componente, un refresh della pagina
 * inizia una conversazione nuova — accettabile per uno strumento di
 * consultazione, non un thread che deve sopravvivere nel tempo.
 */
export default function AdminReportChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function sendMessage() {
    const text = input.trim();
    if (!text || sending) return;

    const history = messages;
    setMessages((prev) => [...prev, { role: 'user', text }]);
    setInput('');
    setSending(true);
    setError(null);

    try {
      const res = await fetch('/api/admin-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, history }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Si e verificato un problema, riprova.');
      } else {
        setMessages((prev) => [...prev, { role: 'model', text: data.reply }]);
      }
    } catch {
      setError('Connessione persa, riprova.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-full flex-col p-4">
      <div className="flex-1 space-y-2 overflow-y-auto">
        {messages.length === 0 && (
          <p className="text-sm text-ink/50">
            Chiedi ad esempio "chi ha cancellato ieri?" o "chi ha prenotato questa settimana?".
          </p>
        )}
        {messages.map((message, index) => (
          <div
            key={index}
            className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
              message.role === 'user' ? 'ml-auto bg-rust text-white' : 'bg-hairline/40 text-ink'
            }`}
          >
            {message.text}
          </div>
        ))}
        {sending && (
          <div className="max-w-[85%] rounded-lg bg-hairline/40 px-3 py-2 text-sm text-ink/60">
            Sta consultando lo storico…
          </div>
        )}
        <div ref={scrollRef} />
      </div>

      {error && <p className="mt-2 text-sm text-brick">{error}</p>}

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
          placeholder="Fai una domanda sullo storico…"
          className="w-full rounded-lg border border-hairline bg-paper px-3 py-2 pr-12 text-base text-ink placeholder:text-ink/40 focus:border-rust focus:outline-none focus:ring-2 focus:ring-rust/20 sm:text-sm"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Invia"
          className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-rust/10 text-ink transition-colors hover:bg-rust/20 disabled:opacity-30"
        >
          <Send className="h-[18px] w-[18px]" />
        </button>
      </form>
    </div>
  );
}
