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

const mockSignOutAction = jest.fn();
jest.mock('@/app/login/actions', () => ({
  signOutAction: (...args: unknown[]) => mockSignOutAction(...args),
}));

import AdminSidebar from '@/app/components/AdminSidebar';

describe('AdminSidebar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePathname.mockReturnValue('/');
  });

  it('evidenzia la voce Home come attiva quando il percorso corrente e /', () => {
    render(<AdminSidebar isOpen onClose={jest.fn()} onOpenReport={jest.fn()} />);

    expect(screen.getByRole('link', { name: 'Home' })).toHaveClass('bg-rust/15', 'text-rust');
    expect(screen.getByRole('link', { name: 'Impostazioni' })).not.toHaveClass('bg-rust/15');
  });

  it('evidenzia la voce Impostazioni come attiva quando il percorso corrente e /impostazioni', () => {
    mockUsePathname.mockReturnValue('/impostazioni');

    render(<AdminSidebar isOpen onClose={jest.fn()} onOpenReport={jest.fn()} />);

    expect(screen.getByRole('link', { name: 'Impostazioni' })).toHaveClass('bg-rust/15', 'text-rust');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveClass('bg-rust/15');
  });

  it('collega ai due percorsi corretti', () => {
    render(<AdminSidebar isOpen onClose={jest.fn()} onOpenReport={jest.fn()} />);

    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Impostazioni' })).toHaveAttribute(
      'href',
      '/impostazioni'
    );
  });

  it('chiama onClose al click su una voce di navigazione', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    render(<AdminSidebar isOpen onClose={onClose} onOpenReport={jest.fn()} />);

    await user.click(screen.getByRole('link', { name: 'Impostazioni' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('chiama onClose al click sullo scrim', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const { container } = render(
      <AdminSidebar isOpen onClose={onClose} onOpenReport={jest.fn()} />
    );

    const scrim = container.querySelector('[aria-hidden="true"]');
    expect(scrim).not.toBeNull();
    await user.click(scrim!);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('la voce "Resoconto" ha sempre lo stile moss, non quello di stato attivo', () => {
    render(<AdminSidebar isOpen onClose={jest.fn()} onOpenReport={jest.fn()} />);

    expect(screen.getByText('Resoconto')).toHaveClass('bg-moss/15', 'text-moss');
  });

  it('chiama onOpenReport (non onClose direttamente) al click su "Resoconto"', async () => {
    const user = userEvent.setup();
    const onOpenReport = jest.fn();
    render(<AdminSidebar isOpen onClose={jest.fn()} onOpenReport={onOpenReport} />);

    await user.click(screen.getByText('Resoconto'));

    expect(onOpenReport).toHaveBeenCalledTimes(1);
  });

  it('Esci e un bottone di submit dentro un form separato dalla navigazione (Server Action di logout)', () => {
    render(<AdminSidebar isOpen onClose={jest.fn()} onOpenReport={jest.fn()} />);

    const exitButton = screen.getByRole('button', { name: 'Esci' });
    expect(exitButton).toHaveAttribute('type', 'submit');
    expect(exitButton.closest('form')).not.toBeNull();
  });
});
