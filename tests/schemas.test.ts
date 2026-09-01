import {
  assistantSettingsFormSchema,
  availabilityFormSchema,
  clientRegisterFormSchema,
  normalizePhone,
  phoneSchema,
  serviceFormSchema,
} from '@/lib/schemas';

describe('clientRegisterFormSchema', () => {
  it('accetta nome, numero, email e password validi, normalizzando numero ed email', () => {
    const result = clientRegisterFormSchema.safeParse({
      name: 'Simone Matera',
      phone: '366 4571614',
      email: 'Simone@Esempio.it',
      password: 'segreta123',
    });

    expect(result.success).toBe(true);
    expect(result.success && result.data.phone).toBe('393664571614');
    expect(result.success && result.data.email).toBe('simone@esempio.it');
  });

  it('rifiuta un-email non valida', () => {
    const result = clientRegisterFormSchema.safeParse({
      name: 'Simone Matera',
      phone: '3664571614',
      email: 'non-una-email',
      password: 'segreta123',
    });

    expect(result.success).toBe(false);
  });

  it('rifiuta un nome vuoto o solo spazi', () => {
    const result = clientRegisterFormSchema.safeParse({
      name: '   ',
      phone: '3664571614',
      password: 'segreta123',
    });

    expect(result.success).toBe(false);
  });

  it('rifiuta una password troppo corta', () => {
    const result = clientRegisterFormSchema.safeParse({
      name: 'Simone Matera',
      phone: '3664571614',
      password: 'corta',
    });

    expect(result.success).toBe(false);
  });

  it('bug reale riprodotto: rifiuta un numero italiano inventato (9 cifre invece di 10)', () => {
    const result = clientRegisterFormSchema.safeParse({
      name: 'Simone Matera',
      phone: '333123456',
      email: 'simone@esempio.it',
      password: 'segreta123',
    });

    expect(result.success).toBe(false);
  });
});

describe('phoneSchema', () => {
  it('rifiuta un numero italiano con meno di 10 cifre (caso reale: 333123456)', () => {
    expect(phoneSchema.safeParse('333123456').success).toBe(false);
  });

  it('accetta un cellulare italiano vero (10 cifre, inizia per 3)', () => {
    const result = phoneSchema.safeParse('3664571614');
    expect(result.success).toBe(true);
    expect(result.success && result.data).toBe('393664571614');
  });

  it('rifiuta un numero italiano che non inizia per 3 (un fisso, non un cellulare)', () => {
    expect(phoneSchema.safeParse('0212345678').success).toBe(false);
  });

  it('un numero di un altro paese resta soggetto solo al controllo di lunghezza', () => {
    expect(phoneSchema.safeParse('+44 7911 123456').success).toBe(true);
  });
});

describe('normalizePhone', () => {
  it('bug reale riprodotto: lo stesso numero scritto con o senza prefisso 39 normalizza alla stessa chiave', () => {
    // Duplicato reale trovato in produzione in clients: "393664571614" e
    // "3664571614" erano due righe diverse per la stessa persona.
    expect(normalizePhone('393664571614')).toBe(normalizePhone('3664571614'));
  });

  it('un numero italiano senza prefisso viene ricondotto al prefisso 39', () => {
    expect(normalizePhone('3664571614')).toBe('393664571614');
  });

  it('un numero gia con il prefisso 39 resta invariato', () => {
    expect(normalizePhone('393664571614')).toBe('393664571614');
  });

  it('il prefisso internazionale 00 viene tolto prima di valutare la lunghezza', () => {
    expect(normalizePhone('0039 366 4571614')).toBe('393664571614');
  });

  it('toglie spazi e il +, non solo le cifre gia consecutive', () => {
    expect(normalizePhone('+39 366 457 1614')).toBe('393664571614');
  });

  it('un numero di un altro paese (lunghezza fuori dal range 9-10) non viene toccato', () => {
    // +44 numero UK di esempio, 13 cifre dopo lo strip: fuori dal range
    // che identifica un mobile italiano "nudo", resta cosi' com'e'.
    expect(normalizePhone('+44 7911 123456')).toBe('447911123456');
  });
});

describe('availabilityFormSchema', () => {
  const openDay = { closed: false, window1Start: '09:00', window1End: '19:00', window2Start: '', window2End: '' };
  const closedDay = { closed: true, window1Start: '', window1End: '', window2Start: '', window2End: '' };
  // Lun chiuso, Mar-Sab aperti, Dom chiuso: 7 giorni esatti, come richiesto
  // dallo schema (un elemento per ogni giorno della settimana, Lun..Dom).
  const validInput = { days: [closedDay, openDay, openDay, openDay, openDay, openDay, closedDay] };

  it('accetta un input valido', () => {
    const result = availabilityFormSchema.safeParse(validInput);
    expect(result.success).toBe(true);
  });

  it('rifiuta se non ci sono esattamente 7 giorni', () => {
    const result = availabilityFormSchema.safeParse({ days: validInput.days.slice(0, 6) });
    expect(result.success).toBe(false);
  });

  it('rifiuta un formato orario non valido', () => {
    const result = availabilityFormSchema.safeParse({
      days: [{ ...openDay, window1Start: '9:00' }, ...validInput.days.slice(1)],
    });
    expect(result.success).toBe(false);
  });

  it('rifiuta un giorno aperto senza orario di apertura o chiusura', () => {
    const result = availabilityFormSchema.safeParse({
      days: [{ closed: false, window1Start: '', window1End: '', window2Start: '', window2End: '' }, ...validInput.days.slice(1)],
    });
    expect(result.success).toBe(false);
  });

  it('accetta un giorno chiuso senza bisogno di alcun orario', () => {
    const result = availabilityFormSchema.safeParse(validInput);
    expect(result.success).toBe(true);
  });

  it('rifiuta se la chiusura non e dopo l-apertura', () => {
    const result = availabilityFormSchema.safeParse({
      days: [{ ...openDay, window1Start: '19:00', window1End: '09:00' }, ...validInput.days.slice(1)],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['days', 0, 'window1End']);
    }
  });

  it('accetta una seconda fascia valida, interamente dopo la prima (pausa pranzo)', () => {
    const result = availabilityFormSchema.safeParse({
      days: [
        { closed: false, window1Start: '09:00', window1End: '13:00', window2Start: '15:00', window2End: '20:00' },
        ...validInput.days.slice(1),
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rifiuta la seconda fascia se solo uno tra inizio e fine e valorizzato', () => {
    const result = availabilityFormSchema.safeParse({
      days: [{ ...openDay, window2Start: '13:00', window2End: '' }, ...validInput.days.slice(1)],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['days', 0, 'window2End']);
    }
  });

  it('rifiuta la seconda fascia se la fine non e dopo l-inizio', () => {
    const result = availabilityFormSchema.safeParse({
      days: [
        { closed: false, window1Start: '09:00', window1End: '13:00', window2Start: '20:00', window2End: '15:00' },
        ...validInput.days.slice(1),
      ],
    });
    expect(result.success).toBe(false);
  });

  it('rifiuta la seconda fascia se inizia prima della fine della prima (si sovrappongono)', () => {
    const result = availabilityFormSchema.safeParse({
      days: [
        { closed: false, window1Start: '09:00', window1End: '15:00', window2Start: '13:00', window2End: '20:00' },
        ...validInput.days.slice(1),
      ],
    });
    expect(result.success).toBe(false);
  });

  it('rifiuta un formato orario non valido per la seconda fascia', () => {
    const result = availabilityFormSchema.safeParse({
      days: [
        { closed: false, window1Start: '09:00', window1End: '13:00', window2Start: '13', window2End: '15:00' },
        ...validInput.days.slice(1),
      ],
    });
    expect(result.success).toBe(false);
  });

  it('un giorno chiuso con testo residuo negli orari resta valido (il testo viene ignorato a valle, non qui)', () => {
    const result = availabilityFormSchema.safeParse({
      days: [
        { closed: true, window1Start: '09:00', window1End: '19:00', window2Start: '', window2End: '' },
        ...validInput.days.slice(1),
      ],
    });
    expect(result.success).toBe(true);
  });
});

describe('assistantSettingsFormSchema', () => {
  const validInput = {
    name: 'Barbiere di prova',
    slotGranularityMinutes: 30,
    minNoticeHours: 5,
    ownerPhoneNumber: '+390000000000',
    timezone: 'Europe/Rome',
  };

  it('accetta un input valido', () => {
    const result = assistantSettingsFormSchema.safeParse(validInput);
    expect(result.success).toBe(true);
  });

  it('rifiuta un nome vuoto', () => {
    const result = assistantSettingsFormSchema.safeParse({ ...validInput, name: '  ' });
    expect(result.success).toBe(false);
  });

  it('rifiuta un fuso orario non valido', () => {
    const result = assistantSettingsFormSchema.safeParse({ ...validInput, timezone: 'Non/Esiste' });
    expect(result.success).toBe(false);
  });

  it('rifiuta una granularita non positiva', () => {
    const result = assistantSettingsFormSchema.safeParse({ ...validInput, slotGranularityMinutes: 0 });
    expect(result.success).toBe(false);
  });

  it('rifiuta un preavviso negativo', () => {
    const result = assistantSettingsFormSchema.safeParse({ ...validInput, minNoticeHours: -1 });
    expect(result.success).toBe(false);
  });

  it('accetta un numero del professionista vuoto (nessun owner configurato)', () => {
    const result = assistantSettingsFormSchema.safeParse({ ...validInput, ownerPhoneNumber: '' });
    expect(result.success).toBe(true);
  });
});

describe('serviceFormSchema', () => {
  it('accetta un input valido, coercendo stringhe numeriche (form nativi)', () => {
    const result = serviceFormSchema.safeParse({ name: 'Taglio', durationMinutes: '30', priceEuros: '13' });
    expect(result).toEqual({
      success: true,
      data: { name: 'Taglio', durationMinutes: 30, priceEuros: 13 },
    });
  });

  it('rifiuta un nome vuoto', () => {
    const result = serviceFormSchema.safeParse({ name: '  ', durationMinutes: 30, priceEuros: 13 });
    expect(result.success).toBe(false);
  });

  it('rifiuta una durata non positiva', () => {
    const result = serviceFormSchema.safeParse({ name: 'Taglio', durationMinutes: 0, priceEuros: 13 });
    expect(result.success).toBe(false);
  });

  it('rifiuta una durata non intera', () => {
    const result = serviceFormSchema.safeParse({ name: 'Taglio', durationMinutes: 30.5, priceEuros: 13 });
    expect(result.success).toBe(false);
  });

  it('accetta un prezzo pari a zero', () => {
    const result = serviceFormSchema.safeParse({ name: 'Taglio', durationMinutes: 30, priceEuros: 0 });
    expect(result.success).toBe(true);
  });

  it('rifiuta un prezzo negativo', () => {
    const result = serviceFormSchema.safeParse({ name: 'Taglio', durationMinutes: 30, priceEuros: -5 });
    expect(result.success).toBe(false);
  });

  it('rifiuta un prezzo non intero', () => {
    const result = serviceFormSchema.safeParse({ name: 'Taglio', durationMinutes: 30, priceEuros: 13.5 });
    expect(result.success).toBe(false);
  });
});
