/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import AddToCalendarButton, { isAndroidUserAgent } from '@/app/components/AddToCalendarButton';

const ICS_HREF = '/account/calendario/appt-1';
const GOOGLE_URL = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Taglio';

const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

function setUserAgent(userAgent: string) {
  Object.defineProperty(window.navigator, 'userAgent', { value: userAgent, configurable: true });
}

describe('isAndroidUserAgent', () => {
  it('riconosce Android e non confonde un iPhone', () => {
    expect(isAndroidUserAgent(ANDROID_UA)).toBe(true);
    expect(isAndroidUserAgent(IPHONE_UA)).toBe(false);
  });
});

describe('AddToCalendarButton', () => {
  it('su iPhone porta al file .ics, nella stessa scheda', async () => {
    setUserAgent(IPHONE_UA);

    render(<AddToCalendarButton icsHref={ICS_HREF} googleCalendarUrl={GOOGLE_URL} />);

    const link = screen.getByRole('link', { name: /aggiungi al calendario/i });
    await waitFor(() => expect(link).toHaveAttribute('href', ICS_HREF));
    expect(link).not.toHaveAttribute('target');
  });

  it('bug reale: su Android porta a Google Calendar invece di scaricare il file, in una nuova scheda', async () => {
    setUserAgent(ANDROID_UA);

    render(<AddToCalendarButton icsHref={ICS_HREF} googleCalendarUrl={GOOGLE_URL} />);

    const link = screen.getByRole('link', { name: /aggiungi al calendario/i });
    await waitFor(() => expect(link).toHaveAttribute('href', GOOGLE_URL));
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
