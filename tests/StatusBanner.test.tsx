/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import StatusBanner from '@/app/components/StatusBanner';

const TIMEZONE = 'Europe/Rome';

describe('StatusBanner', () => {
  it('mostra l-etichetta dell-indicatore Calendar', () => {
    render(
      <StatusBanner status={{ calendarConnected: false, lastMessageAt: null }} timezone={TIMEZONE} />
    );

    expect(screen.getByText('Google Calendar collegato')).toBeInTheDocument();
    expect(screen.queryByText('WhatsApp collegato')).not.toBeInTheDocument();
  });

  it('mostra "mai" se non e mai arrivato nessun messaggio', () => {
    render(
      <StatusBanner status={{ calendarConnected: true, lastMessageAt: null }} timezone={TIMEZONE} />
    );

    expect(screen.getByText('mai')).toBeInTheDocument();
  });

  it('mostra il tempo relativo dell-ultimo messaggio quando presente', () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000).toISOString();

    render(
      <StatusBanner
        status={{ calendarConnected: true, lastMessageAt: twoHoursAgo }}
        timezone={TIMEZONE}
      />
    );

    expect(screen.getByText('2 ore fa')).toBeInTheDocument();
  });
});
