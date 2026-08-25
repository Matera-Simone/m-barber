import { NextRequest, NextResponse } from 'next/server';
import { getOAuthClient } from '@/lib/googleAuth';

// Solo per il setup iniziale: il refresh_token va copiato a mano in
// .env.local (GOOGLE_REFRESH_TOKEN). In produzione, con piu professionisti,
// questo verra salvato cifrato in Supabase invece che passare da qui.
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Pagina HTML con bottone "Copia" (Clipboard API) invece di JSON grezzo:
// bug reale riscontrato il 25/08/2026 - copiare a mano il token da una foto
// o da testo selezionato su telefono introduce facilmente un carattere in
// piu o in meno (es. le virgolette del JSON), rendendo il valore salvato su
// Vercel invalido (invalid_grant) senza nessun errore visibile a chi copia.
function renderPage(bodyHtml: string): NextResponse {
  const html = `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Collegamento Google Calendar</title>
<style>
  body { font-family: -apple-system, system-ui, sans-serif; background: #15181B; color: #EDEBE6; margin: 0; padding: 24px 16px; }
  .card { max-width: 480px; margin: 0 auto; }
  h1 { font-size: 20px; margin-bottom: 12px; }
  p { line-height: 1.5; color: rgba(237,235,230,0.8); }
  button { display: block; width: 100%; padding: 16px; margin-top: 20px; font-size: 17px; font-weight: 600; border-radius: 10px; border: none; background: #B8722E; color: white; }
  button:active { background: #9C5F26; }
  #status { margin-top: 12px; text-align: center; font-size: 15px; min-height: 20px; }
</style>
</head>
<body>
  <div class="card">${bodyHtml}</div>
</body>
</html>`;
  return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  if (!code) {
    return renderPage('<h1>Codice mancante</h1><p>Riapri il link che ti e stato inviato e riprova.</p>');
  }

  const oauth2Client = getOAuthClient();
  const { tokens } = await oauth2Client.getToken(code);

  if (!tokens.refresh_token) {
    return renderPage(
      '<h1>Nessun nuovo codice ricevuto</h1><p>Google non ha restituito un nuovo codice di accesso. Riprova dall\'inizio.</p>'
    );
  }

  const token = escapeHtml(tokens.refresh_token);
  return renderPage(`
    <h1>Fatto! Copia questo codice</h1>
    <p>Tocca il bottone qui sotto: il codice viene copiato automaticamente. Poi mandalo a Simone su WhatsApp, incollandolo direttamente nel messaggio (non come foto).</p>
    <button id="copyBtn">Copia il codice</button>
    <div id="status"></div>
    <script>
      const token = ${JSON.stringify(token)};
      const btn = document.getElementById('copyBtn');
      const status = document.getElementById('status');
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(token);
          status.textContent = 'Copiato! Ora vai su WhatsApp e incollalo in un messaggio.';
        } catch (err) {
          status.textContent = 'Non ho potuto copiare automaticamente: tieni premuto sul testo qui sotto e scegli Copia.';
          const pre = document.createElement('pre');
          pre.style.whiteSpace = 'pre-wrap';
          pre.style.wordBreak = 'break-all';
          pre.style.background = '#262B30';
          pre.style.padding = '12px';
          pre.style.borderRadius = '8px';
          pre.style.marginTop = '12px';
          pre.textContent = token;
          status.after(pre);
        }
      });
    </script>
  `);
}
