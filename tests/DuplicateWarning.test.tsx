/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import DuplicateWarning from '@/app/components/DuplicateWarning';

const TIMEZONE = 'Europe/Rome';
const CALENDAR_URL = 'https://calendar.google.com/calendar/r';

describe('DuplicateWarning', () => {
  it('non mostra nulla quando non ci sono duplicati', () => {
    const { container } = render(
      <DuplicateWarning count={0} dayKeys={[]} timezone={TIMEZONE} calendarUrl={CALENDAR_URL} />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('usa il singolare per un solo doppione, con la data', () => {
    render(
      <DuplicateWarning
        count={1}
        dayKeys={['2026-07-25']}
        timezone={TIMEZONE}
        calendarUrl={CALENDAR_URL}
      />
    );

    expect(
      screen.getByText('Rilevato 1 possibile doppione (sabato 25 luglio) —')
    ).toBeInTheDocument();
  });

  it('bug riprodotto: usa il plurale e elenca tutte le date distinte quando i doppioni sono in giorni diversi', () => {
    render(
      <DuplicateWarning
        count={3}
        dayKeys={['2026-07-25', '2026-07-25', '2026-07-26']}
        timezone={TIMEZONE}
        calendarUrl={CALENDAR_URL}
      />
    );

    expect(
      screen.getByText('Rilevati 3 possibili doppioni (sabato 25 luglio, domenica 26 luglio) —')
    ).toBeInTheDocument();
  });

  it('il link punta al calendario passato come prop', () => {
    render(
      <DuplicateWarning
        count={1}
        dayKeys={['2026-07-25']}
        timezone={TIMEZONE}
        calendarUrl={CALENDAR_URL}
      />
    );

    expect(screen.getByRole('link', { name: 'controlla il calendario' })).toHaveAttribute(
      'href',
      CALENDAR_URL
    );
  });
});
