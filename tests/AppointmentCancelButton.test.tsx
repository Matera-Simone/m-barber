/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockCancelClientAppointmentAction = jest.fn();
jest.mock('@/app/account/actions', () => ({
  cancelClientAppointmentAction: (...args: unknown[]) => mockCancelClientAppointmentAction(...args),
}));

const mockRefresh = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

import AppointmentCancelButton from '@/app/components/AppointmentCancelButton';

beforeEach(() => {
  jest.clearAllMocks();
});

describe('AppointmentCancelButton', () => {
  it('mostra solo il cestino allo stato iniziale, nessuna cancellazione senza conferma', () => {
    render(<AppointmentCancelButton appointmentId="appt-1" />);

    expect(screen.getByLabelText('Cancella prenotazione')).toBeInTheDocument();
    expect(mockCancelClientAppointmentAction).not.toHaveBeenCalled();
  });

  it('il tocco sul cestino chiede conferma invece di cancellare subito', async () => {
    const user = userEvent.setup();
    render(<AppointmentCancelButton appointmentId="appt-1" />);

    await user.click(screen.getByLabelText('Cancella prenotazione'));

    expect(screen.getByText('Confermi?')).toBeInTheDocument();
    expect(mockCancelClientAppointmentAction).not.toHaveBeenCalled();
  });

  it('"No" annulla e torna al cestino, senza chiamare l-azione', async () => {
    const user = userEvent.setup();
    render(<AppointmentCancelButton appointmentId="appt-1" />);

    await user.click(screen.getByLabelText('Cancella prenotazione'));
    await user.click(screen.getByLabelText('Annulla, non cancellare'));

    expect(screen.getByLabelText('Cancella prenotazione')).toBeInTheDocument();
    expect(mockCancelClientAppointmentAction).not.toHaveBeenCalled();
  });

  it('"Sì" chiama l-azione con l-id giusto e aggiorna la pagina al successo', async () => {
    mockCancelClientAppointmentAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<AppointmentCancelButton appointmentId="appt-1" />);

    await user.click(screen.getByLabelText('Cancella prenotazione'));
    await user.click(screen.getByLabelText('Confermo la cancellazione'));

    expect(mockCancelClientAppointmentAction).toHaveBeenCalledWith('appt-1');
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('bug da prevenire: se l-azione fallisce (es. preavviso insufficiente) mostra l-errore invece di dire comunque fatto', async () => {
    mockCancelClientAppointmentAction.mockResolvedValue({
      success: false,
      error: 'Per cancellare con meno di 5 ore di anticipo, contatta direttamente il salone.',
    });
    const user = userEvent.setup();
    render(<AppointmentCancelButton appointmentId="appt-1" />);

    await user.click(screen.getByLabelText('Cancella prenotazione'));
    await user.click(screen.getByLabelText('Confermo la cancellazione'));

    expect(
      await screen.findByText('Per cancellare con meno di 5 ore di anticipo, contatta direttamente il salone.')
    ).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
