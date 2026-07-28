/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import BusinessLoadError from '@/app/components/BusinessLoadError';

describe('BusinessLoadError', () => {
  it('mostra un messaggio onesto quando la configurazione non e raggiungibile', () => {
    render(<BusinessLoadError />);

    expect(
      screen.getByText(/non riesco a caricare la configurazione del salone/i)
    ).toBeInTheDocument();
  });
});
