/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RecuperaPasswordPage from '@/app/account/recupera-password/page';

const mockRequestPasswordResetAction = jest.fn();
const mockResetClientPasswordAction = jest.fn();
jest.mock('@/app/account/actions', () => ({
  requestPasswordResetAction: (...args: unknown[]) => mockRequestPasswordResetAction(...args),
  resetClientPasswordAction: (...args: unknown[]) => mockResetClientPasswordAction(...args),
}));

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

describe('RecuperaPasswordPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('passo 1: mostra un errore di validazione senza chiamare requestPasswordResetAction se l-email non e valida', async () => {
    const user = userEvent.setup();
    render(<RecuperaPasswordPage />);

    await user.type(screen.getByLabelText('Email'), 'non-una-email');
    await user.click(screen.getByRole('button', { name: /manda il codice/i }));

    expect(await screen.findByText('Email non valida')).toBeInTheDocument();
    expect(mockRequestPasswordResetAction).not.toHaveBeenCalled();
  });

  it('passo 1 -> 2: su successo passa al passo del codice, con l-email normalizzata', async () => {
    mockRequestPasswordResetAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<RecuperaPasswordPage />);

    await user.type(screen.getByLabelText('Email'), 'Maria@Esempio.it');
    await user.click(screen.getByRole('button', { name: /manda il codice/i }));

    await waitFor(() => {
      expect(mockRequestPasswordResetAction).toHaveBeenCalledWith({ email: 'maria@esempio.it' });
    });
    expect(await screen.findByLabelText('Codice')).toBeInTheDocument();
    expect(screen.getByText(/maria@esempio\.it/)).toBeInTheDocument();
  });

  it('passo 2: mostra un errore di validazione senza chiamare resetClientPasswordAction se il codice non ha 6 cifre', async () => {
    mockRequestPasswordResetAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<RecuperaPasswordPage />);

    await user.type(screen.getByLabelText('Email'), 'maria@esempio.it');
    await user.click(screen.getByRole('button', { name: /manda il codice/i }));
    await screen.findByLabelText('Codice');

    await user.type(screen.getByLabelText('Codice'), '123');
    await user.type(screen.getByLabelText('Nuova password'), 'nuovaPassword123');
    await user.click(screen.getByRole('button', { name: /reimposta password/i }));

    expect(await screen.findByText('Il codice deve avere 6 cifre')).toBeInTheDocument();
    expect(mockResetClientPasswordAction).not.toHaveBeenCalled();
  });

  it('passo 2: con codice e password validi, chiama resetClientPasswordAction e reindirizza al login', async () => {
    mockRequestPasswordResetAction.mockResolvedValue({ success: true });
    mockResetClientPasswordAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<RecuperaPasswordPage />);

    await user.type(screen.getByLabelText('Email'), 'maria@esempio.it');
    await user.click(screen.getByRole('button', { name: /manda il codice/i }));
    await screen.findByLabelText('Codice');

    await user.type(screen.getByLabelText('Codice'), '123456');
    await user.type(screen.getByLabelText('Nuova password'), 'nuovaPassword123');
    await user.click(screen.getByRole('button', { name: /reimposta password/i }));

    await waitFor(() => {
      expect(mockResetClientPasswordAction).toHaveBeenCalledWith({
        email: 'maria@esempio.it',
        code: '123456',
        password: 'nuovaPassword123',
      });
    });
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/account/login');
    });
  });

  it('passo 2: mostra il messaggio di errore se il codice non e valido, senza reindirizzare', async () => {
    mockRequestPasswordResetAction.mockResolvedValue({ success: true });
    mockResetClientPasswordAction.mockResolvedValue({ success: false, error: 'Codice non valido o scaduto.' });
    const user = userEvent.setup();
    render(<RecuperaPasswordPage />);

    await user.type(screen.getByLabelText('Email'), 'maria@esempio.it');
    await user.click(screen.getByRole('button', { name: /manda il codice/i }));
    await screen.findByLabelText('Codice');

    await user.type(screen.getByLabelText('Codice'), '000000');
    await user.type(screen.getByLabelText('Nuova password'), 'nuovaPassword123');
    await user.click(screen.getByRole('button', { name: /reimposta password/i }));

    expect(await screen.findByText('Codice non valido o scaduto.')).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('passo 1: indica cosa fare se il codice non arriva (spam, account senza email), per chiunque', () => {
    render(<RecuperaPasswordPage />);

    expect(screen.getByText(/controlla nello spam/i)).toBeInTheDocument();
    expect(screen.getByText(/contatta il salone/i)).toBeInTheDocument();
  });
});
