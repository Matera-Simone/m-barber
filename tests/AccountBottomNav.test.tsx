/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

const mockUsePathname = jest.fn();
jest.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
}));

import AccountBottomNav from '@/app/components/AccountBottomNav';

describe('AccountBottomNav', () => {
  it('mostra le tre voci Home, Prenota, Profilo con i link giusti', () => {
    mockUsePathname.mockReturnValue('/account');
    render(<AccountBottomNav />);

    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/account');
    expect(screen.getByRole('link', { name: 'Prenota' })).toHaveAttribute(
      'href',
      '/account/prenota'
    );
    expect(screen.getByRole('link', { name: 'Profilo' })).toHaveAttribute(
      'href',
      '/account/profilo'
    );
  });

  it('evidenzia Home come attiva solo su /account esatto', () => {
    mockUsePathname.mockReturnValue('/account');
    render(<AccountBottomNav />);

    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Prenota' })).not.toHaveAttribute('aria-current');
  });

  it('evidenzia Prenota come attiva su /account/prenota', () => {
    mockUsePathname.mockReturnValue('/account/prenota');
    render(<AccountBottomNav />);

    expect(screen.getByRole('link', { name: 'Prenota' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('evidenzia Profilo come attiva su /account/profilo', () => {
    mockUsePathname.mockReturnValue('/account/profilo');
    render(<AccountBottomNav />);

    expect(screen.getByRole('link', { name: 'Profilo' })).toHaveAttribute('aria-current', 'page');
  });
});
