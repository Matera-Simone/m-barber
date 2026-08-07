/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import AccountManifestLink from '@/app/components/AccountManifestLink';

describe('AccountManifestLink', () => {
  afterEach(() => {
    document.head.querySelectorAll('link[rel="manifest"]').forEach((el) => el.remove());
  });

  it('bug reale corretto: punta il tag <link rel="manifest"> a /account, non a quello della dashboard admin lasciato da Next.js', () => {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = '/manifest.webmanifest';
    document.head.appendChild(link);

    render(<AccountManifestLink />);

    expect(document.querySelector('link[rel="manifest"]')).toHaveAttribute(
      'href',
      '/account/manifest.webmanifest'
    );
  });

  it('crea il tag se non esiste ancora nessun link manifest in pagina', () => {
    render(<AccountManifestLink />);

    expect(document.querySelector('link[rel="manifest"]')).toHaveAttribute(
      'href',
      '/account/manifest.webmanifest'
    );
  });

  it('non renderizza nulla nel DOM (solo l-effetto sul <head>)', () => {
    const { container } = render(<AccountManifestLink />);

    expect(container).toBeEmptyDOMElement();
  });
});
