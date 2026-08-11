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

jest.mock('@/app/login/actions', () => ({
  signOutAction: jest.fn(),
}));

import AdminShell from '@/app/components/AdminShell';

describe('AdminShell', () => {
  beforeEach(() => {
    mockUsePathname.mockReturnValue('/');
  });

  it('renderizza i figli', () => {
    render(
      <AdminShell>
        <p>Contenuto della pagina</p>
      </AdminShell>
    );

    expect(screen.getByText('Contenuto della pagina')).toBeInTheDocument();
  });

  it('il tocco sull-hamburger apre la sidebar', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <AdminShell>
        <p>Contenuto</p>
      </AdminShell>
    );

    const drawer = () => container.querySelector('aside');
    expect(drawer()).toHaveAttribute('aria-hidden', 'true');

    await user.click(screen.getByLabelText('Apri il menu'));

    expect(drawer()).toHaveAttribute('aria-hidden', 'false');
  });
});
