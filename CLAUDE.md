# AI Receptionist — contesto di progetto

Questo file esiste perché tu (Claude Code) possa capire cosa stiamo
costruendo e perché, senza che l'utente debba rispiegarlo ogni volta.
Leggilo per intero prima di modificare codice.

## Cos'è, e cosa NON è

Un receptionist AI per professionisti che lavorano ad appuntamenti
(si parte dai parrucchieri, ma va progettato per essere
verticalizzabile su qualunque mestiere simile: estetiste,
fisioterapisti, barbieri, tatuatori...). Riceve messaggi da clienti,
capisce cosa vogliono, consulta il calendario reale del professionista
e prende decisioni nei limiti che gli sono concessi.

**Non è un gestionale.** Il professionista continua a usare il suo
Google Calendar esattamente come prima. Non costruire mai
un'interfaccia che lo sostituisca: se un giorno sembra necessaria,
è un segnale che va discusso con l'utente prima di scriverla, perché
va contro la premessa fondante del prodotto.

**Non è un chatbot per WhatsApp.** WhatsApp è solo il primo canale.
Il motore che ragiona non deve mai sapere su quale canale sta
parlando — telefonata, Instagram, sito web devono poter essere
aggiunti in futuro senza toccare la logica di decisione (vedi
architettura sotto).

## Principi architetturali non negoziabili

1. **Motore agnostico rispetto al canale.** Il motore riceve sempre lo
   stesso oggetto astratto (chi scrive, da quale canale, il testo, la
   conversazione) e produce sempre solo testo in risposta. Tutta la
   complessità di un canale specifico (parsing webhook, invio,
   eventualmente speech-to-text/text-to-speech per la voce) vive
   nell'adattatore di quel canale, mai nel motore.
2. **Motore agnostico rispetto al settore.** Nessuna riga di codice o
   di prompt deve contenere logica specifica da parrucchiere ("se il
   servizio è un taglio..."). Tutto ciò che distingue un settore da un
   altro — servizi, durate, operatori, regole di preavviso, politiche
   di cancellazione — vive nella configurazione, mai nel motore.
   Prima di aggiungere una regola, chiediti: "questa è una regola di
   questo salone, o una regola universale del reasoning?". Se è la
   prima, va in configurazione.
3. **Whitelist, non blacklist.** L'autonomia dell'assistente è definita
   come lista chiusa di ciò che PUÒ fare da solo (prenotare, proporre
   alternative, spostare, cancellare entro i termini configurati,
   rispondere a domande informative standard). Tutto ciò che non è
   esplicitamente nella whitelist va in escalation verso il
   professionista, di default. Non aggiungere mai un'azione autonoma
   per esclusione ("tanto questo caso non fa danni") — va aggiunta
   esplicitamente alla whitelist, con la stessa cura delle altre.
4. **Mai confermare prima di scrivere.** Prima di qualunque azione che
   modifica lo stato reale (creare, spostare, cancellare un
   appuntamento), l'assistente propone e aspetta un sì esplicito del
   cliente. Dopo l'esecuzione, verifica sempre l'esito reale prima di
   dire che è andata a buon fine — non dare mai per scontato che una
   scrittura sia riuscita.
5. **Mai inventare.** Se manca un'informazione (prezzo non
   configurato, servizio non a catalogo, dato che nessuno ha fornito),
   l'assistente lo dice onestamente. Non deve mai sembrare più
   competente di quanto i dati configurati gli permettano di essere.
6. **Whitelist esplicita anche per l'escalation.** L'escalation verso
   il professionista non è un solo controllo finale: può attivarsi in
   più punti del ciclo (ambiguità irrisolta, azione fuori whitelist,
   errore tecnico nell'esecuzione, reclamo o richiesta esplicita del
   cliente). Quando si attiva, il cliente va sempre avvisato che
   qualcuno lo ricontatterà — non deve mai restare senza risposta.
7. **Il testo finale non è mai più permissivo dell'esito reale.**
   Quando uno strumento restituisce un esito con un campo di stato
   (success, needsSeparateConfirmation, needsEscalation, o altri in
   futuro) relativo a un'azione che il cliente ha già confermato, il
   testo finale al cliente non va lasciato comporre liberamente al
   modello se l'esito non è un successo pieno: lo decide il codice
   (`forcedReply`), o va vincolato con un controllo esplicito prima
   dell'invio. Verificato con un bug reale: il modello tende a
   chiudere le conversazioni con un tono di successo a prescindere da
   cosa il tool abbia davvero restituito. Le eccezioni — domande di
   chiarimento, esiti che guidano il modello a continuare con un
   altro strumento — restano a testo libero, ma vanno documentate
   come tali caso per caso nel codice, mai assunte per default.

## Il ciclo di ragionamento del motore

Ad ogni messaggio (o evento proattivo, es. un promemoria pianificato),
il motore segue concettualmente questi passi:

1. Recupera contesto e stato della conversazione in corso.
2. Riconosce il cliente, se noto (storico, preferenze).
3. Classifica l'intento del messaggio.
4. Verifica se ha informazioni sufficienti — se no, fa UNA domanda di
   chiarimento e aspetta, non un interrogatorio.
5. Consulta calendario, configurazione e storico cliente.
6. Verifica se l'azione risultante rientra nella whitelist — se no,
   attiva l'escalation.
7. Formula una proposta concreta e aspetta conferma esplicita.
8. Esegue l'azione e verifica l'esito reale.
9. Risponde al cliente e aggiorna memoria/stato.
   Se il cliente cambia idea a metà (es. dopo il punto 7), si torna al
   punto 3 con il nuovo contesto — non è un errore, è conversazione
   normale.

## Stack

- Next.js 14, App Router (route handler per i webhook, non Pages
  Router)
- Supabase: Postgres per configurazione e stato, Auth per la futura
  dashboard, Realtime se servirà in futuro
- Tailwind per qualunque UI (dashboard di configurazione)
- Zod + React Hook Form per qualunque form nella dashboard
- Jest + Testing Library per i test — in particolare, tutto ciò che fa
  parsing di payload esterni (webhook) va sempre testato, è il punto
  più facile da rompere silenziosamente

## Stato attuale

La catena e' cresciuta oltre lo scheletro iniziale: webhook WhatsApp →
Gemini (via `@google/genai`) con due strumenti — `check_availability`
(sola lettura) e `book_appointment` (scrittura reale sul calendario,
solo dopo conferma esplicita del cliente in un messaggio separato dalla
proposta, e solo dopo aver verificato che la scrittura sia davvero
riuscita — principio 4). La cronologia della conversazione e' persistita
su Supabase (tabella `conversation_sessions`, una riga per numero di
telefono), non piu' tenuta in memoria di processo. Anche la
configurazione (servizi, durate, orari, granularita' della griglia di
prenotazione) vive su Supabase (tabelle `businesses`/`services`) invece
che hardcoded nel system prompt.

Questi tre anelli (scrittura calendario, stato conversazione persistito,
configurazione dinamica) sono completati, anticipando l'ordine originale
sotto. Lo stato persistito e' stato spostato prima della configurazione
dinamica non per comodita' ma per un rischio concreto: senza
persistenza, un deployment serverless futuro (piu' istanze, restart)
avrebbe perso la memoria della conversazione a meta' — verificato con un
test in cui la conversazione sopravviveva a un riavvio del processo.

Esiste anche una dashboard di configurazione (`/`, `app/page.tsx`):
informazioni del salone e servizi modificabili via Server Actions lato
server (mai la service role key nel client), prenotazioni confermate
in sola lettura.

Secondo canale reale, oltre WhatsApp: una chat web pubblica (`app/chat/
page.tsx`, nessun login — whitelist nel middleware insieme al webhook
WhatsApp), pensata per un QR in salone o un link condiviso. Prima
domanda: il numero di telefono del cliente, normalizzato alla stessa
chiave (solo cifre) gia' usata da WhatsApp, cosi' storico e prenotazioni
restano identici indipendentemente dal canale — nessuna modifica allo
schema dati. La route `app/api/webchat/route.ts` chiama `askReceptionist`
esattamente come il webhook WhatsApp (motore invariato, principio 1):
l'unica differenza e' che la risposta torna come testo diretto nella
risposta HTTP invece che via `sendWhatsAppMessage`. Entrambe le route
dichiarano `maxDuration = 30` (Vercel, piano Hobby): un turno che
incatena piu' round-trip verso Gemini e Google Calendar (es. uno slot
occupato seguito da `check_day_availability`) rischierebbe altrimenti il
tetto di default (10s) prima ancora di rispondere.

Notifiche WhatsApp al professionista disattivate per questa fase:
`NOTIFY_OWNER_ENABLED` (default `false`, whitelist esplicita — solo il
valore esatto `'true'` le riattiva) e' un cancello in `notifyOwner`
(`lib/ai.ts`) prima del tentativo di invio vero, senza toccare la logica
che decide quando notificare. Riattivabile cambiando la sola variabile
su Vercel, senza toccare codice.

Debiti noti: whitelist ed escalation restano solo istruzioni nel prompt,
non logica vera; una durata di servizio configurata male (non multipla
della granularita' dello slot) viene arrotondata per eccesso in
silenzio — solo un `console.warn`, ora almeno visibile modificando il
servizio dalla dashboard; e la dashboard stessa non ha autenticazione —
chiunque conosca l'URL puo' leggere e modificare configurazione e
servizi, e vedere le prenotazioni. Decisione consapevole per procedere
piu' in fretta in questa fase: va risolta prima di qualunque esposizione
pubblica del progetto. Con `NOTIFY_OWNER_ENABLED=false`, gli avvisi di
disallineamento calendario/bookkeeping (i messaggi "ATTENZIONE") non
sono visibili al professionista in nessun modo — solo nei log del
server, mai su WhatsApp: limite accettato per questa fase, da
riconsiderare quando si riattivano le notifiche.

Bug reale confermato in produzione (non un sospetto): timeout veri
(FUNCTION_INVOCATION_TIMEOUT, 30s+) su richieste della chat web che
completano un `book_appointment` reale. Causa strutturale confermata,
non solo sospettata: `getCalendarClient` (`lib/calendar.ts`) crea un
nuovo `OAuth2Client` a ogni chiamata (nessun access token in cache, solo
il refresh token), quindi rifà per intero lo scambio con
`oauth2.googleapis.com` a ogni singola chiamata che tocca il calendario
— non una volta per invocazione, ma una volta per ogni strumento
concatenato nello stesso turno (`check_availability`,
`check_day_availability`, di nuovo `check_availability`,
`book_appointment` possono voler dire 3-4 scambi OAuth in un solo
turno). Verificato con una chiamata reale end-to-end (non mockata):
in quel turno da 6.9s, gli scambi OAuth pesavano da soli quasi 900ms,
il resto diviso tra 4 chiamate Supabase (~1s totale) e le chiamate
Gemini (~4s totali, il costo maggiore anche cosi'). Aggiunto logging
per fase (inizio/fine di ogni fase, non un riepilogo a fine turno —
un vero timeout uccide il processo a meta', un riepilogo finale non
farebbe mai in tempo a stamparsi) per diagnosticare un futuro timeout
dai log invece di doverlo ricostruire a mano.

Entrambe le cause confermate sono state corrette. Regione Supabase
verificata: `eu-west-1` (Irlanda) contro `fra1` (Francoforte) delle
funzioni Vercel — paesi diversi, salto di rete reale su ognuna delle
chiamate Supabase per turno. `vercel.json` ora fissa `regions: ["dub1"]`
(Dublino = `eu-west-1`, la stessa identica region del progetto Supabase,
non solo la piu' vicina — disponibile anche sul piano Hobby, che sceglie
una singola region). Cache dell'access token OAuth implementata:
`getAuthenticatedGoogleClient` (`lib/googleAuth.ts`) riusa il token
salvato su `businesses.google_access_token`/`google_access_token_expires_at`
(letto nella stessa query di `loadBusinessConfig`, nessuna chiamata
Supabase in piu' per il caso cache valida; margine di sicurezza di 5
minuti prima della scadenza dichiarata da Google) invece di rifare lo
scambio OAuth ad ogni chiamata. Il client autenticato viene inoltre
costruito una sola volta per turno in `askReceptionist` (non piu' uno
per singola chiamata calendario): `lib/calendar.ts` non costruisce piu'
il proprio client in `checkAvailability`/`bookAppointment`/
`rescheduleAppointment`/`cancelAppointment`, lo riceve gia' pronto.
Verificato con due invocazioni reali separate (processi distinti, non
la stessa esecuzione): la prima (4 chiamate calendario in un turno) ha
fatto un solo scambio OAuth invece di 4; la seconda, subito dopo, ha
riusato la cache e non ne ha fatto nessuno. `NOTIFY_OWNER_ENABLED` in
produzione risulta non impostato (quindi disattivo, comportamento di
default): confermato dal professionista, nessuna azione necessaria li'.

Sospetto aperto, non confermato: un bug di produzione ha mostrato "oggi"
bloccato su una data vecchia per piu' giorni consecutivi, sopravvivendo
persino a una correzione esplicita del cliente in conversazione. La
causa concreta e verificabile — l'assenza di `timeZone: business.timezone`
nel calcolo di "oggi" in `buildSystemInstruction` (`lib/ai.ts`) — e' stata
trovata e corretta, con test che coprono esplicitamente il confine di
mezzanotte nel fuso del salone. Una ricerca esaustiva ha escluso qualunque
cache a livello di modulo o di build (le route handler POST non sono mai
pre-renderizzate staticamente in Next.js: e' strutturalmente impossibile
che "oggi" venga congelato in fase di build). Resta pero' un sospetto non
riprodotto e non confermato: che il modello, in una conversazione lunga,
tenda ad "ancorarsi" a una data che ha gia' menzionato lui stesso in un
turno precedente, ignorando la data corrente ricalcolata ad ogni
richiesta — un possibile bug di reasoning, non di calcolo. Deliberatamente
non e' stata aggiunta nessuna istruzione di prompt per mitigarlo: prima
si aspetta un secondo episodio riproducibile, per non correggere un
comportamento che potremmo star immaginando. Se ricompare, cercare in
questa direzione prima di ripetere la ricerca sul calcolo della data.

## Prossimi anelli, in ordine

1. Cancellazione/spostamento di un appuntamento esistente: oggi
   `book_appointment` sa solo creare, non modificare ne' disdire.
2. Whitelist esplicita e protocollo di escalation come logica vera,
   non solo istruzioni nel prompt.
3. Multi-tenant (più professionisti, ciascuno con la propria
   configurazione e il proprio calendario collegato).
4. Altri canali (voce, Instagram), come nuovi adattatori — la chat web
   e' gia' stata aggiunta come secondo adattatore reale (vedi "Stato
   attuale"), motore invariato.

## Cosa non fare, anche se sembra una scorciatoia ragionevole

- Non costruire una UI di calendario che sostituisca Google Calendar.
- Non scrivere logica specifica di settore nel motore o nel prompt di
  sistema condiviso — va in configurazione.
- Non far confermare all'assistente una prenotazione senza aver
  verificato che la scrittura sul calendario sia davvero riuscita.
- Non aggiungere azioni autonome "di fatto" senza inserirle
  esplicitamente nella whitelist.
- Non introdurre un secondo canale prima che quello WhatsApp sia
  solido — l'astrazione va progettata da subito, ma implementata un
  pezzo alla volta.
- Non importare mai `SUPABASE_SERVICE_ROLE_KEY` in un componente client
  (`"use client"`) o in codice eseguito nel browser: bypassa la RLS che
  protegge `conversation_sessions`. Va usata solo lato server.
