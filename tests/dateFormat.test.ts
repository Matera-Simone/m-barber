import {
  addDaysToDayKey,
  formatDateList,
  formatDayHeader,
  formatLocalDateTime,
  formatOwnerDateTime,
  formatMonthYearLabel,
  formatRelativeDayLabel,
  formatRelativeTime,
  isMorningSlot,
  toDayKey,
  zonedTimeToUtcMillis,
} from '@/lib/dateFormat';

const TIMEZONE = 'Europe/Rome';

describe('toDayKey', () => {
  it('restituisce la data in formato YYYY-MM-DD nel fuso indicato', () => {
    // 23:30 locale (CET, UTC+1) del 2026-01-14 e' ancora il 14 gennaio in
    // Europe/Rome, pur essendo gia' il 15 in UTC: verifica che il confronto
    // avvenga nel fuso del salone, non in UTC.
    const date = new Date('2026-01-14T22:30:00Z');

    expect(toDayKey(date, TIMEZONE)).toBe('2026-01-14');
  });

  it('due istanti nello stesso giorno locale producono la stessa chiave', () => {
    const morning = new Date('2026-06-01T06:00:00Z');
    const evening = new Date('2026-06-01T20:00:00Z');

    expect(toDayKey(morning, TIMEZONE)).toBe(toDayKey(evening, TIMEZONE));
  });
});

describe('addDaysToDayKey', () => {
  it('avanza di N giorni restando nello stesso mese', () => {
    expect(addDaysToDayKey('2026-08-13', 1)).toBe('2026-08-14');
  });

  it('torna indietro di N giorni con un delta negativo', () => {
    expect(addDaysToDayKey('2026-08-13', -1)).toBe('2026-08-12');
  });

  it('gestisce il cambio mese in avanti', () => {
    expect(addDaysToDayKey('2026-08-31', 1)).toBe('2026-09-01');
  });

  it('gestisce il cambio anno', () => {
    expect(addDaysToDayKey('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('formatDayHeader', () => {
  it('antepone "Oggi," quando la chiave corrisponde al giorno corrente', () => {
    const todayKey = toDayKey(new Date(), TIMEZONE);

    expect(formatDayHeader(todayKey, TIMEZONE)).toMatch(/^Oggi, /);
  });

  it('per un giorno diverso da oggi non antepone "Oggi," e capitalizza il giorno della settimana', () => {
    // Fissa: 2026-07-25 e' un sabato. Non deve mai coincidere con "oggi" nei
    // test (a differenza di una data relativa a Date.now()).
    const header = formatDayHeader('2026-07-25', TIMEZONE);

    expect(header).not.toMatch(/^Oggi, /);
    expect(header).toBe('Sabato 25 luglio');
  });
});

describe('formatLocalDateTime', () => {
  it('formatta data e ora nel fuso indicato', () => {
    expect(formatLocalDateTime('2026-08-01T08:00:00Z', TIMEZONE)).toBe('01/08/2026, 10:00');
  });
});

describe('zonedTimeToUtcMillis', () => {
  it('converte un orario locale in UTC usando l-offset estivo (CEST, +2)', () => {
    const millis = zonedTimeToUtcMillis('2026-07-25', '13:00:00', TIMEZONE);

    expect(new Date(millis).toISOString()).toBe('2026-07-25T11:00:00.000Z');
  });

  it('converte un orario locale in UTC usando l-offset invernale (CET, +1)', () => {
    const millis = zonedTimeToUtcMillis('2026-01-14', '13:00:00', TIMEZONE);

    expect(new Date(millis).toISOString()).toBe('2026-01-14T12:00:00.000Z');
  });
});

describe('formatRelativeTime', () => {
  it('restituisce "mai" se non e mai arrivato nulla (null)', () => {
    expect(formatRelativeTime(null, TIMEZONE)).toBe('mai');
  });

  it('restituisce "adesso" per un istante di meno di un minuto fa', () => {
    const iso = new Date(Date.now() - 30_000).toISOString();

    expect(formatRelativeTime(iso, TIMEZONE)).toBe('adesso');
  });

  it('restituisce i minuti al singolare', () => {
    const iso = new Date(Date.now() - 1 * 60_000).toISOString();

    expect(formatRelativeTime(iso, TIMEZONE)).toBe('1 minuto fa');
  });

  it('restituisce i minuti al plurale', () => {
    const iso = new Date(Date.now() - 5 * 60_000).toISOString();

    expect(formatRelativeTime(iso, TIMEZONE)).toBe('5 minuti fa');
  });

  it('restituisce le ore al singolare', () => {
    const iso = new Date(Date.now() - 1 * 3_600_000).toISOString();

    expect(formatRelativeTime(iso, TIMEZONE)).toBe('1 ora fa');
  });

  it('restituisce le ore al plurale', () => {
    const iso = new Date(Date.now() - 2 * 3_600_000).toISOString();

    expect(formatRelativeTime(iso, TIMEZONE)).toBe('2 ore fa');
  });

  it('restituisce i giorni al plurale', () => {
    const iso = new Date(Date.now() - 3 * 86_400_000).toISOString();

    expect(formatRelativeTime(iso, TIMEZONE)).toBe('3 giorni fa');
  });

  it('oltre la settimana torna alla data assoluta', () => {
    const iso = new Date(Date.now() - 10 * 86_400_000).toISOString();

    expect(formatRelativeTime(iso, TIMEZONE)).toBe(formatLocalDateTime(iso, TIMEZONE));
  });
});

describe('formatDateList', () => {
  it('formatta una singola data in minuscolo, senza "Oggi," ne maiuscola', () => {
    // Fissa: 2026-07-25 e' un sabato, mai "oggi" nei test.
    expect(formatDateList(['2026-07-25'], TIMEZONE)).toBe('sabato 25 luglio');
  });

  it('unisce piu date con una virgola, in ordine crescente', () => {
    expect(formatDateList(['2026-07-26', '2026-07-25'], TIMEZONE)).toBe(
      'sabato 25 luglio, domenica 26 luglio'
    );
  });

  it('deduplica le date ripetute', () => {
    expect(formatDateList(['2026-07-25', '2026-07-25'], TIMEZONE)).toBe('sabato 25 luglio');
  });
});

describe('formatRelativeDayLabel', () => {
  it('restituisce "Oggi" per la chiave del giorno corrente', () => {
    const todayKey = toDayKey(new Date(), TIMEZONE);

    expect(formatRelativeDayLabel(todayKey, TIMEZONE)).toBe('Oggi');
  });

  it('restituisce "Domani" per la chiave del giorno successivo', () => {
    const todayKey = toDayKey(new Date(), TIMEZONE);
    const tomorrow = new Date(`${todayKey}T12:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const tomorrowKey = tomorrow.toISOString().slice(0, 10);

    expect(formatRelativeDayLabel(tomorrowKey, TIMEZONE)).toBe('Domani');
  });

  it('restituisce "Tra N giorni" per date piu lontane nel futuro', () => {
    const todayKey = toDayKey(new Date(), TIMEZONE);
    const future = new Date(`${todayKey}T12:00:00Z`);
    future.setUTCDate(future.getUTCDate() + 5);
    const futureKey = future.toISOString().slice(0, 10);

    expect(formatRelativeDayLabel(futureKey, TIMEZONE)).toBe('Tra 5 giorni');
  });

  it('restituisce null per una chiave nel passato', () => {
    const todayKey = toDayKey(new Date(), TIMEZONE);
    const past = new Date(`${todayKey}T12:00:00Z`);
    past.setUTCDate(past.getUTCDate() - 1);
    const pastKey = past.toISOString().slice(0, 10);

    expect(formatRelativeDayLabel(pastKey, TIMEZONE)).toBeNull();
  });
});

describe('isMorningSlot', () => {
  it('e vero per un orario prima delle 14:00', () => {
    expect(isMorningSlot('2026-08-13T07:00:00.000Z', TIMEZONE)).toBe(true); // 09:00 CEST
  });

  it('e vero per l-ultimo slot di mattina (13:30)', () => {
    expect(isMorningSlot('2026-08-13T11:30:00.000Z', TIMEZONE)).toBe(true); // 13:30 CEST
  });

  it('e falso esattamente alle 14:00 (rientra nel pomeriggio)', () => {
    expect(isMorningSlot('2026-08-13T12:00:00.000Z', TIMEZONE)).toBe(false); // 14:00 CEST
  });

  it('e falso per un orario di sera', () => {
    expect(isMorningSlot('2026-08-13T17:30:00.000Z', TIMEZONE)).toBe(false); // 19:30 CEST
  });

  it('applica il fuso indicato, non quello del server', () => {
    // 2026-08-13T12:00:00Z e' le 14:00 a Roma (CEST) ma le 05:00 a Los
    // Angeles (PDT): stesso istante, gruppo diverso secondo il fuso.
    expect(isMorningSlot('2026-08-13T12:00:00.000Z', 'America/Los_Angeles')).toBe(true);
  });
});

describe('formatMonthYearLabel', () => {
  it('formatta mese e anno, con la maiuscola iniziale', () => {
    expect(formatMonthYearLabel('2026-09')).toBe('Settembre 2026');
  });

  it('genera dinamicamente mese e anno da qualunque chiave, mai fisso', () => {
    expect(formatMonthYearLabel('2026-12')).toBe('Dicembre 2026');
    expect(formatMonthYearLabel('2027-01')).toBe('Gennaio 2027');
  });
});

describe('formatOwnerDateTime', () => {
  it('bug corretto: produce "HH:mm del DD-MM-YYYY", non l-ISO grezzo che finiva nei messaggi al professionista', () => {
    expect(formatOwnerDateTime('2026-07-29T12:00:00+02:00', TIMEZONE)).toBe('12:00 del 29-07-2026');
  });

  it('usa due cifre per ora e minuti anche quando sarebbero singole', () => {
    expect(formatOwnerDateTime('2026-07-05T09:05:00+02:00', TIMEZONE)).toBe('09:05 del 05-07-2026');
  });

  it('mezzanotte resta "00:00", non "24:00" (nota stranezza di Intl in alcuni motori)', () => {
    expect(formatOwnerDateTime('2026-07-29T00:00:00+02:00', TIMEZONE)).toBe('00:00 del 29-07-2026');
  });

  it('applica il fuso indicato, non quello del server: stesso istante, fusi diversi, cifre diverse', () => {
    // 2026-07-29T12:00:00+02:00 (Roma) e' 2026-07-29T03:00:00 a Los Angeles
    // (PDT, UTC-7) nello stesso istante assoluto.
    expect(formatOwnerDateTime('2026-07-29T12:00:00+02:00', 'America/Los_Angeles')).toBe(
      '03:00 del 29-07-2026'
    );
  });
});
