import type { Metadata } from 'next';

// Pagina pubblica statica, nessun dato dinamico: niente "use client",
// niente chiamata a Supabase. Whitelisted in middleware.ts (PUBLIC_PATHS)
// come /login e le altre pagine pubbliche — senza quella riga sarebbe
// stata rediretta al login admin, inutilizzabile come link pubblico.
export const metadata: Metadata = {
  title: 'Privacy — M-Barber',
  description: 'Informativa sulla privacy di M-Barber',
};

const sectionTitleClassName = 'font-heading text-lg text-ink';
const paragraphClassName = 'text-sm leading-relaxed text-ink/80';
const listClassName = 'list-disc space-y-1 pl-5 text-sm leading-relaxed text-ink/80';

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-8 p-6 sm:p-10">
      <header className="space-y-1 border-b border-hairline pb-6">
        <h1 className="font-heading text-2xl text-ink">Informativa sulla Privacy — M-Barber</h1>
        <p className="text-sm text-ink/60">
          <strong className="font-medium text-ink/80">Ultimo aggiornamento:</strong> 19 agosto 2026
        </p>
      </header>

      <section className="space-y-2">
        <h2 className={sectionTitleClassName}>1. Titolare del trattamento</h2>
        <p className={paragraphClassName}>
          Il Titolare del trattamento dei dati è M-Barber, contattabile all&apos;indirizzo email:{' '}
          <strong className="font-medium text-ink">s.matera@barr.digital</strong>
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={sectionTitleClassName}>2. Dati raccolti</h2>
        <p className={paragraphClassName}>
          Attraverso l&apos;app M-Barber raccogliamo esclusivamente i dati necessari per la gestione
          delle prenotazioni:
        </p>
        <ul className={listClassName}>
          <li>
            <strong className="font-medium text-ink">Dati identificativi</strong>: nome e cognome
          </li>
          <li>
            <strong className="font-medium text-ink">Dati di contatto</strong>: indirizzo email e/o
            numero di telefono
          </li>
          <li>
            <strong className="font-medium text-ink">Dati sulla prenotazione</strong>: servizio scelto,
            data e orario dell&apos;appuntamento, eventuali note lasciate dall&apos;utente
          </li>
        </ul>
        <p className={paragraphClassName}>
          Non raccogliamo dati di pagamento (i pagamenti, se previsti, avvengono direttamente in
          salone) e non utilizziamo strumenti di analisi, tracciamento o cookie di profilazione
          all&apos;interno dell&apos;app.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={sectionTitleClassName}>3. Finalità del trattamento</h2>
        <p className={paragraphClassName}>I dati raccolti sono utilizzati esclusivamente per:</p>
        <ul className={listClassName}>
          <li>Gestire e confermare le prenotazioni degli appuntamenti</li>
          <li>Contattare l&apos;utente in caso di modifiche, cancellazioni o promemoria relativi all&apos;appuntamento</li>
          <li>Rispondere a richieste di assistenza</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className={sectionTitleClassName}>4. Base giuridica</h2>
        <p className={paragraphClassName}>
          Il trattamento dei dati si basa sull&apos;esecuzione di un servizio richiesto dall&apos;utente
          (la prenotazione di un appuntamento) e, ove necessario, sul consenso esplicito fornito al
          momento della registrazione o della prenotazione.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={sectionTitleClassName}>5. Conservazione dei dati</h2>
        <p className={paragraphClassName}>
          I dati sono conservati per il tempo necessario a fornire il servizio richiesto e per
          adempiere a eventuali obblighi di legge. L&apos;utente può richiedere in qualsiasi momento
          la cancellazione dei propri dati, salvo obblighi di conservazione previsti dalla normativa
          vigente.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={sectionTitleClassName}>6. Condivisione dei dati</h2>
        <p className={paragraphClassName}>
          I dati raccolti non vengono venduti, ceduti o condivisi con terze parti per finalità
          commerciali. Possono essere trattati da fornitori tecnici (es. servizi di hosting)
          esclusivamente per il funzionamento tecnico dell&apos;app, nel rispetto della normativa sulla
          protezione dei dati.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={sectionTitleClassName}>7. Diritti dell&apos;utente</h2>
        <p className={paragraphClassName}>
          In conformità al Regolamento Generale sulla Protezione dei Dati (GDPR - Regolamento UE
          2016/679), l&apos;utente ha diritto a:
        </p>
        <ul className={listClassName}>
          <li>Accedere ai propri dati personali</li>
          <li>Richiederne la rettifica o l&apos;aggiornamento</li>
          <li>Richiederne la cancellazione (&quot;diritto all&apos;oblio&quot;)</li>
          <li>Opporsi al trattamento o richiederne la limitazione</li>
          <li>Richiedere la portabilità dei dati</li>
        </ul>
        <p className={paragraphClassName}>
          Per esercitare questi diritti è possibile scrivere a:{' '}
          <strong className="font-medium text-ink">s.matera@barr.digital</strong>
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={sectionTitleClassName}>8. Sicurezza dei dati</h2>
        <p className={paragraphClassName}>
          Adottiamo misure tecniche e organizzative adeguate per proteggere i dati personali da
          accessi non autorizzati, perdita o divulgazione.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={sectionTitleClassName}>9. Modifiche alla presente informativa</h2>
        <p className={paragraphClassName}>
          Questa informativa può essere aggiornata periodicamente. Eventuali modifiche saranno
          pubblicate su questa stessa pagina con indicazione della data di ultimo aggiornamento.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={sectionTitleClassName}>10. Contatti</h2>
        <p className={paragraphClassName}>
          Per qualsiasi domanda relativa a questa informativa sulla privacy, è possibile contattarci
          all&apos;indirizzo: <strong className="font-medium text-ink">s.matera@barr.digital</strong>
        </p>
      </section>
    </main>
  );
}
