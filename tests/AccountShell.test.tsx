/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

const mockUsePathname = jest.fn();
jest.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
}));

import AccountShell from '@/app/components/AccountShell';

describe('AccountShell', () => {
  beforeEach(() => {
    mockUsePathname.mockReturnValue('/account');
  });

  it('renderizza i figli', () => {
    render(
      <AccountShell>
        <p>Contenuto della pagina</p>
      </AccountShell>
    );

    expect(screen.getByText('Contenuto della pagina')).toBeInTheDocument();
  });

  it('mostra la bottom nav con le tre voci principali (nessun drawer/hamburger: rimossi, ridondanti con la nav in basso)', () => {
    render(
      <AccountShell>
        <p>Contenuto</p>
      </AccountShell>
    );

    expect(screen.getByRole('navigation')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Apri il menu')).not.toBeInTheDocument();
  });
});
