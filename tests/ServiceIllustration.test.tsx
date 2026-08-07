/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import ServiceIllustration from '@/app/components/ServiceIllustration';

function iconKeyFor(name: string): string | null {
  const { container } = render(<ServiceIllustration name={name} />);
  return container.querySelector('[data-service-icon]')?.getAttribute('data-service-icon') ?? null;
}

describe('ServiceIllustration', () => {
  it('sceglie la chiave "taglio" per "Taglio"', () => {
    expect(iconKeyFor('Taglio')).toBe('taglio');
  });

  it('sceglie la chiave "taglio-barba" per "Taglio e Barba"', () => {
    expect(iconKeyFor('Taglio e Barba')).toBe('taglio-barba');
  });

  it('sceglie la chiave "shampoo-taglio" per "Shampoo e Taglio"', () => {
    expect(iconKeyFor('Shampoo e Taglio')).toBe('shampoo-taglio');
  });

  it('sceglie la chiave "solo-barba" per "Solo Barba"', () => {
    expect(iconKeyFor('Solo Barba')).toBe('solo-barba');
  });

  it('sceglie la chiave "rasatura" per "Rasatura"', () => {
    expect(iconKeyFor('Rasatura')).toBe('rasatura');
  });

  it('riconosce varianti del nome non identiche a quelle configurate ("Taglio uomo")', () => {
    expect(iconKeyFor('Taglio uomo')).toBe('taglio');
  });

  it('non e sensibile a maiuscole o accenti', () => {
    expect(iconKeyFor('RASATURA')).toBe('rasatura');
    expect(iconKeyFor('BARBA')).toBe('solo-barba');
  });

  it('bug da prevenire: "barba" e "taglio" insieme scelgono l-illustrazione combinata, non solo una delle due', () => {
    expect(iconKeyFor('Taglio e rifinitura barba')).toBe('taglio-barba');
  });

  it('ricade sull-illustrazione generica per un servizio che non corrisponde a nessuna parola chiave, mai su nessuna icona', () => {
    expect(iconKeyFor('Colore')).toBe('generico');
  });

  it('le scene disegnate si scalano al contenitore (100%), non a un pixel fisso', () => {
    const { container } = render(<ServiceIllustration name="Colore" />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('width', '100%');
    expect(svg).toHaveAttribute('height', '100%');
    expect(svg).toHaveAttribute('viewBox', '0 0 54 54');
  });

  it('"Taglio" usa l-immagine fotografica fornita, non una scena disegnata', () => {
    const { container } = render(<ServiceIllustration name="Taglio" />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', '/services/taglio.png');
    expect(container.querySelector('svg')).not.toBeInTheDocument();
  });

  it('"Solo Barba" usa l-immagine fotografica fornita, non una scena disegnata', () => {
    const { container } = render(<ServiceIllustration name="Solo Barba" />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', '/services/solo-barba.png');
    expect(container.querySelector('svg')).not.toBeInTheDocument();
  });

  it('"Shampoo e Taglio" usa la sua propria immagine, non quella di "Taglio"', () => {
    const { container } = render(<ServiceIllustration name="Shampoo e Taglio" />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', '/services/shampoo-taglio.png');
    expect(container.querySelector('svg')).not.toBeInTheDocument();
  });

  it('"Taglio e Barba" usa la sua propria immagine, non quella di "Taglio" o "Solo Barba"', () => {
    const { container } = render(<ServiceIllustration name="Taglio e Barba" />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', '/services/taglio-barba.png');
    expect(container.querySelector('svg')).not.toBeInTheDocument();
  });

  it('"Rasatura" usa la sua propria immagine, non una scena disegnata', () => {
    const { container } = render(<ServiceIllustration name="Rasatura" />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', '/services/rasatura.png');
    expect(container.querySelector('svg')).not.toBeInTheDocument();
  });

  it('bug da prevenire: un servizio non riconosciuto resta una scena disegnata, non una delle foto', () => {
    const { container } = render(<ServiceIllustration name="Colore" />);
    expect(container.querySelector('img')).not.toBeInTheDocument();
    expect(container.querySelector('svg')).toBeInTheDocument();
  });
});
