import {
  appointmentDurationMinutes,
  computeTodayKpis,
  findNextAppointment,
  formatMinutesUntil,
  formatWorkDuration,
  nowLineIndex,
} from '@/lib/todayDashboard';
import type { RecentAppointmentItem } from '@/lib/recentAppointments';
import type { ServiceRecord } from '@/lib/services';

function item(overrides: Partial<RecentAppointmentItem> = {}): RecentAppointmentItem {
  return {
    id: 'appt-1',
    serviceName: 'Taglio',
    phoneNumber: '391234567890',
    clientName: 'Mario Rossi',
    startTime: '2026-09-03T10:00:00+02:00',
    endTime: '2026-09-03T10:30:00+02:00',
    createdAt: '2026-09-01T00:00:00Z',
    updatedAt: '2026-09-01T00:00:00Z',
    status: 'confirmed',
    ...overrides,
  };
}

function service(overrides: Partial<ServiceRecord> = {}): ServiceRecord {
  return { id: 'svc-1', name: 'Taglio', durationMinutes: 30, priceEuros: 13, ...overrides };
}

describe('appointmentDurationMinutes', () => {
  it('calcola i minuti da inizio/fine', () => {
    expect(
      appointmentDurationMinutes(item({ startTime: '2026-09-03T10:00:00Z', endTime: '2026-09-03T10:45:00Z' }))
    ).toBe(45);
  });
});

describe('computeTodayKpis', () => {
  const CATALOG: ServiceRecord[] = [
    service({ id: 'svc-taglio', name: 'Taglio', durationMinutes: 30, priceEuros: 13 }),
    service({ id: 'svc-barba', name: 'Barba', durationMinutes: 20, priceEuros: 10 }),
  ];

  it('conta solo gli appuntamenti confermati, sommando prezzo e durata dal catalogo', () => {
    const items = [
      item({ id: 'a', serviceName: 'Taglio', startTime: '2026-09-03T10:00:00Z', endTime: '2026-09-03T10:30:00Z' }),
      item({ id: 'b', serviceName: 'Barba', startTime: '2026-09-03T11:00:00Z', endTime: '2026-09-03T11:20:00Z' }),
      item({ id: 'c', status: 'cancelled' }),
    ];

    expect(computeTodayKpis(items, CATALOG)).toEqual({
      appointmentsCount: 2,
      revenueEuros: 23,
      workMinutes: 50,
    });
  });

  it('bug reale prevenuto: un servizio rinominato/rimosso dal catalogo non inventa un prezzo, conta 0', () => {
    const items = [item({ serviceName: 'Servizio sparito dal catalogo' })];

    expect(computeTodayKpis(items, CATALOG).revenueEuros).toBe(0);
  });

  it('un servizio senza prezzo configurato (null) conta 0, non blocca il resto della somma', () => {
    const catalogSenzaPrezzo = [service({ name: 'Taglio', priceEuros: null })];
    const items = [item({ serviceName: 'Taglio' }), item({ id: 'b', serviceName: 'Barba' })];

    expect(computeTodayKpis(items, catalogSenzaPrezzo).revenueEuros).toBe(0);
  });

  it('nessun appuntamento oggi: KPI tutti a zero', () => {
    expect(computeTodayKpis([], CATALOG)).toEqual({ appointmentsCount: 0, revenueEuros: 0, workMinutes: 0 });
  });
});

describe('findNextAppointment', () => {
  it('trova il primo appuntamento confermato ancora nel futuro, indipendentemente dall-ordine di arrivo', () => {
    const now = new Date('2026-09-03T09:00:00Z').getTime();
    const items = [
      item({ id: 'tardi', startTime: '2026-09-03T15:00:00Z' }),
      item({ id: 'presto', startTime: '2026-09-03T10:00:00Z' }),
    ];

    expect(findNextAppointment(items, now)?.id).toBe('presto');
  });

  it('ignora gli appuntamenti gia passati', () => {
    const now = new Date('2026-09-03T12:00:00Z').getTime();
    const items = [item({ id: 'passato', startTime: '2026-09-03T10:00:00Z' })];

    expect(findNextAppointment(items, now)).toBeNull();
  });

  it('ignora gli appuntamenti cancellati anche se nel futuro', () => {
    const now = new Date('2026-09-03T09:00:00Z').getTime();
    const items = [item({ id: 'cancellato', status: 'cancelled', startTime: '2026-09-03T10:00:00Z' })];

    expect(findNextAppointment(items, now)).toBeNull();
  });

  it('nessun appuntamento: null', () => {
    expect(findNextAppointment([], Date.now())).toBeNull();
  });
});

describe('formatWorkDuration', () => {
  it('solo minuti sotto l-ora', () => {
    expect(formatWorkDuration(45)).toBe('45 min');
  });

  it('ore esatte senza resto', () => {
    expect(formatWorkDuration(120)).toBe('2h');
  });

  it('ore e minuti', () => {
    expect(formatWorkDuration(210)).toBe('3h 30m');
  });

  it('zero o negativo: 0 min', () => {
    expect(formatWorkDuration(0)).toBe('0 min');
    expect(formatWorkDuration(-5)).toBe('0 min');
  });
});

describe('formatMinutesUntil', () => {
  it('sotto l-ora, in minuti', () => {
    const now = new Date('2026-09-03T09:00:00Z').getTime();
    expect(formatMinutesUntil('2026-09-03T09:23:00Z', now)).toBe('Tra 23 minuti');
  });

  it('un solo minuto: singolare', () => {
    const now = new Date('2026-09-03T09:00:00Z').getTime();
    expect(formatMinutesUntil('2026-09-03T09:01:00Z', now)).toBe('Tra 1 minuto');
  });

  it('oltre l-ora, in ore e minuti', () => {
    const now = new Date('2026-09-03T09:00:00Z').getTime();
    expect(formatMinutesUntil('2026-09-03T10:30:00Z', now)).toBe('Tra 1h 30m');
  });

  it('gia iniziato o adesso: "Adesso", mai un countdown negativo', () => {
    const now = new Date('2026-09-03T09:00:00Z').getTime();
    expect(formatMinutesUntil('2026-09-03T08:55:00Z', now)).toBe('Adesso');
    expect(formatMinutesUntil('2026-09-03T09:00:00Z', now)).toBe('Adesso');
  });
});

describe('nowLineIndex', () => {
  const items = [
    item({ id: 'a', startTime: '2026-09-03T09:00:00Z' }),
    item({ id: 'b', startTime: '2026-09-03T11:00:00Z' }),
    item({ id: 'c', startTime: '2026-09-03T13:00:00Z' }),
  ];

  it('nel mezzo della giornata: prima del primo appuntamento futuro', () => {
    expect(nowLineIndex(items, new Date('2026-09-03T10:00:00Z').getTime())).toBe(1);
  });

  it('prima di tutti: in cima', () => {
    expect(nowLineIndex(items, new Date('2026-09-03T08:00:00Z').getTime())).toBe(0);
  });

  it('dopo tutti: in fondo', () => {
    expect(nowLineIndex(items, new Date('2026-09-03T14:00:00Z').getTime())).toBe(3);
  });

  it('nessun appuntamento: indice 0', () => {
    expect(nowLineIndex([], Date.now())).toBe(0);
  });
});
