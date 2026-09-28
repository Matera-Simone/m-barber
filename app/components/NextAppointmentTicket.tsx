import { CalendarPlus } from 'lucide-react';
import AppointmentCancelButton from '@/app/components/AppointmentCancelButton';
import Countdown from '@/app/components/Countdown';
import ServiceIllustration from '@/app/components/ServiceIllustration';
import type { AppointmentRecord } from '@/lib/appointments';
import { formatDayHeader, formatTimeOnly, toDayKey } from '@/lib/dateFormat';

interface NextAppointmentTicketProps {
  appointment: AppointmentRecord;
  timezone: string;
  businessName: string | null;
  relativeLabel: string | null;
}

/**
 * "Prossimo appuntamento" in Home cliente, disegnato come un biglietto
 * (carta d'imbarco): parte alta con servizio e orario, perforazione, e
 * una matrice con il conto alla rovescia dal vivo e "Aggiungi al
 * calendario". Server Component: solo Countdown (orologio) e
 * AppointmentCancelButton sono client, il resto arriva gia' renderizzato.
 * Stessi dati di prima (findActiveAppointments), nessun dato nuovo o
 * inventato: se il nome del salone non e' disponibile, l'intestazione
 * ricade su "Il tuo appuntamento".
 */
export default function NextAppointmentTicket({
  appointment,
  timezone,
  businessName,
  relativeLabel,
}: NextAppointmentTicketProps) {
  const dayKey = toDayKey(new Date(appointment.startTime), timezone);

  return (
    <div className="relative mt-2 origin-bottom overflow-hidden rounded-2xl border border-acid/30 bg-surface shadow-lg shadow-black/30 motion-safe:animate-ticket-in">
      {/* Riflesso di luce una sola volta al primo paint (vedi ticket-shine
          in tailwind.config.ts); nascosto a chi preferisce meno movimento. */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/10 to-transparent motion-safe:animate-ticket-shine motion-reduce:hidden"
        aria-hidden="true"
      />

      <div className="px-5 pb-4 pt-5">
        <div className="flex items-center justify-between gap-3">
          <p className="truncate font-mono text-[11px] uppercase tracking-[0.25em] text-acid">
            {businessName ?? 'Il tuo appuntamento'}
          </p>
          {relativeLabel && (
            <span className="flex-shrink-0 rounded-full bg-acid px-2.5 py-0.5 text-xs font-medium text-black">
              {relativeLabel}
            </span>
          )}
        </div>

        <div className="mt-4 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="relative h-16 w-16 flex-shrink-0 overflow-hidden rounded-xl">
              <ServiceIllustration name={appointment.serviceName} />
            </div>
            <div className="min-w-0">
              <p className="font-heading text-xl leading-tight text-ink">{appointment.serviceName}</p>
              <p className="mt-1 text-sm uppercase tracking-wide text-ink/70">{formatDayHeader(dayKey, timezone)}</p>
            </div>
          </div>
          <AppointmentCancelButton appointmentId={appointment.id} />
        </div>

        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-widest text-ink/50">Orario</p>
            <p className="font-mono text-4xl leading-none text-ink">{formatTimeOnly(appointment.startTime, timezone)}</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-medium uppercase tracking-widest text-ink/50">Durata</p>
            <p className="font-mono text-lg leading-none text-ink/80">{appointment.durationMinutes} min</p>
          </div>
        </div>
      </div>

      {/* Perforazione: due mezzelune del colore dello sfondo pagina ai lati
          e una linea tratteggiata in mezzo, come lo strappo di un biglietto. */}
      <div className="relative flex h-6 items-center" aria-hidden="true">
        <div className="absolute -left-3 h-6 w-6 rounded-full border border-acid/30 bg-paper" />
        <div className="mx-5 w-full border-t-2 border-dashed border-hairline" />
        <div className="absolute -right-3 h-6 w-6 rounded-full border border-acid/30 bg-paper" />
      </div>

      <div className="px-5 pb-5 pt-3">
        <p className="mb-2 text-[10px] font-medium uppercase tracking-widest text-ink/50">Mancano</p>
        <Countdown startTime={appointment.startTime} />

        {/* <a> vero verso la route .ics (non un bottone con JS): su iOS e'
            il modo in cui il telefono propone "Aggiungi al calendario". */}
        <a
          href={`/account/calendario/${appointment.id}`}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-acid/40 px-4 py-2.5 text-sm font-medium text-acid transition-colors hover:bg-acid/10 active:scale-[0.98]"
        >
          <CalendarPlus className="h-4 w-4" aria-hidden="true" />
          Aggiungi al calendario
        </a>
      </div>
    </div>
  );
}
