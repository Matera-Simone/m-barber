import { formatRelativeTime } from '@/lib/dateFormat';
import type { SystemStatus } from '@/lib/systemStatus';

function Indicator({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
          ok ? 'bg-moss' : 'bg-brick'
        }`}
      >
        {ok ? '✓' : '✗'}
      </span>
      <span className="text-sm text-ink">{label}</span>
    </div>
  );
}

export default function StatusBanner({
  status,
  timezone,
}: {
  status: SystemStatus;
  timezone: string;
}) {
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-3">
      <Indicator ok={status.whatsappConnected} label="WhatsApp collegato" />
      <Indicator ok={status.calendarConnected} label="Google Calendar collegato" />
      <div className="flex items-center gap-2">
        <span className="text-sm text-ink/60">Ultimo messaggio ricevuto:</span>
        <span className="text-sm font-medium text-ink">
          {formatRelativeTime(status.lastMessageAt, timezone)}
        </span>
      </div>
    </div>
  );
}
