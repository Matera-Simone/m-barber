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

// AdminReportChat chiama fetch al mount solo se l-utente scrive un
// messaggio, ma resta comunque un componente reale non necessario per
// questi test — mockato come passthrough per restare concentrati sul
// comportamento del guscio (apertura/chiusura drawer e overlay), non
// sulla chat stessa (che ha i suoi test dedicati).
jest.mock('@/app/components/AdminReportChat', () => ({
  __esModule: true,
  default: () => <div data-testid="admin-report-chat" />,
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

  it('"Resoconto" apre l-overlay del resoconto e richiude la sidebar', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <AdminShell>
        <p>Contenuto</p>
      </AdminShell>
    );

    await user.click(screen.getByLabelText('Apri il menu'));
    await user.click(screen.getByText('Resoconto'));

    expect(screen.getByTestId('admin-report-chat')).toBeInTheDocument();
    expect(container.querySelector('aside')).toHaveAttribute('aria-hidden', 'true');
  });

  it('il resoconto si chiude al tocco su "Chiudi il resoconto"', async () => {
    const user = userEvent.setup();
    render(
      <AdminShell>
        <p>Contenuto</p>
      </AdminShell>
    );

    await user.click(screen.getByLabelText('Apri il menu'));
    await user.click(screen.getByText('Resoconto'));
    await user.click(screen.getByLabelText('Chiudi il resoconto'));

    expect(screen.queryByTestId('admin-report-chat')).not.toBeInTheDocument();
  });
});
