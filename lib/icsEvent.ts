// File .ics minimale (RFC 5545) per "Aggiungi al calendario" dal biglietto
// del prossimo appuntamento in Home cliente. Nessuna libreria: un solo
// evento, pochi campi fissi. Orari sempre in UTC (suffisso Z), quindi
// nessun VTIMEZONE da includere: il calendario del telefono li converte
// da solo nel fuso locale del cliente.

export interface IcsEventInput {
  uid: string;
  title: string;
  startTime: string;
  durationMinutes: number;
  location?: string;
  description?: string;
}

function toIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

// Virgola, punto e virgola, backslash e a capo hanno un significato nel
// formato: vanno sempre escapati nei campi di testo (es. un nome servizio
// "Taglio, barba" spezzerebbe altrimenti il campo).
function escapeIcsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

// Stesso titolo per il file .ics e per il link Google Calendar: un solo
// posto dove vive, cosi' i due non divergono.
export function appointmentCalendarTitle(serviceName: string, businessName: string | null): string {
  return businessName ? `${serviceName} · ${businessName}` : serviceName;
}

// Link "crea evento" di Google Calendar, gia' compilato. Serve su Android:
// Chrome non passa un file .ics al calendario, lo scarica e basta
// (verificato dal professionista su un telefono reale), mentre questo
// link apre direttamente la schermata dell'evento. Stessi orari UTC del
// file .ics.
export function buildGoogleCalendarUrl(input: Omit<IcsEventInput, 'uid'>): string {
  const start = new Date(input.startTime);
  const end = new Date(start.getTime() + input.durationMinutes * 60_000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: input.title,
    dates: `${toIcsUtc(start)}/${toIcsUtc(end)}`,
  });
  if (input.location) params.set('location', input.location);
  if (input.description) params.set('details', input.description);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildIcsEvent(input: IcsEventInput): string {
  const start = new Date(input.startTime);
  const end = new Date(start.getTime() + input.durationMinutes * 60_000);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//M-Barber//Area cliente//IT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${input.uid}`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(start)}`,
    `DTEND:${toIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(input.title)}`,
    ...(input.location ? [`LOCATION:${escapeIcsText(input.location)}`] : []),
    ...(input.description ? [`DESCRIPTION:${escapeIcsText(input.description)}`] : []),
    // Promemoria del telefono un'ora prima: complementare al push
    // dell'app, funziona anche per chi non ha mai attivato le notifiche.
    'BEGIN:VALARM',
    'TRIGGER:-PT1H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(input.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  // CRLF obbligatorio dallo standard: alcuni calendari (Outlook in
  // particolare) rifiutano un file con soli \n.
  return `${lines.join('\r\n')}\r\n`;
}
