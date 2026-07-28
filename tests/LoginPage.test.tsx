/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LoginPage from '@/app/login/page';

const mockSignInAction = jest.fn();
jest.mock('@/app/login/actions', () => ({
  signInAction: (...args: unknown[]) => mockSignInAction(...args),
}));

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

describe('LoginPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('mostra errori di validazione senza chiamare signInAction se i campi sono vuoti', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.click(screen.getByRole('button', { name: /accedi/i }));

    expect(await screen.findByText('Email non valida')).toBeInTheDocument();
    expect(mockSignInAction).not.toHaveBeenCalled();
  });

  it('invia email e password a signInAction', async () => {
    mockSignInAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText('Email'), 'mario@esempio.it');
    await user.type(screen.getByLabelText('Password'), 'segreta123');
    await user.click(screen.getByRole('button', { name: /accedi/i }));

    await waitFor(() => {
      expect(mockSignInAction).toHaveBeenCalledWith({
        email: 'mario@esempio.it',
        password: 'segreta123',
      });
    });
  });

  it('bug corretto: dopo un login riuscito reindirizza alla home lato client (router.push), non si aspetta un redirect da signInAction', async () => {
    mockSignInAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText('Email'), 'mario@esempio.it');
    await user.type(screen.getByLabelText('Password'), 'segreta123');
    await user.click(screen.getByRole('button', { name: /accedi/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/');
    });
  });

  it('mostra l-errore restituito da signInAction se le credenziali sono sbagliate, senza reindirizzare', async () => {
    mockSignInAction.mockResolvedValue({ success: false, error: 'Email o password non corretti.' });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText('Email'), 'mario@esempio.it');
    await user.type(screen.getByLabelText('Password'), 'sbagliata');
    await user.click(screen.getByRole('button', { name: /accedi/i }));

    expect(await screen.findByText('Email o password non corretti.')).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('bug corretto: dopo un login riuscito il pulsante resta disattivato anche dopo che isSubmitting torna false, finche la navigazione non e completata', async () => {
    // router.push non fa mai il vero unmount qui (mockato): se il pulsante
    // si riattivasse in questa finestra, un secondo tocco/click accidentale
    // invierebbe una seconda richiesta di login mentre si e' ancora sulla
    // pagina — esattamente il bug segnalato.
    mockSignInAction.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText('Email'), 'mario@esempio.it');
    await user.type(screen.getByLabelText('Password'), 'segreta123');
    await user.click(screen.getByRole('button', { name: /accedi/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/');
    });

    expect(screen.getByRole('button', { name: /accesso/i })).toBeDisabled();
  });

  it('riattiva il pulsante se il login fallisce, cosi si puo riprovare', async () => {
    mockSignInAction.mockResolvedValue({ success: false, error: 'Email o password non corretti.' });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText('Email'), 'mario@esempio.it');
    await user.type(screen.getByLabelText('Password'), 'sbagliata');
    await user.click(screen.getByRole('button', { name: /accedi/i }));

    await screen.findByText('Email o password non corretti.');

    expect(screen.getByRole('button', { name: 'Accedi' })).toBeEnabled();
  });
});
