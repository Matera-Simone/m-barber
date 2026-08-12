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

  it('si rimuove dal DOM da sola dopo la transizione, senza restare per sempre', () => {
    const { container } = render(<SplashScreen />);

    act(() => {
      jest.advanceTimersByTime(2000);
    });

    expect(container).toBeEmptyDOMElement();
  });
});
