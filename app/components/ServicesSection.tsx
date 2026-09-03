'use client';

import { MoreHorizontal } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createServiceAction, deleteServiceAction, updateServiceAction } from '@/app/actions';
import Modal from '@/app/components/Modal';
import type { ServiceRecord } from '@/lib/services';

// text-base (16px) sotto sm, non text-sm: sotto i 16px iOS Safari zooma
// automaticamente l'intera pagina quando si tocca un input — bug reale
// verificato. py-3: tap target piu' comodo su mobile.
const inputClassName =
  'mt-1 block w-full rounded-lg border border-hairline bg-paper px-3 py-3 text-base sm:py-2 sm:text-sm text-ink placeholder:text-ink/40 focus:border-rust focus:outline-none focus:ring-2 focus:ring-rust/20';
const fieldLabelClassName = 'block text-xs font-medium text-ink/60';

// Corpo del form di un servizio, condiviso tra la modale "Modifica
// servizio" e "Nuovo servizio": stessi campi, stessi nomi (name/
// durationMinutes/priceEuros) attesi da serviceFormSchema lato server,
// cambia solo quale Server Action riceve il submit e se compare Elimina.
// Stesso pattern gia' usato da AvailabilityForm/AssistantSettingsForm:
// la Server Action viene chiamata direttamente (non via action= nativo
// del form), cosi' si puo' chiudere la modale e fare router.refresh()
// solo dopo un esito davvero positivo.
//
// Bug reale corretto: createServiceAction/updateServiceAction/
// deleteServiceAction restituivano Promise<void> (nessun segnale di
// successo/errore) — la modale si chiudeva sempre, anche quando il
// salvataggio falliva per davvero (dati non validi, errore Supabase),
// un finto successo che viola il principio 7 di CLAUDE.md. Le tre
// action ora restituiscono ActionResult: la modale resta aperta e
// mostra l'errore reale se il salvataggio non va a buon fine.
function ServiceForm({
  service,
  onClose,
}: {
  service: Pick<ServiceRecord, 'id' | 'name' | 'durationMinutes' | 'priceEuros'> | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const isEditing = service !== null;
  const idPrefix = service?.id ?? 'new';
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    setIsSubmitting(true);
    const formData = new FormData(event.currentTarget);
    const result = isEditing
      ? await updateServiceAction(service.id, formData)
      : await createServiceAction(formData);
    setIsSubmitting(false);

    if (!result.success) {
      setServerError(result.error);
      return;
    }
    onClose();
    router.refresh();
  }

  async function handleDelete() {
    if (!isEditing) return;
    setServerError(null);
    setIsDeleting(true);
    const result = await deleteServiceAction(service.id);
    setIsDeleting(false);

    if (!result.success) {
      setServerError(result.error);
      return;
    }
    onClose();
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor={`name-${idPrefix}`} className={fieldLabelClassName}>
          Nome
        </label>
        <input
          id={`name-${idPrefix}`}
          name="name"
          type="text"
          placeholder="es. Taglio"
          defaultValue={service?.name}
          required
          className={inputClassName}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`durationMinutes-${idPrefix}`} className={fieldLabelClassName}>
            Durata (min)
          </label>
          <input
            id={`durationMinutes-${idPrefix}`}
            name="durationMinutes"
            type="number"
            min={1}
            placeholder="30"
            defaultValue={service?.durationMinutes}
            required
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor={`priceEuros-${idPrefix}`} className={fieldLabelClassName}>
            Prezzo (€)
          </label>
          <input
            id={`priceEuros-${idPrefix}`}
            name="priceEuros"
            type="number"
            min={0}
            placeholder="15"
            defaultValue={service?.priceEuros ?? undefined}
            required
            className={inputClassName}
          />
        </div>
      </div>

      {serverError && <p className="text-sm text-brick">{serverError}</p>}

      <button
        type="submit"
        disabled={isSubmitting || isDeleting}
        className="w-full rounded-lg bg-acid px-4 py-3 text-sm font-medium text-black transition-colors hover:bg-acid-hover active:bg-acid-hover disabled:opacity-50"
      >
        {isSubmitting ? 'Salvataggio...' : isEditing ? 'Salva' : 'Aggiungi servizio'}
      </button>

      {isEditing && (
        <button
          type="button"
          onClick={handleDelete}
          disabled={isSubmitting || isDeleting}
          className="w-full rounded-lg border border-brick px-4 py-3 text-sm font-medium text-brick transition-colors hover:bg-brick hover:text-white active:bg-brick active:text-white disabled:opacity-50"
        >
          {isDeleting ? 'Elimino...' : 'Elimina'}
        </button>
      )}
    </form>
  );
}

export default function ServicesSection({ services }: { services: ServiceRecord[] }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const editingService = services.find((service) => service.id === editingId) ?? null;

  return (
    <div className="space-y-4">
      {services.length === 0 && <p className="text-sm text-ink/60">Nessun servizio configurato.</p>}

      {services.length > 0 && (
        <ul className="space-y-2">
          {services.map((service) => (
            <li key={service.id}>
              <button
                type="button"
                onClick={() => setEditingId(service.id)}
                aria-label={`Modifica ${service.name}`}
                className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg border border-acid/70 px-4 py-4 text-left"
              >
                <div className="min-w-0">
                  <p className="truncate text-base font-medium text-ink">{service.name}</p>
                  <p className="mt-0.5 text-sm text-ink/50">
                    {service.durationMinutes} min
                    {service.priceEuros !== null ? ` · €${service.priceEuros}` : ''}
                  </p>
                </div>
                <MoreHorizontal aria-hidden="true" className="h-5 w-5 flex-shrink-0 text-ink/30" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setIsAdding(true)}
        className="w-full rounded-xl border border-dashed border-acid/70 px-4 py-3.5 text-sm font-medium text-ink/70 transition-colors hover:text-ink"
      >
        + Aggiungi servizio
      </button>

      {editingService && (
        <Modal title="Modifica servizio" onClose={() => setEditingId(null)}>
          <ServiceForm service={editingService} onClose={() => setEditingId(null)} />
        </Modal>
      )}

      {isAdding && (
        <Modal title="Nuovo servizio" onClose={() => setIsAdding(false)}>
          <ServiceForm service={null} onClose={() => setIsAdding(false)} />
        </Modal>
      )}
    </div>
  );
}
