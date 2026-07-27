// Classificatore deterministico, non un'altra chiamata al modello: e'
// proprio il giudizio del modello su "questo e' un si" che ha causato una
// prenotazione senza conferma reale in produzione. Deliberatamente
// sbilanciato verso il rifiuto: un falso negativo costa un "puoi
// confermare di nuovo?", un falso positivo esegue un'azione senza permesso.
// Riusabile identica per qualunque azione che richieda una conferma
// esplicita del cliente (book_appointment, e presto reschedule/cancel).
const MAX_CONFIRMATION_WORDS = 8;
const AFFIRMATIVE_PHRASES = [
  'si',
  'ok',
  'okay',
  'va bene',
  'confermo',
  'perfetto',
  'certo',
  'daccordo',
  'procediamo',
  'esatto',
];
// Parole/particelle invariabili: confrontate come parola intera, per non
// scattare dentro ad altre parole (es. "no" dentro "nome").
const NEGATION_EXACT_WORDS = ['no', 'non', 'ma', 'pero', 'invece', 'anzi'];
// Verbi con coniugazioni diverse: confrontati come prefisso, per coprire
// "cambia"/"cambiare"/"cambiamo" ecc. senza elencarle tutte.
const NEGATION_VERB_PREFIXES = ['cambi', 'spost', 'aspett'];

function normalizeForMatching(text: string): string {
  const stripped = text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,!']/g, '');
  return ` ${stripped} `;
}

function containsExactWord(normalizedText: string, word: string): boolean {
  return normalizedText.includes(` ${word} `);
}

function containsPrefix(normalizedText: string, prefix: string): boolean {
  return normalizedText.includes(` ${prefix}`);
}

// rawText deve essere il testo del cliente esattamente come arriva dal
// canale (nessun trim/lowercasing/sanitizzazione a monte): la
// normalizzazione avviene tutta qui dentro, cosi il chiamante non deve
// sapere nulla dei dettagli della classificazione.
export function isAffirmativeConfirmation(rawText: string): boolean {
  if (rawText.includes('?')) return false;

  const wordCount = rawText.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount === 0 || wordCount > MAX_CONFIRMATION_WORDS) return false;

  const normalized = normalizeForMatching(rawText);

  const hasNegationOrChange =
    NEGATION_EXACT_WORDS.some((word) => containsExactWord(normalized, word)) ||
    NEGATION_VERB_PREFIXES.some((prefix) => containsPrefix(normalized, prefix));
  if (hasNegationOrChange) return false;

  return AFFIRMATIVE_PHRASES.some((phrase) => containsExactWord(normalized, phrase));
}
