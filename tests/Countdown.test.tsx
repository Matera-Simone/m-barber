/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import Countdown, { splitRemaining } from '@/app/components/Countdown';

describe('splitRemaining', () => {
  it('scompone i millisecondi in giorni, ore, minuti e secondi', () => {
    const ms = ((2 * 24 + 4) * 3600 + 5 * 60 + 9) * 1000;

    expect(splitRemaining(ms)).toEqual({ days: 2, hours: 4, minutes: 5, seconds: 9 });
  });

  it('non va mai in negativo', () => {
    expect(splitRemaining(-5000)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });
});

describe('Countdown', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-01T10:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('mostra il tempo mancante e scende ogni secondo', () => {
    render(<Countdown startTime="2026-10-02T12:30:05.000Z" />);

    // 1 giorno, 2 ore, 30 minuti, 5 secondi
    const timer = screen.getByRole('timer');
    expect(timer).toHaveTextContent('01giorni02ore30min05sec');

    act(() => {
      jest.advanceTimersByTime(1000);
    });

    expect(timer).toHaveTextContent('01giorni02ore30min04sec');
  });

  it('arrivato all-orario non mostra numeri negativi ma un messaggio', () => {
    render(<Countdown startTime="2026-10-01T10:00:02.000Z" />);

    act(() => {
      jest.advanceTimersByTime(3000);
    });

    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByText(/ci siamo/i)).toBeInTheDocument();
  });
});
