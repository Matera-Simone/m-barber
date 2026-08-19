/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DeleteAccountButton from '@/app/components/DeleteAccountButton';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

const mockDeleteClientAccountAction = jest.fn();
jest.mock('@/app/account/actions', () => ({
  deleteClientAccountAction: (...args: unknown[]) => mockDeleteClientAccountAction(...args),
}));

describe('DeleteAccountButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('non mostra la modale finche non si tocca il bottone', () => {
    render(<DeleteAccountButton />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('un tap sul bottone apre la modale di conferma, senza chiamare la Server Action', async () => {
    const user = userEvent.setup();
    render(<DeleteAccountButton />);

    await user.click(screen.getByRole('button', { name: 'Elimina il mio account' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(mockDeleteClientAccountAction).not.toHaveBeenCalled();
  });

  it('"Annulla" chiude la modale senza chiamare la Server Action', async () => {
    const user = userEvent.setup();
    render(<DeleteAccountButton />);

    await user.click(screen.getByRole('button', { name: 'Elimina il mio account' }));
    await user.click(screen.getByRole('button', { name: 'Annulla' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockDeleteClientAccountAction).not.toHaveBeenCalled();
  });

  it('conferma la cancellazione e reindirizza al login su successo', async () => {
    mockDeleteClientAccountAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<DeleteAccountButton />);

    await user.click(screen.getByRole('button', { name: 'Elimina il mio account' }));
    await user.click(screen.getByRole('button', { name: 'Sì, elimina definitivamente' }));

    await waitFor(() => {
      expect(mockDeleteClientAccountAction).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith('/account/login');
    });
  });

  it('mostra l-errore restituito dalla Server Action senza reindirizzare, e permette di riprovare', async () => {
    mockDeleteClientAccountAction.mockResolvedValue({
      success: false,
      error: 'Non sono riuscito a cancellare una prenotazione ancora attiva.',
    });
    const user = userEvent.setup();
    render(<DeleteAccountButton />);

    await user.click(screen.getByRole('button', { name: 'Elimina il mio account' }));
    await user.click(screen.getByRole('button', { name: 'Sì, elimina definitivamente' }));

    expect(
      await screen.findByText('Non sono riuscito a cancellare una prenotazione ancora attiva.')
    ).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
    // La modale resta aperta per permettere di riprovare o annullare.
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
