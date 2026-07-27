# AI Receptionist — primo scheletro

Questo e' il "walking skeleton": la catena piu piccola possibile che
attraversa tutti gli strati del sistema. Un messaggio WhatsApp arriva,
il modello consulta il Google Calendar vero, e risponde. Niente
configurazione dinamica, niente scrittura sul calendario, niente
whitelist: quelle arrivano nei prossimi anelli, uno alla volta.

## 0. Installazione

```bash
npm install
cp .env.example .env.local
```

Poi compila `.env.local` seguendo i passi qui sotto, nell'ordine.

## 1. Gemini (Google AI Studio)

1. Vai su https://aistudio.google.com/ e crea una API key (livello
   gratuito, nessuna carta di credito richiesta).
2. Incollala in `.env.local` come `GEMINI_API_KEY`.
3. Controlla nella stessa pagina quale modello Flash e' attualmente nel
   livello gratuito e aggiorna `GEMINI_MODEL` se il nome e' cambiato.

## 2. Google Calendar (OAuth in modalita Testing)

1. Su https://console.cloud.google.com/ crea un progetto, attiva
   **Google Calendar API**.
2. In "Schermata di consenso OAuth": tipo **Esterno**, stato
   **Testing**, e aggiungi il tuo account Google tra gli "utenti di
   test". In questa modalita non serve la verifica pubblica di Google.
3. In "Credenziali", crea un **ID client OAuth** di tipo "App web",
   con URI di reindirizzamento `http://localhost:3000/api/google/callback`.
4. Copia `client_id` e `client_secret` in `.env.local`.
5. Avvia il progetto (`npm run dev`) e apri nel browser
   `http://localhost:3000/api/google/auth`.
6. Accetta il consenso: verrai rimandato a `/api/google/callback`, che
   mostra un JSON con `refresh_token`. Copialo in `.env.local` come
   `GOOGLE_REFRESH_TOKEN`.

Questo ti dà accesso, per ora, al tuo calendario personale — perfetto
per il primo test su te stesso, come discusso.

## 3. WhatsApp (sandbox Meta for Developers)

1. Crea un'app su https://developers.facebook.com/, aggiungi il
   prodotto **WhatsApp**.
2. Nella sezione "API Setup" trovi un numero di test gia pronto:
   copia `Temporary access token` e `Phone number ID` in `.env.local`.
3. In "To" registra il tuo numero personale come destinatario di test
   (arriva un codice OTP di verifica).
4. Scegli tu stesso una stringa a caso per `WHATSAPP_VERIFY_TOKEN` in
   `.env.local` — dovrai reinserire lo stesso valore al passo 6.
5. Esponi il tuo server locale con un tunnel, ad esempio:
   ```bash
   ngrok http 3000
   ```
6. Nella dashboard Meta, sezione "Configuration" del prodotto
   WhatsApp, imposta come Callback URL
   `https://<il-tuo-tunnel>.ngrok-free.app/api/whatsapp/webhook` e
   come Verify token lo stesso valore scelto al passo 4. Meta chiamera'
   la GET di verifica automaticamente.
7. Iscriviti al campo `messages` nei webhook.

## 4. Primo test

Con `npm run dev` attivo e il tunnel collegato, scrivi dal tuo telefono
al numero di test: qualcosa come *"sei libero domani alle 15 per un
taglio?"*. Il modello dovrebbe consultare il tuo calendario vero e
risponderti di conseguenza.

## Test automatici

```bash
npm test
```

Per ora copre solo `parseIncomingMessage` — il punto piu delicato da
sbagliare, perche' se il parsing del webhook si rompe silenziosamente
nessun messaggio arriva mai al motore.

## Cosa manca di proposito

Nessuna scrittura sul calendario, nessuna conferma esplicita prima di
agire, nessuna configurazione di servizi/orari, nessuna whitelist,
nessuna persistenza dello stato conversazione (Supabase e' collegato
ma non ancora usato). Sono i prossimi anelli, in quest'ordine:

1. Scrittura dell'evento sul calendario, con conferma esplicita prima
   di eseguire.
2. Configurazione minima (servizi, durate, orari) al posto dei valori
   hardcoded nel prompt di sistema.
3. Stato della conversazione su Supabase, cosi il modello ricorda cosa
   e' successo nei messaggi precedenti.
4. La whitelist e il protocollo di escalation verso il professionista.
