/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import StatusBanner from '@/app/components/StatusBanner';

describe('StatusBanner', () => {
  it('mostra l-etichetta dell-indicatore Calendar', () => {
    render(<StatusBanner status={{ calendarConnected: false }} />);

    expect(screen.getByText('Google Calendar collegato')).toBeInTheDocument();
    expect(screen.queryByText('WhatsApp collegato')).not.toBeInTheDocument();
  });

  it('bug da prevenire: non mostra piu l-etichetta "Ultimo messaggio ricevuto" (WhatsApp non e il canale in uso in questa fase)', () => {
    render(<StatusBanner status={{ calendarConnected: true }} />);

    expect(screen.queryByText(/ultimo messaggio/i)).not.toBeInTheDocument();
  });
});
