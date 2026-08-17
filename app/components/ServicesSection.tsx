import { createServiceAction, deleteServiceAction, updateServiceAction } from '@/app/actions';
import type { ServiceRecord } from '@/lib/services';

// text-base (16px) sotto sm, non text-sm: sotto i 16px iOS Safari zooma
// automaticamente l'intera pagina quando si tocca un input — bug reale
// verificato.
const inputClassName =
  'mt-1 block w-full rounded-lg border border-hairline bg-paper px-3 py-1.5 text-base sm:text-sm text-ink placeholder:text-ink/40 focus:border-rust focus:outline-none focus:ring-2 focus:ring-rust/20';
// Bug reale riprodotto: il contenitore del campo Nome era un div senza
// larghezza propria dentro un flex senza flex-grow — w-full sull'input
// non aveva una larghezza definita a cui riferirsi e l'input sforava
// fuori dalla card. flex-1 sul contenitore gli da' una larghezza vera
// (quella che il flex gli assegna), cosi' w-full la riempie per davvero
// invece di ricadere sulla dimensione intrinseca del browser.
const nameFieldClassName = 'min-w-[10rem] flex-1';
const durationInputClassName =
  'mt-1 block w-28 rounded-lg border border-hairline bg-paper px-3 py-1.5 text-base sm:text-sm text-ink placeholder:text-ink/40 focus:border-rust focus:outline-none focus:ring-2 focus:ring-rust/20';
const fieldLabelClassName = 'block text-xs font-medium text-ink/60';

export default function ServicesSection({ services }: { services: ServiceRecord[] }) {
  return (
    <div className="space-y-6">
      {services.length === 0 && <p className="text-sm text-ink/60">Nessun servizio configurato.</p>}

      {services.length > 0 && (
        <ul className="divide-y divide-hairline rounded-xl border border-hairline">
          {services.map((service) => (
            <li key={service.id} className="flex flex-wrap items-end gap-3 p-5 sm:p-6">
              <form
                action={updateServiceAction.bind(null, service.id)}
                className="flex flex-1 flex-wrap items-end gap-3"
              >
                <div className={nameFieldClassName}>
                  <label htmlFor={`name-${service.id}`} className={fieldLabelClassName}>
                    Nome
                  </label>
                  <input
                    id={`name-${service.id}`}
                    name="name"
                    type="text"
                    defaultValue={service.name}
                    required
                    className={inputClassName}
                  />
                </div>
                <div>
                  <label htmlFor={`durationMinutes-${service.id}`} className={fieldLabelClassName}>
                    Durata (minuti)
                  </label>
                  <input
                    id={`durationMinutes-${service.id}`}
                    name="durationMinutes"
                    type="number"
                    min={1}
                    defaultValue={service.durationMinutes}
                    required
                    className={durationInputClassName}
                  />
                </div>
                <div>
                  <label htmlFor={`priceEuros-${service.id}`} className={fieldLabelClassName}>
                    Prezzo (€)
                  </label>
                  <input
                    id={`priceEuros-${service.id}`}
                    name="priceEuros"
                    type="number"
                    min={0}
                    defaultValue={service.priceEuros ?? undefined}
                    required
                    className={durationInputClassName}
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-rust px-3.5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-rust-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-rust focus-visible:ring-offset-2"
                >
                  Salva
                </button>
              </form>
              <form action={deleteServiceAction.bind(null, service.id)}>
                <button
                  type="submit"
                  className="rounded-lg border border-brick px-3.5 py-2.5 text-sm font-medium text-brick transition-colors hover:bg-brick hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brick focus-visible:ring-offset-2"
                >
                  Elimina
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <form
        action={createServiceAction}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-dashed border-hairline p-5 sm:p-6"
      >
        <div className={nameFieldClassName}>
          <label htmlFor="new-service-name" className={fieldLabelClassName}>
            Nuovo servizio
          </label>
          <input
            id="new-service-name"
            name="name"
            type="text"
            placeholder="es. Taglio"
            required
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="new-service-duration" className={fieldLabelClassName}>
            Durata (minuti)
          </label>
          <input
            id="new-service-duration"
            name="durationMinutes"
            type="number"
            min={1}
            placeholder="30"
            required
            className={durationInputClassName}
          />
        </div>
        <div>
          <label htmlFor="new-service-price" className={fieldLabelClassName}>
            Prezzo (€)
          </label>
          <input
            id="new-service-price"
            name="priceEuros"
            type="number"
            min={0}
            placeholder="15"
            required
            className={durationInputClassName}
          />
        </div>
        <button
          type="submit"
          className="rounded-lg bg-rust px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-rust-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-rust focus-visible:ring-offset-2"
        >
          Aggiungi
        </button>
      </form>
    </div>
  );
}
