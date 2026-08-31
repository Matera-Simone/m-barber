import nodemailer from 'nodemailer';

// Account Gmail dedicato (non quello personale del professionista): solo
// per mandare, mai per leggere. Password per le app (non la password
// normale dell'account), generata dopo aver attivato la verifica in due
// passaggi — vedi GMAIL_APP_PASSWORD in .env.local/Vercel.
function buildTransport() {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_ADDRESS,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });
}

export async function sendPasswordResetEmail(to: string, code: string): Promise<void> {
  const transport = buildTransport();

  await transport.sendMail({
    from: `M-Barber <${process.env.GMAIL_ADDRESS}>`,
    to,
    subject: 'Codice per reimpostare la password',
    text: `Il tuo codice per reimpostare la password è ${code}. Scade tra 10 minuti.`,
  });
}
