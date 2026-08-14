/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { act, render } from '@testing-library/react';
import SplashScreen from '@/app/components/SplashScreen';

describe('SplashScreen', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('e visibile subito dopo il montaggio', () => {
    const { container } = render(<SplashScreen />);

    expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
  });

  it('bug reale corretto: il contenitore e bianco e opaco fin dal primissimo render, prima che qualunque timer scatti (mai un flash dello sfondo scuro dietro)', () => {
    const { container } = render(<SplashScreen />);

    const overlay = container.querySelector('[aria-hidden="true"]');
    expect(overlay).toHaveClass('bg-[#fefefe]');
    expect(overlay).toHaveClass('opacity-100');
    expect(overlay).not.toHaveClass('opacity-0');
  });

  it('bug reale corretto: lo sfondo del contenitore combacia esattamente con lo sfondo di icon-512.png (#fefefe, non il bianco puro di Tailwind), altrimenti si vede un riquadro attorno al logo', () => {
    const { container } = render(<SplashScreen />);

    const overlay = container.querySelector('[aria-hidden="true"]');
    expect(overlay).not.toHaveClass('bg-white');
  });

  it('si rimuove dal DOM da sola dopo la transizione, senza restare per sempre', () => {
    const { container } = render(<SplashScreen />);

    act(() => {
      jest.advanceTimersByTime(2000);
    });

    expect(container).toBeEmptyDOMElement();
  });
});
