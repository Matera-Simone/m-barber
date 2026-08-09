/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockMarkAppointmentCancelledAction = jest.fn();
jest.mock('@/app/actions', () => ({
  markAppointmentCancelledAction: (...args: unknown[]) => mockMarkAppointmentCancelledAction(...args),
}));

import AdminMarkCancelledButton from '@/app/components/AdminMarkCancelledButton';

beforeEach(() => {
  jest.clearAllMocks();
});

describe('AdminMarkCancelledButton', () => {
  it('mostra solo il cestino allo stato iniziale, nessuna correzione senza conferma', () => {
    render(<AdminMarkCancelledButton appointmentId="appt-1" />);

    expect(screen.getByLabelText('Segna come cancellata')).toBeInTheDocument();
    expect(mockMarkAppointmentCancelledAction).not.toHaveBeenCalled();
  });

  it('il tocco sul cestino chiede se e- gia- stato cancellato su Calendar, non cancella subito', async () => {
    const user = userEvent.setup();
    render(<AdminMarkCancelledButton appointmentId="appt-1" />);

    await user.click(screen.getByLabelText('Segna come cancellata'));

    expect(screen.getByText('Già cancellato su Calendar?')).toBeInTheDocument();
    expect(mockMarkAppointmentCancelledAction).not.toHaveBeenCalled();
  });

  it('"No" annulla e torna al cestino, senza chiamare l-azione', async () => {
    const user = userEvent.setup();
    render(<AdminMarkCancelledButton appointmentId="appt-1" />);

    await user.click(screen.getByLabelText('Segna come cancellata'));
    await user.click(screen.getByLabelText('Annulla'));

    expect(screen.getByLabelText('Segna come cancellata')).toBeInTheDocument();
    expect(mockMarkAppointmentCancelledAction).not.toHaveBeenCalled();
  });

  it('"Sì" chiama l-azione con l-id giusto e torna allo stato iniziale al successo', async () => {
    mockMarkAppointmentCancelledAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<AdminMarkCancelledButton appointmentId="appt-1" />);

    await user.click(screen.getByLabelText('Segna come cancellata'));
    await user.click(screen.getByLabelText('Confermo, correggi la prenotazione'));

    expect(mockMarkAppointmentCancelledAction).toHaveBeenCalledWith('appt-1');
    expect(await screen.findByLabelText('Segna come cancellata')).toBeInTheDocument();
  });

  it('se l-azione fallisce, mostra l-errore invece di tornare silenziosamente allo stato iniziale', async () => {
    mockMarkAppointmentCancelledAction.mockResolvedValue({ success: false, error: 'Errore nel salvare, riprova.' });
    const user = userEvent.setup();
    render(<AdminMarkCancelledButton appointmentId="appt-1" />);

    await user.click(screen.getByLabelText('Segna come cancellata'));
    await user.click(screen.getByLabelText('Confermo, correggi la prenotazione'));

    expect(await screen.findByText('Errore nel salvare, riprova.')).toBeInTheDocument();
  });
});
