/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import RegisterServiceWorker from '@/app/components/RegisterServiceWorker';

describe('RegisterServiceWorker', () => {
  it('registra /sw.js al mount, su qualunque pagina', async () => {
    const mockRegister = jest.fn().mockResolvedValue({});
    Object.defineProperty(window.navigator, 'serviceWorker', {
      value: { register: mockRegister },
      configurable: true,
    });

    const { container } = render(<RegisterServiceWorker />);

    expect(mockRegister).toHaveBeenCalledWith('/sw.js');
    expect(container).toBeEmptyDOMElement();
  });

  it('non fa nulla, senza errori, se il browser non supporta i service worker', () => {
    Object.defineProperty(window.navigator, 'serviceWorker', { value: undefined, configurable: true });

    expect(() => render(<RegisterServiceWorker />)).not.toThrow();
  });

  it('bug da prevenire: un rifiuto della registrazione non deve propagarsi come eccezione non gestita', async () => {
    const mockRegister = jest.fn().mockRejectedValue(new Error('non disponibile'));
    Object.defineProperty(window.navigator, 'serviceWorker', {
      value: { register: mockRegister },
      configurable: true,
    });

    render(<RegisterServiceWorker />);

    await Promise.resolve();
    expect(mockRegister).toHaveBeenCalled();
  });
});
