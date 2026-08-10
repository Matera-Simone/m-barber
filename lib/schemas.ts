import { z } from 'zod';

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function isValidTimezone(timezone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

// Condiviso tra il form client (React Hook Form) e la Server Action: la
// stessa validazione vale sui due lati, cosi' un cambiamento in un punto
// non puo' disallinearsi dall'altro.
// breakStart/breakEnd sono opzionali: stringa vuota significa "nessuna
// pausa" (orario continuo, il caso di oggi), non un orario non ancora
// compilato. Il form nativo manda comunque una stringa (mai undefined),
// quindi il vuoto e' rappresentato da '' e non da .optional().
const optionalTimeField = z
  .string()
  .regex(TIME_REGEX, 'Formato orario non valido (HH:MM)')
  .or(z.literal(''));

// "Quando sono disponibile": orari di apertura/chiusura, pausa pranzo e
// giorni di chiusura rispondono alla stessa domanda, quindi si salvano
// insieme — ma separatamente da assistantSettingsFormSchema, cosi' i due
// blocchi della dashboard hanno un salvataggio isolato l'uno dall'altro.
export const availabilityFormSchema = z
  .object({
    opensAt: z.string().regex(TIME_REGEX, 'Formato orario non valido (HH:MM)'),
    closesAt: z.string().regex(TIME_REGEX, 'Formato orario non valido (HH:MM)'),
    breakStart: optionalTimeField,
    breakEnd: optionalTimeField,
    closedWeekdays: z.array(z.number().int().min(1).max(7)),
  })
  .refine((data) => data.opensAt < data.closesAt, {
    message: "L'orario di apertura deve precedere quello di chiusura",
    path: ['closesAt'],
  })
  .refine((data) => (data.breakStart === '') === (data.breakEnd === ''), {
    message: 'Indica sia inizio che fine della pausa, oppure lasciali entrambi vuoti',
    path: ['breakEnd'],
  })
  .refine(
    (data) =>
      data.breakStart === '' ||
      (data.opensAt < data.breakStart &&
        data.breakStart < data.breakEnd &&
        data.breakEnd < data.closesAt),
    {
      message: 'La pausa deve cadere interamente tra apertura e chiusura',
      path: ['breakEnd'],
    }
  );

export type AvailabilityFormValues = z.infer<typeof availabilityFormSchema>;

// "Come si comporta il mio assistente": preavviso minimo e numero del
// professionista restano in vista; nome, durata slot e fuso orario vivono
// nelle impostazioni avanzate dello stesso form (stesso salvataggio,
// diverso solo a schermo — non hanno una domanda propria tra le cinque).
export const assistantSettingsFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Il nome è obbligatorio'),
    slotGranularityMinutes: z.coerce
      .number()
      .int('Deve essere un numero intero')
      .positive('Deve essere maggiore di zero'),
    minNoticeHours: z.coerce.number().int('Deve essere un numero intero').min(0, 'Non può essere negativo'),
    ownerPhoneNumber: z.string().trim(),
    timezone: z.string().trim().min(1, 'Il fuso orario è obbligatorio'),
  })
  .refine((data) => isValidTimezone(data.timezone), {
    message: 'Fuso orario non riconosciuto (es. Europe/Rome)',
    path: ['timezone'],
  });

export type AssistantSettingsFormValues = z.infer<typeof assistantSettingsFormSchema>;

export const serviceFormSchema = z.object({
  name: z.string().trim().min(1, 'Il nome del servizio è obbligatorio'),
  durationMinutes: z.coerce
    .number()
    .int('Deve essere un numero intero')
    .positive('La durata deve essere maggiore di zero'),
});

export type ServiceFormValues = z.infer<typeof serviceFormSchema>;

export const loginFormSchema = z.object({
  email: z.string().trim().email('Email non valida'),
  password: z.string().min(1, 'La password è obbligatoria'),
});

export type LoginFormValues = z.infer<typeof loginFormSchema>;

const PHONE_MIN_DIGITS = 8;
const PHONE_MAX_DIGITS = 15;

// Il numero e' la chiave di conversation_sessions/appointments/clients,
// nello stesso formato (solo cifre) in cui arriva gia' da WhatsApp
// (message.from, senza '+' ne' spazi): un cliente che scrive "+39 366
// 456 7890" in chat web deve finire con la stessa chiave di chi scrive
// da WhatsApp con lo stesso numero, altrimenti storico e prenotazioni
// non si allineerebbero tra i due canali.
//
// Bug reale confermato in produzione (non solo teorico): lo stesso numero
// di telefono esisteva come due righe diverse in clients, una con
// prefisso 39 (arrivata da WhatsApp) e una senza (scritta a mano su un
// altro canale senza il prefisso) — il solo strip delle cifre non bastava
// a farle coincidere. '00' iniziale (prefisso internazionale alternativo
// a '+') viene tolto; un numero italiano "nudo" (9-10 cifre, senza
// prefisso paese) viene ricondotto al prefisso 39 — la stessa identica
// lunghezza di un numero mobile italiano gia' con prefisso sarebbe 12
// cifre, quindi non c'e' ambiguita' tra "gia' con prefisso" e "da
// prefissare".
export function normalizePhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length >= 9 && digits.length <= 10) {
    digits = `39${digits}`;
  }
  return digits;
}

// Validazione minima indispensabile (non un parsing E.164 completo):
// solo un controllo di lunghezza sulle cifre, condiviso tra la pagina
// chat client e la route API che la riceve.
export const webchatPhoneSchema = z
  .string()
  .transform(normalizePhone)
  .refine((digits) => digits.length >= PHONE_MIN_DIGITS && digits.length <= PHONE_MAX_DIGITS, {
    message: 'Numero di telefono non valido',
  });

// Login: numero + password. Il vincolo di lunghezza minima sulla password
// non serve qui (arriva sempre gia' rispettato dalla registrazione), ma
// non costa nulla in piu' da rifiutare — non e' quello a distinguere
// questo schema da clientRegisterFormSchema sotto, e' l'assenza del nome.
export const clientAuthFormSchema = z.object({
  phone: webchatPhoneSchema,
  password: z.string().min(8, 'La password deve avere almeno 8 caratteri'),
});

export type ClientAuthFormValues = z.infer<typeof clientAuthFormSchema>;

// Registrazione: il nome e' un dato dell'account (chi sei), non della
// singola prenotazione — va raccolto qui, in un unico form con numero e
// password, non in un passo successivo del flusso di prenotazione.
export const clientRegisterFormSchema = z.object({
  phone: webchatPhoneSchema,
  password: z.string().min(8, 'La password deve avere almeno 8 caratteri'),
  name: z.string().trim().min(1, 'Il nome è obbligatorio'),
});

export type ClientRegisterFormValues = z.infer<typeof clientRegisterFormSchema>;

export const webchatMessageSchema = z.object({
  phone: webchatPhoneSchema,
  message: z.string().trim().min(1, 'Il messaggio non può essere vuoto'),
});

export type WebchatMessageInput = z.infer<typeof webchatMessageSchema>;

// Il resoconto admin non ha una sessione persistita lato server (nessun
// numero di telefono a fare da chiave, e' un solo professionista): il
// client rimanda la cronologia intera ad ogni turno, qui solo validata
// nella forma minima che askAdminReport si aspetta.
export const adminReportRequestSchema = z.object({
  message: z.string().trim().min(1, 'Il messaggio non può essere vuoto'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string(),
      })
    )
    .default([]),
});

export type AdminReportRequestInput = z.infer<typeof adminReportRequestSchema>;
