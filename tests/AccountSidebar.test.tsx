/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockUsePathname = jest.fn();
jest.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
}));

const mockLogoutClientAction = jest.fn();
jest.mock('@/app/account/actions', () => ({
  logoutClientAction: (...args: unknown[]) => mockLogoutClientAction(...args),
}));

import AccountSidebar from '@/app/components/AccountSidebar';

describe('AccountSidebar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePathname.mockReturnValue('/account');
  });

  it('evidenzia la voce Dashboard come attiva quando il percorso corrente e /account', () => {
    render(<AccountSidebar isOpen onClose={jest.fn()} />);

    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveClass('bg-rust/15', 'text-rust');
    expect(screen.getByRole('link', { name: 'Prenota' })).not.toHaveClass('bg-rust/15');
  });

  it('mostra la voce Profilo, che porta a /account/profilo', () => {
    render(<AccountSidebar isOpen onClose={jest.fn()} />);

    expect(screen.getByRole('link', { name: 'Profilo' })).toHaveAttribute('href', '/account/profilo');
  });

  it('evidenzia la voce Prenota come attiva quando il percorso corrente e /account/prenota', () => {
    mockUsePathname.mockReturnValue('/account/prenota');

    render(<AccountSidebar isOpen onClose={jest.fn()} />);

    expect(screen.getByRole('link', { name: 'Prenota' })).toHaveClass('bg-rust/15', 'text-rust');
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveClass('bg-rust/15');
  });

  it('chiama onClose al click su una voce di navigazione', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    render(<AccountSidebar isOpen onClose={onClose} />);

    await user.click(screen.getByRole('link', { name: 'Prenota' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('chiama onClose al click sullo scrim', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const { container } = render(<AccountSidebar isOpen onClose={onClose} />);

    const scrim = container.querySelector('[aria-hidden="true"]');
    expect(scrim).not.toBeNull();
    await user.click(scrim!);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Esci e un bottone di submit dentro un form separato dalla navigazione (Server Action di logout)', () => {
    render(<AccountSidebar isOpen onClose={jest.fn()} />);

    const exitButton = screen.getByRole('button', { name: 'Esci' });
    expect(exitButton).toHaveAttribute('type', 'submit');
    expect(exitButton.closest('form')).not.toBeNull();
  });
});
