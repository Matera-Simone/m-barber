/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AccountLoginPage from '@/app/account/login/page';

const mockLoginClientAction = jest.fn();
jest.mock('@/app/account/actions', () => ({
  loginClientAction: (...args: unknown[]) => mockLoginClientAction(...args),
}));

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

describe('AccountLoginPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('invia numero e password a loginClientAction e reindirizza su successo', async () => {
    mockLoginClientAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<AccountLoginPage />);

    await user.type(screen.getByLabelText('Numero di telefono'), '3664571614');
    await user.type(screen.getByLabelText('Password'), 'segreta123');
    await user.click(screen.getByRole('button', { name: /accedi/i }));

    await waitFor(() => {
      // Stesso motivo di RegistratiPage.test.tsx: zodResolver normalizza
      // il numero prima di chiamare onSubmit.
      expect(mockLoginClientAction).toHaveBeenCalledWith({
        phone: '393664571614',
        password: 'segreta123',
      });
    });
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/account');
    });
  });

  it('mostra il messaggio di errore generico su credenziali sbagliate, senza reindirizzare', async () => {
    mockLoginClientAction.mockResolvedValue({ success: false, error: 'Numero o password non corretti.' });
    const user = userEvent.setup();
    render(<AccountLoginPage />);

    await user.type(screen.getByLabelText('Numero di telefono'), '3664571614');
    await user.type(screen.getByLabelText('Password'), 'sbagliata123');
    await user.click(screen.getByRole('button', { name: /accedi/i }));

    expect(await screen.findByText('Numero o password non corretti.')).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('mostra un link verso il recupero password', () => {
    render(<AccountLoginPage />);

    expect(screen.getByRole('link', { name: 'Password dimenticata?' })).toHaveAttribute(
      'href',
      '/account/recupera-password'
    );
  });
});
