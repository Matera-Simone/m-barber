import EmailSettingsForm from './EmailSettingsForm';

/**
 * Avviso in Home cliente per chi non ha ancora un'email (registrato prima
 * che diventasse obbligatoria, vedi lib/schemas.ts). La stessa cosa si
 * poteva gia' fare dal profilo, ma nessuno ci andava da solo: piu' clienti
 * hanno scoperto di non avere l'email solo dopo aver dimenticato la
 * password, quando ormai il recupero non poteva piu' funzionare. Qui la
 * chiediamo mentre sono ancora collegati. Stesso form del profilo
 * (EmailSettingsForm), nessuna seconda logica di salvataggio.
 */
export default function MissingEmailCard() {
  return (
    <section className="mt-6 animate-fade-slide-in [animation-delay:30ms]">
      <div className="rounded-2xl border border-acid/40 bg-surface p-5">
        <p className="font-heading text-lg text-ink">Aggiungi la tua email</p>
        <p className="mt-1 text-sm text-ink/60">
          Ci serve per mandarti il codice se dimentichi la password: senza, non potrai reimpostarla
          da solo.
        </p>
        <div className="mt-3">
          <EmailSettingsForm initialEmail={null} />
        </div>
      </div>
    </section>
  );
}
