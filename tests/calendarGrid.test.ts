import { addMonths, buildMonthGrid, isoWeekdayOf, monthKeyOf } from '@/lib/calendarGrid';

describe('isoWeekdayOf', () => {
  it('restituisce 1 per lunedi e 7 per domenica (non 0)', () => {
    expect(isoWeekdayOf('2026-08-24')).toBe(1); // lunedi
    expect(isoWeekdayOf('2026-08-30')).toBe(7); // domenica
  });
});

describe('monthKeyOf', () => {
  it('estrae "YYYY-MM" da una chiave giorno', () => {
    expect(monthKeyOf('2026-09-20')).toBe('2026-09');
  });
});

describe('addMonths', () => {
  it('avanza di un mese restando nello stesso anno', () => {
    expect(addMonths('2026-08', 1)).toBe('2026-09');
  });

  it('torna indietro di un mese restando nello stesso anno', () => {
    expect(addMonths('2026-09', -1)).toBe('2026-08');
  });

  it('gestisce il cambio anno in avanti (dicembre -> gennaio)', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
  });

  it('gestisce il cambio anno all-indietro (gennaio -> dicembre)', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });

  it('gestisce spostamenti di piu mesi in una volta', () => {
    expect(addMonths('2026-08', 4)).toBe('2026-12');
  });
});

describe('buildMonthGrid', () => {
  it('allinea il primo giorno alla colonna giusta (agosto 2026 inizia di sabato)', () => {
    // 2026-08-01 e' un sabato (isoWeekdayOf = 6): 5 celle vuote prima.
    const grid = buildMonthGrid('2026-08');

    expect(grid[0]).toEqual([null, null, null, null, null, '2026-08-01', '2026-08-02']);
  });

  it('mese da 31 giorni: tutti i giorni presenti, nessuno perso', () => {
    const grid = buildMonthGrid('2026-08');
    const days = grid.flat().filter((d): d is string => d !== null);

    expect(days).toHaveLength(31);
    expect(days[0]).toBe('2026-08-01');
    expect(days[days.length - 1]).toBe('2026-08-31');
  });

  it('mese da 30 giorni (settembre)', () => {
    const grid = buildMonthGrid('2026-09');
    const days = grid.flat().filter((d): d is string => d !== null);

    expect(days).toHaveLength(30);
    expect(days[days.length - 1]).toBe('2026-09-30');
  });

  it('mese da 28 giorni (febbraio, anno non bisestile)', () => {
    const grid = buildMonthGrid('2026-02');
    const days = grid.flat().filter((d): d is string => d !== null);

    expect(days).toHaveLength(28);
    expect(days[days.length - 1]).toBe('2026-02-28');
  });

  it('mese da 29 giorni (febbraio, anno bisestile)', () => {
    const grid = buildMonthGrid('2028-02');
    const days = grid.flat().filter((d): d is string => d !== null);

    expect(days).toHaveLength(29);
    expect(days[days.length - 1]).toBe('2028-02-29');
  });

  it('ogni riga ha esattamente 7 celle', () => {
    const grid = buildMonthGrid('2026-09');

    grid.forEach((row) => expect(row).toHaveLength(7));
  });

  it('non genera mai una riga finale completamente vuota', () => {
    const grid = buildMonthGrid('2026-08');
    const lastRow = grid[grid.length - 1];

    expect(lastRow.some((cell) => cell !== null)).toBe(true);
  });

  it('un mese che inizia di lunedi non ha celle vuote iniziali', () => {
    // 2026-06-01 e' un lunedi.
    const grid = buildMonthGrid('2026-06');

    expect(grid[0][0]).toBe('2026-06-01');
  });
});
