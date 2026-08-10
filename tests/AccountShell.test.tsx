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

jest.mock('@/app/account/actions', () => ({
  logoutClientAction: jest.fn(),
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

  it('il tocco sull-hamburger apre la sidebar', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <AccountShell>
        <p>Contenuto</p>
      </AccountShell>
    );

    const drawer = () => container.querySelector('aside');
    expect(drawer()).toHaveAttribute('aria-hidden', 'true');

    await user.click(screen.getByLabelText('Apri il menu'));

    expect(drawer()).toHaveAttribute('aria-hidden', 'false');
  });
});
