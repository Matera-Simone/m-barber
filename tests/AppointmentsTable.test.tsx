/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import AppointmentsTable from '@/app/components/AppointmentsTable';
import type { AppointmentListItem } from '@/lib/appointments';

// AppointmentsTable importa groupUpcomingAppointmentsByDay da lib/appointments,
// che a sua volta importa lib/supabase: quel modulo istanzia un client reale
// al caricamento e fallisce senza le env var di Supabase. groupUpcomingAppointmentsByDay
// e' pura (non chiama supabase), quindi un mock vuoto basta a far caricare il modulo.
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const TIMEZONE = 'Europe/Rome';

function item(overrides: Partial<AppointmentListItem>): AppointmentListItem {
  return {
    id: 'appt-1',
    serviceName: 'Taglio',
    phoneNumber: '391234567890',
    clientName: null,
    startTime: new Date(Date.now() + 2 * 3_600_000).toISOString(),
    endTime: new Date(Date.now() + 2.5 * 3_600_000).toISOString(),
    ...overrides,
  };
}

describe('AppointmentsTable', () => {
  it('mostra sempre la dicitura di sola lettura', () => {
    render(<AppointmentsTable appointments={[]} timezone={TIMEZONE} />);

    expect(
      screen.getByText('Sola lettura — le modifiche si fanno solo su WhatsApp.')
    ).toBeInTheDocument();
  });

  it('mostra un messaggio quando non ci sono prenotazioni future', () => {
    render(<AppointmentsTable appointments={[]} timezone={TIMEZONE} />);

    expect(screen.getByText('Nessun appuntamento in programma.')).toBeInTheDocument();
  });

  it('mostra il nome del cliente quando disponibile', () => {
    render(
      <AppointmentsTable
        appointments={[item({ clientName: 'Maria Rossi' })]}
        timezone={TIMEZONE}
      />
    );

    expect(screen.getByText('Maria Rossi')).toBeInTheDocument();
  });

  it('usa il numero di telefono al posto del nome quando il nome non e disponibile', () => {
    render(
      <AppointmentsTable
        appointments={[item({ clientName: null, phoneNumber: '391234567890' })]}
        timezone={TIMEZONE}
      />
    );

    // Compare due volte: una come "nome" (fallback) e una nella colonna Telefono.
    expect(screen.getAllByText('391234567890')).toHaveLength(2);
  });

  it('raggruppa per giorno con intestazione "Oggi," e il conteggio per le prenotazioni di oggi', () => {
    render(<AppointmentsTable appointments={[item({})]} timezone={TIMEZONE} />);

    expect(screen.getByText(/^Oggi, .* · 1 appuntamento$/)).toBeInTheDocument();
  });

  it('mostra il conteggio plurale quando un giorno ha piu appuntamenti', () => {
    render(
      <AppointmentsTable
        appointments={[
          item({ id: 'a1', startTime: new Date(Date.now() + 1 * 3_600_000).toISOString() }),
          item({ id: 'a2', startTime: new Date(Date.now() + 2 * 3_600_000).toISOString() }),
        ]}
        timezone={TIMEZONE}
      />
    );

    expect(screen.getByText(/^Oggi, .* · 2 appuntamenti$/)).toBeInTheDocument();
  });

  it('non mostra prenotazioni passate', () => {
    const pastAppointment = item({
      id: 'past',
      clientName: 'Cliente Passato',
      startTime: new Date(Date.now() - 48 * 3_600_000).toISOString(),
    });

    render(<AppointmentsTable appointments={[pastAppointment]} timezone={TIMEZONE} />);

    expect(screen.getByText('Nessun appuntamento in programma.')).toBeInTheDocument();
    expect(screen.queryByText('Cliente Passato')).not.toBeInTheDocument();
  });

  it('bug riprodotto: piu prenotazioni con stesso telefono, servizio e orario sono segnalate come possibile duplicato', () => {
    const sharedStart = new Date(Date.now() + 3 * 3_600_000).toISOString();
    render(
      <AppointmentsTable
        appointments={[
          item({ id: 'dup-1', phoneNumber: '391111111111', serviceName: 'Taglio', startTime: sharedStart }),
          item({ id: 'dup-2', phoneNumber: '391111111111', serviceName: 'Taglio', startTime: sharedStart }),
        ]}
        timezone={TIMEZONE}
      />
    );

    expect(screen.getAllByText('Possibile duplicato')).toHaveLength(2);
  });

  it('non segnala come duplicato un appuntamento genuinamente diverso (stesso orario, servizio diverso)', () => {
    const sharedStart = new Date(Date.now() + 3 * 3_600_000).toISOString();
    render(
      <AppointmentsTable
        appointments={[
          item({ id: 'a1', phoneNumber: '391111111111', serviceName: 'Taglio', startTime: sharedStart }),
          item({ id: 'a2', phoneNumber: '391111111111', serviceName: 'Barba', startTime: sharedStart }),
        ]}
        timezone={TIMEZONE}
      />
    );

    expect(screen.queryByText('Possibile duplicato')).not.toBeInTheDocument();
  });
});
