/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import PrivacyPage from '@/app/privacy/page';

describe('PrivacyPage', () => {
  it('mostra il titolo e la data di ultimo aggiornamento', () => {
    render(<PrivacyPage />);

    expect(screen.getByRole('heading', { level: 1, name: /informativa sulla privacy/i })).toBeInTheDocument();
    expect(screen.getByText(/19 agosto 2026/)).toBeInTheDocument();
  });

  it('elenca tutte e 10 le sezioni previste dal testo fornito', () => {
    render(<PrivacyPage />);

    for (let n = 1; n <= 10; n += 1) {
      expect(screen.getByRole('heading', { level: 2, name: new RegExp(`^${n}\\.`) })).toBeInTheDocument();
    }
  });

  it('mostra l-email di contatto per i diritti dell-utente e per il titolare', () => {
    render(<PrivacyPage />);

    expect(screen.getAllByText('s.matera@barr.digital').length).toBeGreaterThanOrEqual(3);
  });
});
