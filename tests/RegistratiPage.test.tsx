/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RegistratiPage from '@/app/account/registrati/page';

const mockRegisterClientAction = jest.fn();
jest.mock('@/app/account/actions', () => ({
  registerClientAction: (...args: unknown[]) => mockRegisterClientAction(...args),
}));

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

describe('RegistratiPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('mostra un errore di validazione senza chiamare registerClientAction se la password e troppo corta', async () => {
    const user = userEvent.setup();
    render(<RegistratiPage />);

    await user.type(screen.getByLabelText('Nome e cognome'), 'Simone Matera');
    await user.type(screen.getByLabelText('Numero di telefono'), '3664571614');
    await user.type(screen.getByLabelText('Password'), 'corta');
    await user.click(screen.getByRole('button', { name: /crea account/i }));

    expect(await screen.findByText('La password deve avere almeno 8 caratteri')).toBeInTheDocument();
    expect(mockRegisterClientAction).not.toHaveBeenCalled();
  });

  it('mostra un errore di validazione senza chiamare registerClientAction se il nome e vuoto', async () => {
    const user = userEvent.setup();
    render(<RegistratiPage />);

    await user.type(screen.getByLabelText('Numero di telefono'), '3664571614');
    await user.type(screen.getByLabelText('Password'), 'segreta123');
    await user.click(screen.getByRole('button', { name: /crea account/i }));

    expect(await screen.findByText('Il nome è obbligatorio')).toBeInTheDocument();
    expect(mockRegisterClientAction).not.toHaveBeenCalled();
  });

  it('invia nome, numero e password a registerClientAction e reindirizza su successo', async () => {
    mockRegisterClientAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<RegistratiPage />);

    await user.type(screen.getByLabelText('Nome e cognome'), 'Simone Matera');
    await user.type(screen.getByLabelText('Numero di telefono'), '366 4571614');
    await user.type(screen.getByLabelText('Password'), 'segreta123');
    await user.click(screen.getByRole('button', { name: /crea account/i }));

    await waitFor(() => {
      // zodResolver applica gia' la transform di webchatPhoneSchema
      // (normalizePhone) prima di chiamare onSubmit: il numero arriva qui
      // gia' normalizzato, non nella forma grezza digitata.
      expect(mockRegisterClientAction).toHaveBeenCalledWith({
        name: 'Simone Matera',
        phone: '393664571614',
        password: 'segreta123',
      });
    });
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/account');
    });
  });

  it('mostra il messaggio di errore se il numero e gia registrato, senza reindirizzare', async () => {
    mockRegisterClientAction.mockResolvedValue({
      success: false,
      error: 'Numero già registrato, prova ad accedere.',
    });
    const user = userEvent.setup();
    render(<RegistratiPage />);

    await user.type(screen.getByLabelText('Nome e cognome'), 'Simone Matera');
    await user.type(screen.getByLabelText('Numero di telefono'), '3664571614');
    await user.type(screen.getByLabelText('Password'), 'segreta123');
    await user.click(screen.getByRole('button', { name: /crea account/i }));

    expect(await screen.findByText('Numero già registrato, prova ad accedere.')).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
