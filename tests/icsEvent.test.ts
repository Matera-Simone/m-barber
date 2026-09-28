import { appointmentCalendarTitle, buildGoogleCalendarUrl, buildIcsEvent } from '@/lib/icsEvent';

describe('appointmentCalendarTitle', () => {
  it('unisce servizio e salone, e senza salone non inventa un nome', () => {
    expect(appointmentCalendarTitle('Taglio', 'M-Barber')).toBe('Taglio · M-Barber');
    expect(appointmentCalendarTitle('Taglio', null)).toBe('Taglio');
  });
});

describe('buildGoogleCalendarUrl', () => {
  it('bug reale (Android scaricava il file): link Google Calendar gia compilato, stessi orari UTC del file .ics', () => {
    const url = new URL(
      buildGoogleCalendarUrl({
        title: 'Taglio · M-Barber',
        startTime: '2026-10-02T13:30:00.000Z',
        durationMinutes: 30,
        location: 'M-Barber',
      })
    );

    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Taglio · M-Barber');
    expect(url.searchParams.get('dates')).toBe('20261002T133000Z/20261002T140000Z');
    expect(url.searchParams.get('location')).toBe('M-Barber');
  });

  it('senza location non aggiunge il parametro', () => {
    const url = new URL(
      buildGoogleCalendarUrl({ title: 'Taglio', startTime: '2026-10-02T13:30:00.000Z', durationMinutes: 30 })
    );

    expect(url.searchParams.has('location')).toBe(false);
  });
});

describe('buildIcsEvent', () => {
  const BASE = {
    uid: 'appt-1@m-barber',
    title: 'Taglio · M-Barber',
    startTime: '2026-10-02T13:30:00.000Z',
    durationMinutes: 30,
  };

  it('genera un evento con inizio e fine in UTC, calcolando la fine dalla durata', () => {
    const ics = buildIcsEvent(BASE);

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('UID:appt-1@m-barber');
    expect(ics).toContain('DTSTART:20261002T133000Z');
    expect(ics).toContain('DTEND:20261002T140000Z');
    expect(ics).toContain('SUMMARY:Taglio · M-Barber');
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
  });

  it('usa CRLF come separatore di riga, obbligatorio dallo standard', () => {
    const ics = buildIcsEvent(BASE);

    expect(ics).toContain('BEGIN:VEVENT\r\nUID:');
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('bug da prevenire: escapa virgole e punti e virgola nel testo, che altrimenti spezzerebbero il campo', () => {
    const ics = buildIcsEvent({ ...BASE, title: 'Taglio, barba; shampoo' });

    expect(ics).toContain('SUMMARY:Taglio\\, barba\\; shampoo');
  });

  it('include un promemoria un-ora prima e la location solo se fornita', () => {
    expect(buildIcsEvent(BASE)).toContain('TRIGGER:-PT1H');
    expect(buildIcsEvent(BASE)).not.toContain('LOCATION:');
    expect(buildIcsEvent({ ...BASE, location: 'M-Barber' })).toContain('LOCATION:M-Barber');
  });
});
