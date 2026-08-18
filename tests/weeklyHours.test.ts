import {
  formatWeeklyHoursForPrompt,
  formValuesToWeeklyHours,
  getClosedWeekdays,
  getIsoWeekday,
  hasAnyDayWithMultipleWindows,
  isWithinAnyWindow,
  isWithinAnyWindowMillis,
  parseWeeklyHours,
  serializeWeeklyHours,
  weeklyHoursToFormValues,
  windowBoundsMillis,
  type WeeklyHours,
} from '@/lib/weeklyHours';

// Mar-Ven con pausa pranzo, Sab senza pausa, Lun+Dom chiusi: la
// configurazione reale che ha motivato questo modulo.
const REAL_WEEKLY_HOURS: WeeklyHours = {
  1: [],
  2: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '20:00' }],
  3: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '20:00' }],
  4: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '20:00' }],
  5: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '20:00' }],
  6: [{ start: '08:00', end: '13:30' }],
  7: [],
};

describe('parseWeeklyHours', () => {
  it('legge una riga valida da Supabase (chiavi stringa, fasce come tuple)', () => {
    const raw = {
      '1': [],
      '2': [['09:00', '13:00'], ['15:00', '20:00']],
      '3': [], '4': [], '5': [], '6': [['08:00', '13:30']], '7': [],
    };

    expect(parseWeeklyHours(raw)).toEqual({
      1: [], 2: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '20:00' }],
      3: [], 4: [], 5: [], 6: [{ start: '08:00', end: '13:30' }], 7: [],
    });
  });

  it('degrada a chiuso un giorno assente dalla riga, senza inventare un orario', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const raw = { '2': [['09:00', '13:00']] }; // giorni 1,3-7 assenti

    const result = parseWeeklyHours(raw);

    expect(result[1]).toEqual([]);
    expect(result[3]).toEqual([]);
    expect(result[2]).toEqual([{ start: '09:00', end: '13:00' }]);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('degrada a chiuso un giorno il cui valore non e un array, senza lanciare', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const raw = { '1': { closed: true } }; // formato vecchio/malformato ipotetico

    const result = parseWeeklyHours(raw);

    expect(result[1]).toEqual([]);
    warnSpy.mockRestore();
  });

  it('scarta una singola fascia malformata (orario non valido, o fine prima di inizio) senza scartare le altre', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const raw = { '2': [['09:00', '13:00'], ['20:00', '15:00'], ['9:00', '10:00']] };

    const result = parseWeeklyHours(raw);

    expect(result[2]).toEqual([{ start: '09:00', end: '13:00' }]);
    warnSpy.mockRestore();
  });

  it('raw non oggetto (null, stringa, undefined) produce una settimana tutta chiusa, senza lanciare', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(parseWeeklyHours(null)).toEqual({ 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] });
    expect(parseWeeklyHours(undefined)).toEqual({ 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] });

    warnSpy.mockRestore();
  });
});

describe('serializeWeeklyHours', () => {
  it('e l-inverso esatto di parseWeeklyHours per un input ben formato', () => {
    const serialized = serializeWeeklyHours(REAL_WEEKLY_HOURS);
    expect(parseWeeklyHours(serialized)).toEqual(REAL_WEEKLY_HOURS);
  });

  it('scrive tutte e 7 le chiavi anche se un giorno e chiuso ([])', () => {
    const serialized = serializeWeeklyHours(REAL_WEEKLY_HOURS);
    expect(Object.keys(serialized).sort()).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(serialized['1']).toEqual([]);
  });
});

describe('getIsoWeekday', () => {
  it('mappa correttamente lunedi..domenica su 1..7', () => {
    expect(getIsoWeekday('2026-08-17')).toBe(1); // lunedi
    expect(getIsoWeekday('2026-08-18')).toBe(2); // martedi
    expect(getIsoWeekday('2026-08-22')).toBe(6); // sabato
    expect(getIsoWeekday('2026-08-23')).toBe(7); // domenica
  });
});

describe('getClosedWeekdays', () => {
  it('restituisce solo i giorni con nessuna fascia', () => {
    expect(getClosedWeekdays(REAL_WEEKLY_HOURS)).toEqual([1, 7]);
  });

  it('restituisce un array vuoto se nessun giorno e chiuso', () => {
    const alwaysOpen: WeeklyHours = { ...REAL_WEEKLY_HOURS, 1: [{ start: '09:00', end: '12:00' }], 7: [{ start: '09:00', end: '12:00' }] };
    expect(getClosedWeekdays(alwaysOpen)).toEqual([]);
  });
});

describe('windowBoundsMillis / isWithinAnyWindowMillis / isWithinAnyWindow', () => {
  const dayKey = '2026-08-18'; // martedi, Mar-Ven nel fixture reale
  const windows = REAL_WEEKLY_HOURS[2];

  it('un intervallo dentro la prima fascia (mattina) e considerato valido', () => {
    const start = new Date(`${dayKey}T09:00:00+02:00`).toISOString();
    const end = new Date(`${dayKey}T09:30:00+02:00`).toISOString();
    expect(isWithinAnyWindow(start, end, dayKey, windows, 'Europe/Rome')).toBe(true);
  });

  it('un intervallo dentro il buco tra le due fasce (pausa) non e valido', () => {
    const start = new Date(`${dayKey}T13:30:00+02:00`).toISOString();
    const end = new Date(`${dayKey}T14:00:00+02:00`).toISOString();
    expect(isWithinAnyWindow(start, end, dayKey, windows, 'Europe/Rome')).toBe(false);
  });

  it('un intervallo che inizia dentro una fascia ma finisce fuori non e valido', () => {
    const start = new Date(`${dayKey}T12:45:00+02:00`).toISOString();
    const end = new Date(`${dayKey}T13:15:00+02:00`).toISOString();
    expect(isWithinAnyWindow(start, end, dayKey, windows, 'Europe/Rome')).toBe(false);
  });

  it('un giorno chiuso (nessuna fascia) non e mai valido, qualunque intervallo', () => {
    expect(isWithinAnyWindowMillis(0, 1, [])).toBe(false);
  });

  it('windowBoundsMillis produce intervalli in millisecondi coerenti con lo stesso fuso orario', () => {
    const bounds = windowBoundsMillis(dayKey, windows, 'Europe/Rome');
    expect(bounds).toHaveLength(2);
    expect(bounds[0].end).toBeLessThan(bounds[1].start); // pausa tra le due fasce
  });
});

describe('hasAnyDayWithMultipleWindows', () => {
  it('true se almeno un giorno ha una pausa (2+ fasce)', () => {
    expect(hasAnyDayWithMultipleWindows(REAL_WEEKLY_HOURS)).toBe(true);
  });

  it('false se nessun giorno ha piu di una fascia', () => {
    const noBreaks: WeeklyHours = { ...REAL_WEEKLY_HOURS, 2: [{ start: '09:00', end: '20:00' }], 3: [{ start: '09:00', end: '20:00' }], 4: [{ start: '09:00', end: '20:00' }], 5: [{ start: '09:00', end: '20:00' }] };
    expect(hasAnyDayWithMultipleWindows(noBreaks)).toBe(false);
  });
});

describe('formatWeeklyHoursForPrompt', () => {
  it('raggruppa i giorni consecutivi con lo stesso identico orario in una sola frase', () => {
    expect(formatWeeklyHoursForPrompt(REAL_WEEKLY_HOURS)).toBe(
      'Mar-Ven: 09:00-13:00 e 15:00-20:00; Sab: 08:00-13:30; chiuso lunedi e domenica'
    );
  });

  it('non raggruppa due giorni consecutivi con orari diversi', () => {
    const varied: WeeklyHours = {
      ...REAL_WEEKLY_HOURS,
      4: [{ start: '10:00', end: '18:00' }], // giovedi diverso da mar/mer/ven
    };
    const result = formatWeeklyHoursForPrompt(varied);
    expect(result).toContain('Mar-Mer: 09:00-13:00 e 15:00-20:00');
    expect(result).toContain('Gio: 10:00-18:00');
    expect(result).toContain('Ven: 09:00-13:00 e 15:00-20:00');
  });

  it('nessun giorno chiuso: omette del tutto la frase "chiuso ..."', () => {
    const alwaysOpen: WeeklyHours = {
      1: [{ start: '09:00', end: '18:00' }], 2: [{ start: '09:00', end: '18:00' }],
      3: [{ start: '09:00', end: '18:00' }], 4: [{ start: '09:00', end: '18:00' }],
      5: [{ start: '09:00', end: '18:00' }], 6: [{ start: '09:00', end: '18:00' }],
      7: [{ start: '09:00', end: '18:00' }],
    };
    expect(formatWeeklyHoursForPrompt(alwaysOpen)).toBe('Lun-Dom: 09:00-18:00');
  });

  it('tutti i giorni chiusi: nessuna eccezione, frase onesta invece di inventare un orario', () => {
    const allClosed: WeeklyHours = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
    expect(formatWeeklyHoursForPrompt(allClosed)).toBe('chiuso lunedi, martedi, mercoledi, giovedi, venerdi, sabato e domenica');
  });

  it('lunedi e domenica chiusi non vengono uniti in un intervallo (non sono consecutivi in un ordine lun-dom)', () => {
    const result = formatWeeklyHoursForPrompt(REAL_WEEKLY_HOURS);
    expect(result).toContain('chiuso lunedi e domenica');
  });
});

describe('weeklyHoursToFormValues / formValuesToWeeklyHours', () => {
  it('round-trip fedele per la configurazione reale (pausa + giorno singola fascia + giorni chiusi)', () => {
    const formValues = weeklyHoursToFormValues(REAL_WEEKLY_HOURS);
    expect(formValuesToWeeklyHours(formValues)).toEqual(REAL_WEEKLY_HOURS);
  });

  it('un giorno chiuso diventa closed:true con i campi orario vuoti', () => {
    const formValues = weeklyHoursToFormValues(REAL_WEEKLY_HOURS);
    expect(formValues[0]).toEqual({ closed: true, window1Start: '', window1End: '', window2Start: '', window2End: '' });
  });

  it('ignora il testo residuo negli orari se closed e true (un input disabilitato non si svuota da solo)', () => {
    const days = weeklyHoursToFormValues(REAL_WEEKLY_HOURS);
    days[0] = { closed: true, window1Start: '09:00', window1End: '18:00', window2Start: '', window2End: '' };

    const result = formValuesToWeeklyHours(days);

    expect(result[1]).toEqual([]);
  });

  it('una seconda fascia con entrambi i campi vuoti non produce una fascia fantasma', () => {
    const days = weeklyHoursToFormValues(REAL_WEEKLY_HOURS);
    days[5] = { closed: false, window1Start: '08:00', window1End: '13:30', window2Start: '', window2End: '' }; // sabato

    expect(formValuesToWeeklyHours(days)[6]).toEqual([{ start: '08:00', end: '13:30' }]);
  });
});
