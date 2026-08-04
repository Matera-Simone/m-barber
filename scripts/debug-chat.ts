/**
 * Script di debug: chiama askReceptionist direttamente, senza passare da
 * WhatsApp. Utile per verificare a mano il ciclo proposta -> conferma ->
 * prenotazione usando la sessione in memoria vera e propria.
 *
 * Uso:
 *   tsx scripts/debug-chat.ts <numero-di-telefono> <messaggio> [altro messaggio...]
 *
 * Ogni argomento dopo il numero e' un messaggio separato, inviato in
 * sequenza nella STESSA sessione (stesso numero) cosi puoi simulare una
 * proposta e poi, in un secondo messaggio, la conferma del cliente.
 */
import { askReceptionist } from '../lib/ai';

const [, , phone, ...messages] = process.argv;

if (!phone || messages.length === 0) {
  console.error('Uso: tsx scripts/debug-chat.ts <numero-di-telefono> <messaggio> [altro messaggio...]');
  console.error('Esempio: tsx scripts/debug-chat.ts +391234567890 "Sei libero domani alle 15?"');
  process.exit(1);
}

async function main() {
  for (const text of messages) {
    console.log(`\n> [${phone}] ${text}`);
    const { reply, awaitingConfirmation, bookingConfirmed } = await askReceptionist({ from: phone, text });
    console.log(`< ${reply}`);
    console.log(`  (awaitingConfirmation: ${awaitingConfirmation}, bookingConfirmed: ${JSON.stringify(bookingConfirmed)})`);
  }
}

main().catch((err) => {
  console.error('Errore:', err);
  process.exit(1);
});
