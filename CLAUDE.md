# M-Barber — contesto di progetto

(Nome del repository/progetto aggiornato da "AI Receptionist" a
"m-barber": il nome interno non e' mai stato quello che gli utenti
vedono — la PWA installata si chiama gia' "M-Barber App", con il proprio
`id`/`start_url` separati, invariati da questo rename. Il vecchio nome
rifletteva l'ambizione originale di un motore riusabile su piu' saloni;
oggi il progetto e' concretamente specifico per questo salone, il nuovo
nome lo riflette.)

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
servizio dalla dashboard.

Correzione a una nota precedente di questo stesso paragrafo: qui si
diceva che la dashboard admin non avesse autenticazione. Non e' (piu')
vero, verificato leggendo `middleware.ts` — ne' `/` ne' `/impostazioni`
sono in `PUBLIC_PATHS`, quindi chi non ha una sessione Supabase Auth
valida viene rediretto a `/login`, con lo stesso comportamento coperto
esplicitamente dai test di `middleware.test.ts` (incluso il caso limite
"Supabase non risponde in tempo → trattato come non autenticato",
dall'incidente descritto piu' sotto). La nota era rimasta scritta cosi'
da una fase iniziale del progetto e non era mai stata aggiornata dopo
che il login admin era stato davvero implementato — un caso reale di
documentazione non piu' fedele al codice, non solo un rischio teorico.

Con `NOTIFY_OWNER_ENABLED=false`, gli avvisi di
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

La sezione "Prossimi appuntamenti" della dashboard (`app/page.tsx`) e' ora
un riquadro "vivo", non piu' solo link a Calendar + avviso duplicati:
mostra le ultime 5 righe confermate toccate (create o spostate,
`lib/recentAppointments.ts` + `listRecentAppointments` in
`lib/appointments.ts`, ordinate per `updated_at` decrescente), con un
puntino ambra pulsante sulle righe toccate nelle ultime 12h e un
contatore "N nuove" accanto al titolo. Deliberatamente NON un elenco
completo delle prenotazioni: resta un complemento al link Calendar, non
un sostituto (principio del progetto). Un tentativo di polling
client-side (fetch periodico ogni 15-20s) e' stato scartato dopo essersi
rivelato inaffidabile in sviluppo (il fetch riusciva sempre, ma
l'aggiornamento non si vedeva mai senza un refresh manuale, causa non
isolata con certezza — non riprovarci prima di capire perche' falliva).
La soluzione finale usa Supabase Realtime (sottoscrizione push via
websocket ai cambiamenti della tabella `appointments`, componente client
`RecentAppointments`), non un timer: quando la tabella cambia, il
riquadro ricarica la cima della lista e anima in ingresso (scivolamento
da destra + bagliore ambra che si dissolve, keyframe `row-enter` in
`tailwind.config.ts`) solo le righe davvero nuove.

Attivare Realtime ha richiesto due passaggi infrastrutturali mai fatti
prima, entrambi verificati empiricamente riga per riga prima di scrivere
codice: (1) la tabella `appointments` non era aggiunta alla pubblicazione
`supabase_realtime` (Database → Publications su Supabase, "0 tables" —
nessun evento arrivava nemmeno con la service role key, che pure bypassa
RLS); (2) anche da autenticato, leggere `appointments` restituiva zero
righe finche' non e' stata creata una policy RLS di sola lettura
(`create policy ... for select to authenticated using (true)` — `using
(true)` perche' oggi c'e' un solo salone, da restringere per
`business_id` al momento del multi-tenant).

Due bug reali (non solo di ambiente) trovati e corretti in questo ciclo.
Il primo, di produzione: importare da `lib/appointments.ts` in un
componente client porta con se', per transito, `lib/supabase.ts` — il
client con la service role key — che webpack include allora nel bundle
del browser, dove quella variabile d'ambiente non esiste (solo le
`NEXT_PUBLIC_*` arrivano al client): crash reale in browser ("Error:
supabaseKey is required"), non solo nei test. Corretto separando la
forma pura dei dati (`RecentAppointmentItem`, le colonne della query, il
mapper riga→oggetto) in `lib/recentAppointments.ts`, senza alcuna
dipendenza da Supabase — importato sia dal server (service role) sia dal
client (`lib/supabaseBrowser.ts`, anon key). Il secondo, piu' sottile:
Supabase autorizza i `postgres_changes` di un canale al momento
dell'ingresso, con il token presente in quel momento — impostarlo dopo
non riautorizza retroattivamente un canale gia' unito. La sessione del
componente client arriva dai cookie in modo asincrono (via
`createBrowserClient`); il canale si sottoscriveva prima che quella
sessione fosse pronta, quindi si univa come anonimo (RLS bloccava tutto,
zero eventi consegnati, pur mostrando "SUBSCRIBED" — nessun errore
visibile). Corretto aspettando esplicitamente `supabase.auth.getSession()`
e chiamando `supabase.realtime.setAuth(token)` prima di sottoscrivere,
invece di fidarsi del solo aggiornamento automatico interno di
supabase-js.

Trovato per caso durante la verifica dal vivo, non un sospetto: 4 righe
confermate su Supabase risultavano gia' cancellate su Google Calendar
(verificato incrociando ogni `calendar_event_id` via l'API Calendar) —
avanzi di test di sessioni precedenti, cancellati direttamente su
Calendar senza mai passare dal bot. Corrette a mano (status impostato a
`cancelled`), ma il problema di fondo resta apertamente non risolto: il
meccanismo "ATTENZIONE" esistente (vedi sopra) copre solo il caso in cui
il bot stesso scrive e Calendar/Supabase finiscono disallineati nello
stesso turno — non copre affatto una cancellazione o uno spostamento
fatti direttamente su Calendar in un momento qualsiasi, che e' esattamente
il modo in cui il prodotto vuole che il professionista lavori. Sia
`findActiveAppointments` (reschedule/cancel via WhatsApp) sia questo
nuovo riquadro condividono lo stesso punto cieco. Da affrontare come
piano dedicato, non come correzione veloce.

Indicatore WhatsApp rimosso temporaneamente da "Sta funzionando?"
(`StatusBanner`, `getSystemStatus` in `lib/systemStatus.ts`): quel canale
non e' in uso in questa fase (i test di questo ciclo sono passati tutti
per la chat web). `checkWhatsAppConnection` resta intatta in
`lib/whatsapp.ts`, semplicemente non piu' chiamata — va solo
reintrodotta in entrambi i punti quando si riprende a usare WhatsApp.

`checkCalendarConnection` (usata da `getSystemStatus` ad ogni caricamento
della Home) costruiva un `OAuth2Client` nuovo ad ogni chiamata invece di
riusare la cache del token gia' esistente per `askReceptionist` — causa
concreta di ~250-500ms evitabili misurati ad ogni navigazione verso Home.
Riceve ora un `CalendarClient` gia' autenticato, costruito una volta in
`app/page.tsx` con la stessa cache su `businesses` (`getAuthenticatedGoogleClient`
+ `updateGoogleTokenCache` in `lib/businesses.ts`). Aggiunta anche
un'animazione di uscita (`row-exit`, speculare a `row-enter`) al riquadro
live della dashboard: una prenotazione cancellata scivola via invece di
scomparire di scatto, guidata dall'evento `DELETE` di Realtime.

`askReceptionist` (`lib/ai.ts`) ritorna ora `{ reply, awaitingConfirmation,
bookingConfirmed }` invece di solo testo. `awaitingConfirmation` e' lo
stesso valore gia' persistito (`pendingProposal !== null`), nessuna logica
duplicata. `bookingConfirmed` segue lo stesso principio di `forcedReply`
(principio 7): valorizzato solo dopo una scrittura reale riuscita su
book/reschedule/cancel, mai dedotto dal testo del modello — passato
attraverso il tipo `ToolOutcome` per reschedule/cancel, inline per book.
La chat web (`app/chat/page.tsx`) usa questi due campi per due pillole
rapide ("Si, confermo" / "No, altro orario", stile pillola gia' usato in
`AvailabilityForm`) sotto l'ultimo messaggio in attesa di risposta, e per
una card verde (Zilla Slab + JetBrains Mono, animazione `confirm-glow`)
al posto del fumetto quando una prenotazione e' stata davvero
creata/spostata/cancellata. Aggiunto anche un piccolo avatar sui messaggi
assistant, riusando l'icona della PWA (nuova icona su `public/icon-192.png`/
`icon-512.png`, generata da un SVG fornito via Playwright — nessuno
strumento di conversione SVG→PNG disponibile sul sistema — sostituisce
quella precedente per entrambi i manifest, `/` e `/chat`).

Bug reale trovato durante la verifica dal vivo di quanto sopra, ora
corretto: quando Gemini restituisce piu' function call parallele nella
stessa risposta (es. `provide_client_name` + `check_availability`
insieme, cosa che il modello fa spesso quando un cliente nuovo fornisce
il nome dopo aver chiesto un orario), il ciclo in `askReceptionist`
eseguiva solo `result.functionCalls?.[0]` — la seconda chiamata veniva
scartata in silenzio, mai eseguita davvero. Il modello, credendo di
averla gia' chiamata, al giro successivo ne inventava l'esito in prosa
(es. testo letterale `"response:default_api:check_availability{available:true}"`
mostrato al cliente) invece di leggere un risultato vero — piu' serio del
solo testo malformato: in quello scenario il calendario non veniva mai
davvero consultato, in violazione dei principi 4 e 5. Riprodotto in modo
deterministico con `scripts/debug-chat.ts` e logging temporaneo di
`result.functionCalls`/`result.text` ad ogni giro (poi rimosso).

Il ciclo ora gestisce tutte le function call di ogni risposta (non solo
la prima), eseguite in ordine, con tutte le `functionResponse` rimandate
insieme in un solo `chat.sendMessage` per giro. `clientName` si aggiorna
subito se `provide_client_name` e' tra le chiamate del giro (l'ordine
delle chiamate nell'array e' rispettato, quindi una `book_appointment`
successiva nello stesso giro vede gia' il nome appena fornito, invece di
bloccarsi sul cancello). `isFirstToolCallThisTurn` resta vero per
l'intero primo giro (si azzera una sola volta, dopo aver rimandato tutte
le sue `functionResponse`), non per singola chiamata al suo interno.
`MAX_TOOL_CALLS_PER_TURN` continua a contare chiamate singole, non giri:
il tetto viene verificato solo prima di iniziare un nuovo giro, non a
meta' di uno gia' avviato — un giro che lo supera viene comunque
completato per intero (mai una `functionResponse` mancante per una
chiamata gia' eseguita per davvero, che e' esattamente la classe di bug
qui corretta). Uno strumento non riconosciuto nello stesso giro (non
dovrebbe succedere: Gemini e' vincolato ai tool dichiarati) riceve ora un
errore invece di interrompere il giro a meta' e perdere le
`functionResponse` delle chiamate precedenti gia' eseguite.

Prima autenticazione per i clienti finali (non il professionista):
minimale, appoggiata sulla tabella `clients` gia' esistente, **non**
Supabase Auth. Nessuna verifica del numero di telefono — chi scrive un
numero e una password viene considerato quella persona, stesso livello
di fiducia gia' presente su WhatsApp e sulla chat web. Password sempre
hashate con `bcryptjs` (mai in chiaro), mai una libreria dedicata gia'
presente nel progetto prima di questo ciclo. Sessione distinta da quella
admin: un token firmato HMAC-SHA256 (`lib/clientSession.ts`, solo Web
Crypto API — nessuna libreria JWT, funziona identico sia nel middleware
che gira su Edge runtime sia nelle Server Action su Node runtime),
cookie `client_session` mai confuso con i cookie `sb-*` di Supabase
Auth. `middleware.ts` tratta `/account/*` come un ramo completamente
indipendente da quello admin: due controlli separati, nessuno dei due
puo' soddisfare l'altro (verificato con test espliciti in entrambe le
direzioni).

Durante la progettazione, controllando i dati reali prima di scrivere
codice, trovato un bug reale (non solo teorico) in `normalizePhone`
(`lib/schemas.ts`): faceva solo lo strip delle cifre non numeriche, senza
canonicalizzare il prefisso `+39`/`00`. La tabella `clients` aveva gia'
due righe per la stessa persona (`393664571614` e `3664571614`) proprio
per questo — corretto sia il codice (`normalizePhone` ora riconduce un
numero italiano "nudo" di 9-10 cifre al prefisso 39) sia il dato
(le due righe consolidate a mano su Supabase, storico verificato prima
di toccare qualunque riga: nessun'altra tabella referenziava quella
orfana). Rilevante per questo ciclo perche' la registrazione deve poter
riconoscere un numero che ha gia' scritto via WhatsApp/chat, indipendente
da come viene poi digitato nel form.

**Debito noto**: account cliente senza verifica del numero — accettato per
la fase di validazione, da rivedere prima di un lancio piu' ampio. Il
recupero password esiste ora (vedi piu' sotto, via email).

Dentro `/account`, dopo il login, un flusso di prenotazione a bottoni
(`app/account/prenota/`) che bypassa deliberatamente il motore AI: tre
schermate (servizio → agenda del giorno con navigazione avanti/indietro
che salta i giorni di chiusura fissa del salone → conferma), tutte
implementate come Server Component + Server Actions (`actions.ts`) che
chiamano direttamente `lib/calendar.ts`/`lib/appointments.ts`/
`lib/whatsapp.ts` — mai `askReceptionist`, mai Gemini. Per renderlo
possibile senza duplicare logica, tre funzioni che vivevano solo dentro
`lib/ai.ts` sono state estratte ed esportate verso i moduli engine-agnostic
gia' esistenti: `checkDayAvailability`/`overlapsBreak`/`hasEnoughNotice`/
`addMinutesIso` in `lib/calendar.ts`, `notifyOwner`/`isNotifyOwnerEnabled`
in `lib/whatsapp.ts` — un solo posto dove vive ciascun calcolo, riusato sia
dal motore conversazionale sia da questa UI. Il telefono usato per
scrivere la prenotazione viene sempre dal cookie di sessione verificato
(`lib/clientSession.ts`), mai da un parametro passato dal client. Stesso
controllo di preavviso minimo del motore (`hasEnoughNotice`); la
prevenzione doppie prenotazioni e' equivalente ma non identica: il motore
conversazionale si fida di una proposta in sospeso appena verificata
(`pendingProposal`, stato che qui non esiste), questo flusso invece
riverifica la disponibilita' dello slot specifico (`checkAvailability`)
subito prima di scrivere, cosi' un'agenda rimasta aperta un po' o una
prenotazione concorrente non porta comunque a un doppio appuntamento.
Il nome dell'evento usa `clients.name` quando gia' noto (raccolto in
registrazione), altrimenti ricade sul numero di telefono — lo stesso caso
residuale gia' previsto quando e' stato aggiunto il nome alla
registrazione.

Coperto da test automatici (Server Actions con le dipendenze esterne
mockate, componente React con Testing Library, build di produzione
pulita) ma non ancora da una verifica end-to-end dal vivo contro il
Calendar/Supabase reali — a differenza dei cicli precedenti (auth
cliente, riquadro "vivo"), quella verifica live va eseguita con
un'esplicita conferma dell'utente prima di creare un vero evento reale,
non autonomamente.

La schermata post-login (`/account`) e' ora una vera dashboard, non piu'
solo un saluto: "Prossimo appuntamento" (card in evidenza, badge
"Oggi"/"Domani" quando pertinente) e "Prenotazioni" (le altre
prenotazioni future, card piu' semplici). Entrambe le sezioni leggono
`findActiveAppointments` (`lib/appointments.ts`, ora esportata — stessa
query gia' usata da reschedule/cancel per il motore AI, mai duplicata):
ordina per `start_time` crescente, quindi il primo elemento e' sempre il
prossimo appuntamento in ordine cronologico, non l'ultimo creato — una
prenotazione appena completata dal flow a bottoni compare al suo posto
nella lista quando si torna alla dashboard, non necessariamente in testa.
Stato vuoto esplicito (bordo tratteggiato + CTA) quando non c'e' nessuna
prenotazione futura.

Navigazione spostata in un drawer (`app/components/AccountSidebar.tsx`,
scorre da sinistra sopra un scrim, si chiude toccando lo scrim o una
voce), aperto da un hamburger in una barra in alto condivisa tra
dashboard e prenotazione (`app/components/AccountShell.tsx`, montato in
entrambe le pagine — un solo posto dove vive questo guscio). La voce
"Prenota tramite chat" e' l'unico ingresso alla chat Gemini imbottigliata
in un overlay (`ChatWidget`, ora un componente controllato: niente piu'
un floating action button proprio ne' uno stato interno, lo stato
open/close vive in `AccountShell` — prima esisteva anche un FAB
indipendente in `BookingFlow`, rimosso apposta per non avere due ingressi
alla stessa cosa).

`public/sw.js` aveva un handler `fetch` deliberatamente vuoto (nessuna
cache, mai — solo per soddisfare il requisito minimo di installabilita'
PWA su Chrome/Android): PWABuilder lo segnalava come service worker
senza funzionalita' offline, bloccando la generazione di un pacchetto
per gli store. Estesa con una cache reale ma ristretta a due categorie
sicure, per non intaccare il principio che l'ha reso vuoto finora (dati
in tempo reale, mai una copia vecchia): (1) gli asset di Next.js sotto
`/_next/static/` (percorso con hash del contenuto, quindi cache-first
senza rischio di servire qualcosa di obsoleto), popolati in cache alla
prima richiesta reale, non precaricati a build time — nessuna
integrazione con l'hashing dei chunk di Next; (2) `public/offline.html`
(pagina statica autonoma, nessuna risorsa esterna), precaricata
all'installazione e mostrata solo quando la rete non risponde a una
navigazione, mai una versione vecchia della pagina vera. Le pagine
dinamiche (dashboard, area cliente) restano sempre network-only, come
prima. Bug reale trovato mentre si implementava: ne' `/sw.js` ne' il
nuovo `/offline.html` erano nella whitelist di `middleware.ts` — un
cliente senza sessione admin li avrebbe visti rediretti a `/login`,
quindi `cache.addAll` in fase di installazione avrebbe precaricato la
risposta di redirect invece della pagina offline vera. Aggiunti
entrambi a `PUBLIC_PATHS`.

Bug reale trovato in produzione subito dopo aver mergiato il recupero
password via email (vedi sopra): il primo test dal vivo falliva in
silenzio, nessuna email mai mandata. Causa confermata nei log Vercel
(`get_runtime_errors`): `generatePasswordResetCode` (`lib/clients.ts`)
falliva su `PGRST204 — Could not find the 'reset_code_expires_at' column
of 'clients' in the schema cache`. La colonna non era mai stata creata
davvero su Supabase in produzione (l'SQL manuale di quel ciclo non era
stato eseguito, nonostante fosse stato confermato come fatto) — non un
problema di cache di PostgREST. Risolto rieseguendo l'`alter table` con
`add column if not exists` per entrambe le colonne (`reset_code_hash`,
`reset_code_expires_at`) piu' `notify pgrst, 'reload schema'`, verificato
poi con un secondo test dal vivo che ha completato l'invio senza errori
nei log.

**Debito noto**: l'email di recupero (account Gmail dedicato appena
creato, vedi sopra) arriva nella cartella spam del destinatario —
confermato con un test reale. Non e' un bug di codice: un mittente SMTP
nuovo, senza storico di invii ne' dominio verificato, parte con
reputazione zero presso i filtri antispam — la stessa limitazione (nessun
dominio proprio) gia' discussa quando si e' scartato Resend a favore di
Gmail SMTP. Migliora da solo con l'uso (e se i destinatari segnano
l'email come "non spam"); risolvibile in modo strutturale solo con un
dominio verificato e un invio SPF/DKIM/DMARC allineato — da rivalutare
se il volume di invii cresce.

Bug reale corretto: una nuova prenotazione (sia dal flusso a bottoni
`/account/prenota` sia dalla chat AI) avvisava il professionista solo via
`notifyOwner` (WhatsApp) — canale gia' disattivato in produzione
(`NOTIFY_OWNER_ENABLED` non impostato, vedi sopra), quindi nessuna
notifica arrivava mai per una prenotazione vera, mentre cancellazione ed
eliminazione account nell'area cliente usavano gia' `notifyOwnerPush`
(notifiche push reali, funzionanti). Estesa la stessa `notifyOwnerPush`
anche alla creazione: sostituita del tutto in `app/account/prenota/actions.ts`
(stesso schema gia' adottato da `app/account/actions.ts` per
cancellazione/eliminazione), aggiunta accanto a `notifyOwner` in
`lib/ai.ts` (lasciata intatta li', nel caso WhatsApp venga riattivato in
futuro — vedi "Debiti noti" per la scelta di non rimuoverla).

Seconda funzionalita' di questo ciclo, **superata e sostituita nello
stesso ciclo** (vedi sotto il motivo): una prima versione lasciava il
cliente scegliere uno slot occupato specifico e mettersi "in coda" solo
per quello (tabella `waitlist_entries`, bottone "Avvisami" sulla griglia
oraria completa in `BookingFlow.tsx`, sezione "Lista d'attesa" nella Home
cliente). Su richiesta esplicita del professionista, rimossa del tutto:
non deve essere una scelta del singolo cliente per un singolo slot, ma un
avviso automatico a chiunque abbia le notifiche attive, per qualunque
slot si liberi, da qualunque flusso. `BookingFlow.tsx` e' quindi tornato a
mostrare solo gli slot liberi (mai quelli occupati) e il calendario
mensile disabilita di nuovo i giorni pieni, esattamente come prima di
questo ciclo — nessuna delle due modifiche aveva piu' senso senza la coda
personale che le aveva motivate.

Quello che resta, **notifica broadcast "si e' liberato un posto"**:
quando uno slot si libera — cancellazione o spostamento fatto dal cliente
(via app o via chat AI) o dal professionista direttamente su Google
Calendar (lo stesso punto cieco gia' documentato sopra per "ATTENZIONE")
— tutti i clienti con le notifiche push attive lo ricevono, non solo chi
lo stava aspettando. `broadcastFreedSlot` (`lib/webPush.ts`) e' il punto
unico: verifica il preavviso minimo del salone (un posto liberato a due
minuti dall'inizio non e' realisticamente prenotabile, l'avviso sarebbe
solo rumore), poi manda il push a `listSubscriptionsForAllClientsOfBusiness`
(`lib/pushSubscriptions.ts`, tutte le iscrizioni con un numero di telefono
valorizzato, filtrate per `business_id` — stesso principio di sicurezza
gia' applicato a `listSubscriptionsForBusiness`, per non ripetere la fuga
di dati gia' corretta in passato). Il link della notifica porta a
`/account/prenota?giorno=<dayKey>`: solo il giorno, non un servizio o un
orario precisi — la notifica e' generica, non sappiamo quale servizio il
cliente vorra' ne' se lo slot esatto sia ancora libero al tocco, quindi
lascia scegliere servizio e orario dalla vera disponibilita' del giorno
(validato da `PrenotaPage` come gia' faceva per `?servizio`: formato,
non nel passato, altrimenti ignorato — mai un flusso rotto).

Chiamata direttamente, non tramite coda, in ogni punto dove il codice
stesso libera davvero uno slot: `cancelClientAppointmentAction` e il
ciclo di cancellazione in `deleteClientAccountAction`
(`app/account/actions.ts`), `cancel_appointment` e `reschedule_appointment`
(`lib/ai.ts`, per lo spostamento sul VECCHIO orario, quello liberato — il
nuovo e' appena stato occupato). Questi coprono tutto cio' che passa dal
nostro codice, ma non un professionista che cancella o sposta un
appuntamento direttamente su Calendar, che nessuna di queste chiamate
puo' vedere. Per quello resta un controllo periodico reale: il cron
`app/api/cron/waitlist-check` (nome della cartella rimasto tale e quale
— non piu' accurato, ma cambiarlo avrebbe richiesto un terzo giro di
riconfigurazione manuale del job pg_cron su Supabase, solo per
un'etichetta) scorre ora gli appuntamenti davvero confermati
(`listConfirmedAppointments`) invece di una coda di richieste: per
ognuno ancora "confermato" da noi ma libero su Calendar, lo allinea alla
realta' (`cancelAppointmentRecord` + un evento `logAppointmentEvent` con
`actor: 'admin'`, correggendo cosi' anche il disallineamento, non solo
segnalandolo) e manda il broadcast. Stesso meccanismo pg_cron + pg_net di
`appointment-hour-reminder` (ogni ~10 minuti, non Vercel Cron — il piano
Hobby non permette crons piu' frequenti di uno al giorno); un controllo
Calendar per appuntamento, non raggruppato per giorno — con i volumi di
un salone l'ottimizzazione non sembrava valere la complessita' in piu'.

Estratta in questo stesso ciclo `getAuthenticatedCalendarForBusiness`
(`lib/businesses.ts`): prima duplicata identica in
`app/account/actions.ts` e `app/account/prenota/actions.ts` (costruzione
del client Calendar autenticato + persistenza della cache del token in
caso di refresh), ora un solo posto — il nuovo cron ne aveva bisogno una
terza volta, occasione per consolidarla invece di copiarla ancora.

Aggiunta subito dopo, su richiesta esplicita del professionista: senza un
invito esplicito, un cliente non aveva motivo di attivare mai le notifiche
push (finora attivabili solo dal profilo, pensate li' per i promemoria
appuntamento) — quindi non riceveva nemmeno il broadcast "si e' liberato
un posto", pur essendo gia' iscritto a tutti gli effetti alla stessa
tabella che lo alimenta. Nuova card **`FreedSlotAlertCard`** in Home
cliente (`app/account/page.tsx`, tra "Altri appuntamenti" e "Prenota di
nuovo" — scartata l'idea di una quarta tessera nella griglia "Prenota di
nuovo": quelle sono servizi prenotabili veri, una tessera "mettiti in
coda" in mezzo sarebbe sembrata un servizio anche lei pur comportandosi in
modo completamente diverso), bottone "Mettimi in coda" con testo "Ti
avviseremo quando si libera il primo posto disponibile" a conferma
avvenuta. **Non e' una seconda coda**: e' la stessa identica iscrizione
push gia' esistente (`subscribeClientToPushAction`, la stessa tabella
`push_subscriptions` filtrata per `business_id` gia' usata da
`broadcastFreedSlot`) — chi la attiva qui la vede attiva anche nel
profilo, e viceversa, e disattivarla da un posto la disattiva ovunque;
nessuno stato "in coda" separato da tracciare, coerente con l'aver tolto
la lista d'attesa personale con la propria tabella dedicata. Il
boilerplate del Push API (stato dell'iscrizione, richiesta permesso,
`pushManager.subscribe`) e' stato estratto dal gia' esistente
`PushNotificationToggle` in un hook condiviso (`usePushSubscription`,
`app/components/`) invece di duplicarlo: `PushNotificationToggle` (usato
nel profilo, sia cliente sia professionista) e `FreedSlotAlertCard`
(Home cliente) sono ora due presentazioni diverse sullo stesso stato,
nessuna delle due logica push duplicata.

Bug reale in produzione, segnalato da piu' clienti ("il codice di
recupero non mi arriva"): non era lo spam ne' Gmail, ma clienti
registrati prima che l'email diventasse obbligatoria, con `email` NULL
su `clients` — `generatePasswordResetCode` non trovava nessuna riga e
rispondeva comunque "ok" (giusto, mai rivelare se un'email e'
registrata), senza lasciare nessuna traccia nei log. Diagnosticato solo
a mano su Supabase. Ora: log lato server distinti (email non trovata,
account senza password, errore Supabase — prima ignorato in silenzio —,
codice inviato), con l'email mascherata; avviso `MissingEmailCard` in
Home cliente per chi non ha ancora l'email (stesso `EmailSettingsForm`
del profilo); frase generica nella pagina di recupero ("controlla nello
spam / se non hai mai inserito un'email, contatta il salone"). Per un
cliente gia' bloccato fuori, la procedura manuale e' azzerare
`password_hash` (e i campi `reset_code_*`) sulla sua riga, cosi' puo'
rifare la registrazione con lo stesso numero — mai cancellare la riga,
che porterebbe via storico e appuntamenti.

"Mettimi in coda" ora si puo' disattivare ("Non avvisarmi più" su
`FreedSlotAlertCard`), su richiesta del professionista: prima, una volta
in coda, gli avvisi arrivavano per sempre. Non passa dall'iscrizione
push, per due motivi: la stessa iscrizione serve ai promemoria
appuntamento (disattivarla li spegnerebbe), e `usePushSubscription` la
riattiva da solo se il permesso del browser e' ancora concesso. Serve
invece una preferenza per cliente, colonna `clients.freed_slot_alerts`
(default `true`, nessun cambiamento per chi e' gia' in coda), letta da
`broadcastFreedSlot`, che salta chi l'ha disattivata. Se quella lettura
fallisce, non avvisa nessuno (meglio un avviso perso che uno mandato a
chi ha chiesto di non riceverlo). Colonna da creare a mano su Supabase
prima del deploy: `alter table clients add column if not exists
freed_slot_alerts boolean not null default true;` — stesso rischio gia'
successo con `reset_code_expires_at` se l'SQL non viene davvero eseguito
(qui il broadcast si fermerebbe per tutti, senza errori visibili al
cliente).

"Prossimo appuntamento" in Home cliente e' ora un biglietto
(`NextAppointmentTicket`, stile carta d'imbarco): stessi dati di prima
(`findActiveAppointments`), piu' un conto alla rovescia dal vivo
(`Countdown`, "--" fino al mount per non avere errori di idratazione tra
orologio server e telefono) e "Aggiungi al calendario". Quest'ultimo e'
un `<a>` verso una route vera, `app/account/calendario/[id]/route.ts`,
non un blob generato nel browser: su iOS Safari e' l'unico modo
affidabile perche' il telefono proponga "Aggiungi al calendario". La
route riverifica la sessione e che l'appuntamento sia di quel cliente
(404 altrimenti), e genera il file con `buildIcsEvent` (`lib/icsEvent.ts`,
nessuna libreria, orari in UTC, promemoria un'ora prima incluso). LOCATION
e' solo il nome del salone: nessun indirizzo configurato, non inventato.
Nello stesso ciclo, su richiesta del professionista, `FreedSlotAlertCard`
("Si libera un posto?") e' stata spostata dalla Home al profilo, sotto
"Notifiche".

## Prossimi anelli, in ordine

1. Whitelist esplicita e protocollo di escalation come logica vera,
   non solo istruzioni nel prompt.
2. Multi-tenant (più professionisti, ciascuno con la propria
   configurazione e il proprio calendario collegato).
3. Altri canali (voce, Instagram), come nuovi adattatori — la chat web
   e' gia' stata aggiunta come secondo adattatore reale (vedi "Stato
   attuale"), motore invariato.

Cancellazione/spostamento di un appuntamento esistente (`reschedule_appointment`/
`cancel_appointment`) e il flusso di prenotazione a bottoni in `/account`
sono gia' completi (vedi "Stato attuale") — non piu' in questa lista.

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
