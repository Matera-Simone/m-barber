import { findServiceByName, pickRecentServices } from '@/lib/recentServices';
import type { ServiceRecord } from '@/lib/services';

function service(overrides: Partial<ServiceRecord> = {}): ServiceRecord {
  return {
    id: 'svc-1',
    name: 'Taglio',
    durationMinutes: 30,
    priceEuros: 20,
    ...overrides,
  };
}

const CATALOG: ServiceRecord[] = [
  service({ id: 'svc-barba', name: 'Barba' }),
  service({ id: 'svc-taglio', name: 'Taglio' }),
  service({ id: 'svc-taglio-barba', name: 'Taglio e Barba' }),
];

describe('findServiceByName', () => {
  it('trova il servizio con nome corrispondente', () => {
    expect(findServiceByName(CATALOG, 'Taglio')?.id).toBe('svc-taglio');
  });

  it('restituisce null se nessun servizio del catalogo corrisponde (es. rinominato/rimosso)', () => {
    expect(findServiceByName(CATALOG, 'Servizio sparito')).toBeNull();
  });
});

describe('pickRecentServices', () => {
  it('usa i servizi dello storico, in ordine di recenza, deduplicati', () => {
    const result = pickRecentServices(['Taglio', 'Barba', 'Taglio'], CATALOG, 2);

    expect(result.map((s) => s.id)).toEqual(['svc-taglio', 'svc-barba']);
  });

  it('ignora un nome dello storico che non corrisponde a nessun servizio attuale, completando comunque fino a max', () => {
    const result = pickRecentServices(['Servizio sparito', 'Barba'], CATALOG, 2);

    // "Servizio sparito" non trova match: lo slot libero viene riempito
    // dal catalogo (stesso comportamento di "storico insufficiente").
    expect(result.map((s) => s.id)).toEqual(['svc-barba', 'svc-taglio']);
  });

  it('completa con altri servizi del catalogo se lo storico non basta a riempire max', () => {
    const result = pickRecentServices(['Barba'], CATALOG, 2);

    expect(result.map((s) => s.id)).toEqual(['svc-barba', 'svc-taglio']);
  });

  it('senza storico, propone i primi servizi del catalogo', () => {
    const result = pickRecentServices([], CATALOG, 2);

    expect(result.map((s) => s.id)).toEqual(['svc-barba', 'svc-taglio']);
  });

  it('non restituisce mai piu di max risultati', () => {
    const result = pickRecentServices(['Taglio', 'Barba', 'Taglio e Barba'], CATALOG, 1);

    expect(result).toHaveLength(1);
  });
});
