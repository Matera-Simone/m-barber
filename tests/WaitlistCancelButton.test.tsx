/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockCancelWaitlistAction = jest.fn();
jest.mock('@/app/account/prenota/actions', () => ({
  cancelWaitlistAction: (...args: unknown[]) => mockCancelWaitlistAction(...args),
}));

const mockRefresh = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

import WaitlistCancelButton from '@/app/components/WaitlistCancelButton';

beforeEach(() => {
  jest.clearAllMocks();
});

describe('WaitlistCancelButton', () => {
  it('un tap chiama subito cancelWaitlistAction, senza un passo di conferma intermedio', async () => {
    mockCancelWaitlistAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<WaitlistCancelButton entryId="wl-1" />);

    await user.click(screen.getByLabelText("Annulla richiesta in lista d'attesa"));

    expect(mockCancelWaitlistAction).toHaveBeenCalledWith('wl-1');
  });

  it('al successo aggiorna la pagina', async () => {
    mockCancelWaitlistAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<WaitlistCancelButton entryId="wl-1" />);

    await user.click(screen.getByLabelText("Annulla richiesta in lista d'attesa"));

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('bug da prevenire: se l-azione fallisce mostra l-errore reale invece di dire comunque fatto', async () => {
    mockCancelWaitlistAction.mockResolvedValue({
      success: false,
      error: 'Non sono riuscito ad annullare la richiesta, riprova.',
    });
    const user = userEvent.setup();
    render(<WaitlistCancelButton entryId="wl-1" />);

    await user.click(screen.getByLabelText("Annulla richiesta in lista d'attesa"));

    expect(await screen.findByText('Non sono riuscito ad annullare la richiesta, riprova.')).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
