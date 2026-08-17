import {
  assistantSettingsFormSchema,
  availabilityFormSchema,
  clientRegisterFormSchema,
  normalizePhone,
  serviceFormSchema,
} from '@/lib/schemas';

describe('clientRegisterFormSchema', () => {
  it('accetta nome, numero e password validi, normalizzando il numero', () => {
    const result = clientRegisterFormSchema.safeParse({
      name: 'Simone Matera',
      phone: '366 4571614',
      password: 'segreta123',
    });

    expect(result.success).toBe(true);
    expect(result.success && result.data.phone).toBe('393664571614');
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
  const validInput = {
    opensAt: '09:00',
    closesAt: '19:00',
    breakStart: '',
    breakEnd: '',
    closedWeekdays: [1, 7],
  };

  it('accetta un input valido', () => {
    const result = availabilityFormSchema.safeParse(validInput);
    expect(result.success).toBe(true);
  });

  it('rifiuta un formato orario non valido', () => {
    const result = availabilityFormSchema.safeParse({ ...validInput, opensAt: '9:00' });
    expect(result.success).toBe(false);
  });

  it('rifiuta se la chiusura non e dopo l-apertura', () => {
    const result = availabilityFormSchema.safeParse({
      ...validInput,
      opensAt: '19:00',
      closesAt: '09:00',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['closesAt']);
    }
  });

  it('accetta giorni di chiusura vuoti (aperto tutti i giorni)', () => {
    const result = availabilityFormSchema.safeParse({ ...validInput, closedWeekdays: [] });
    expect(result.success).toBe(true);
  });

  it('rifiuta un giorno di chiusura fuori range', () => {
    const result = availabilityFormSchema.safeParse({ ...validInput, closedWeekdays: [8] });
    expect(result.success).toBe(false);
  });

  it('accetta una pausa pranzo valida, interamente dentro apertura/chiusura', () => {
    const result = availabilityFormSchema.safeParse({
      ...validInput,
      breakStart: '13:00',
      breakEnd: '15:00',
    });
    expect(result.success).toBe(true);
  });

  it('rifiuta la pausa se solo uno tra inizio e fine e valorizzato', () => {
    const result = availabilityFormSchema.safeParse({
      ...validInput,
      breakStart: '13:00',
      breakEnd: '',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['breakEnd']);
    }
  });

  it('rifiuta la pausa se la fine non e dopo l-inizio', () => {
    const result = availabilityFormSchema.safeParse({
      ...validInput,
      breakStart: '15:00',
      breakEnd: '13:00',
    });
    expect(result.success).toBe(false);
  });

  it('rifiuta la pausa se non cade interamente tra apertura e chiusura', () => {
    const result = availabilityFormSchema.safeParse({
      ...validInput,
      opensAt: '09:00',
      closesAt: '19:00',
      breakStart: '08:00',
      breakEnd: '15:00',
    });
    expect(result.success).toBe(false);
  });

  it('rifiuta un formato orario non valido per la pausa', () => {
    const result = availabilityFormSchema.safeParse({
      ...validInput,
      breakStart: '13',
      breakEnd: '15:00',
    });
    expect(result.success).toBe(false);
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
