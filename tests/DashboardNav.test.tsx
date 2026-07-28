/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import DashboardNav from '@/app/components/DashboardNav';

jest.mock('@/app/login/actions', () => ({
  signOutAction: jest.fn(),
}));

describe('DashboardNav', () => {
  it('mostra il pulsante Esci dentro un form (nessun JS client necessario)', () => {
    render(<DashboardNav current="home" />);

    const button = screen.getByRole('button', { name: 'Esci' });
    expect(button).toBeInTheDocument();
    expect(button.closest('form')).not.toBeNull();
  });

  it('marca Home come pagina corrente quando current e "home"', () => {
    render(<DashboardNav current="home" />);

    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Impostazioni' })).not.toHaveAttribute('aria-current');
  });

  it('marca Impostazioni come pagina corrente quando current e "impostazioni"', () => {
    render(<DashboardNav current="impostazioni" />);

    expect(screen.getByRole('link', { name: 'Impostazioni' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('collega ai due percorsi corretti', () => {
    render(<DashboardNav current="home" />);

    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Impostazioni' })).toHaveAttribute(
      'href',
      '/impostazioni'
    );
  });
});
