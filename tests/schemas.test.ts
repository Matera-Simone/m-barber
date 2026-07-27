import { assistantSettingsFormSchema, availabilityFormSchema, serviceFormSchema } from '@/lib/schemas';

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
    const result = serviceFormSchema.safeParse({ name: 'Taglio', durationMinutes: '30' });
    expect(result).toEqual({
      success: true,
      data: { name: 'Taglio', durationMinutes: 30 },
    });
  });

  it('rifiuta un nome vuoto', () => {
    const result = serviceFormSchema.safeParse({ name: '  ', durationMinutes: 30 });
    expect(result.success).toBe(false);
  });

  it('rifiuta una durata non positiva', () => {
    const result = serviceFormSchema.safeParse({ name: 'Taglio', durationMinutes: 0 });
    expect(result.success).toBe(false);
  });

  it('rifiuta una durata non intera', () => {
    const result = serviceFormSchema.safeParse({ name: 'Taglio', durationMinutes: 30.5 });
    expect(result.success).toBe(false);
  });
});
