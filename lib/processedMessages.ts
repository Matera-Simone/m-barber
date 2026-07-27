import { supabase } from './supabase';

const PROCESSED_MESSAGES_TABLE = 'processed_messages';

/**
 * Registra un message_id di WhatsApp come processato, per riconoscere i
 * retry di consegna di Meta (stesso messaggio, stesso id, arrivato piu'
 * volte perche' il webhook non ha risposto abbastanza in fretta) prima che
 * askReceptionist li tratti come un nuovo messaggio del cliente.
 *
 * L'unicita' di message_id (chiave primaria) e' cio' che rende il
 * controllo atomico: se l'INSERT fallisce per violazione di chiave
 * duplicata (23505), quell'errore stesso e' il segnale di duplicato — non
 * un controllo-poi-scrittura separato, che lascerebbe una finestra in cui
 * due retry quasi simultanei potrebbero superare entrambi il controllo
 * prima che uno dei due scriva.
 *
 * Su un errore tecnico diverso (Supabase irraggiungibile, ecc.) restituisce
 * 'error': il chiamante decide di procedere comunque (fail open) invece di
 * rischiare di ignorare un messaggio vero del cliente per un problema
 * transitorio — lo stesso rischio di duplicato che gia' correva prima di
 * questo controllo, non uno nuovo.
 */
export async function claimMessage(messageId: string): Promise<'new' | 'duplicate' | 'error'> {
  const { error } = await supabase.from(PROCESSED_MESSAGES_TABLE).insert({ message_id: messageId });

  if (!error) return 'new';
  if (error.code === '23505') return 'duplicate';

  console.error('Errore nel registrare il messaggio come processato:', error);
  return 'error';
}

/**
 * Istante dell'ultimo messaggio ricevuto (indipendentemente dal numero di
 * telefono), per il pannello di stato della dashboard ("Sta funzionando?").
 * null se non e' mai arrivato nessun messaggio. A differenza dei controlli
 * di connessione (WhatsApp, Calendar), qui non c'e' nulla da "provare a
 * contattare": e' una lettura passiva dell'attivita' reale gia' registrata.
 */
export async function getLastProcessedMessageAt(): Promise<string | null> {
  const { data, error } = await supabase
    .from(PROCESSED_MESSAGES_TABLE)
    .select('processed_at')
    .order('processed_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("Errore nel leggere l'ultimo messaggio processato:", error);
    return null;
  }

  return data?.processed_at ?? null;
}
