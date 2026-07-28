import { formatDateList } from '@/lib/dateFormat';

// Compare solo se ci sono anomalie (count > 0): niente rumore visivo nel
// caso comune in cui non ce ne sono. Il conteggio e le date vengono dal
// chiamante (Home), che riusa la stessa logica di rilevamento duplicati
// gia' scritta per la vecchia tabella "Prossimi appuntamenti" — qui non si
// ricalcola nulla, solo si presenta.
export default function DuplicateWarning({
  count,
  dayKeys,
  timezone,
  calendarUrl,
}: {
  count: number;
  dayKeys: string[];
  timezone: string;
  calendarUrl: string;
}) {
  if (count === 0) return null;

  const dates = formatDateList(dayKeys, timezone);
  const verb = count === 1 ? 'Rilevato' : 'Rilevati';
  const noun = count === 1 ? 'possibile doppione' : 'possibili doppioni';

  return (
    <p className="rounded-lg border border-brick/30 bg-brick/5 px-4 py-3 text-sm text-brick">
      {verb} {count} {noun} ({dates}) —{' '}
      <a href={calendarUrl} target="_blank" rel="noreferrer" className="font-medium underline">
        controlla il calendario
      </a>
    </p>
  );
}
