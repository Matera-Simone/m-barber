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

// "Quando sono disponibile": un orario per giorno della settimana (7
// elementi in ordine Lun..Dom, vedi ALL_WEEKDAYS in lib/weeklyHours.ts),
// ciascuno chiuso oppure con una o due fasce orarie — separato da
// assistantSettingsFormSchema, cosi' i due blocchi della dashboard hanno
// un salvataggio isolato l'uno dall'altro.
// window1Start/window1End obbligatori solo se il giorno non e' chiuso;
// window2Start/window2End (la pausa pranzo, es. Mar-Ven) sono opzionali
// con la stessa convenzione di breakStart/breakEnd di prima: stringa
// vuota, non .optional(), perche' un <input type="time"> nativo manda
// sempre una stringa.
const dayFormSchema = z
  .object({
    closed: z.boolean(),
    window1Start: optionalTimeField,
    window1End: optionalTimeField,
    window2Start: optionalTimeField,
    window2End: optionalTimeField,
  })
  .refine((day) => day.closed || (day.window1Start !== '' && day.window1End !== ''), {
    message: 'Indica apertura e chiusura, oppure segna il giorno come chiuso',
    path: ['window1End'],
  })
  .refine((day) => day.closed || day.window1Start === '' || day.window1Start < day.window1End, {
    message: "L'orario di apertura deve precedere quello di chiusura",
    path: ['window1End'],
  })
  .refine((day) => (day.window2Start === '') === (day.window2End === ''), {
    message: 'Indica sia inizio che fine della seconda fascia, oppure lasciali entrambi vuoti',
    path: ['window2End'],
  })
  .refine(
    (day) =>
      day.closed ||
      day.window2Start === '' ||
      (day.window1End < day.window2Start && day.window2Start < day.window2End),
    {
      message: 'La seconda fascia deve iniziare dopo la fine della prima ed essere in ordine cronologico',
      path: ['window2Start'],
    }
  );

export const availabilityFormSchema = z.object({
  days: z.array(dayFormSchema).length(7, 'Servono esattamente 7 giorni'),
});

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
  priceEuros: z.coerce
    .number()
    .int('Deve essere un numero intero')
    .nonnegative('Il prezzo non può essere negativo'),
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

// Un cellulare italiano vero ha sempre 10 cifre e inizia per 3 (mai un
// fisso, mai un numero piu' corto): applicato solo quando normalizePhone
// ha gia' riconosciuto il numero come italiano (prefisso 39), per non
// stringere la validazione, piu' permissiva, degli altri paesi sotto.
// Trovato un caso reale in produzione: un cliente si era registrato con
// "333123456" (9 cifre, non 10) — un numero inventato che il solo
// controllo di lunghezza (8-15 cifre) lasciava passare. Non e' una vera
// verifica di raggiungibilita' (richiederebbe un SMS/OTP, servizio a
// pagamento, scartato per restare gratuiti) ma alza l'asticella per un
// numero palesemente non valido.
const ITALIAN_MOBILE_REGEX = /^3\d{9}$/;

// Validazione minima indispensabile (non un parsing E.164 completo):
// solo un controllo di lunghezza sulle cifre, condiviso da login e
// registrazione cliente (/account).
export const phoneSchema = z
  .string()
  .transform(normalizePhone)
  .refine(
    (digits) => {
      if (digits.startsWith('39')) {
        return ITALIAN_MOBILE_REGEX.test(digits.slice(2));
      }
      return digits.length >= PHONE_MIN_DIGITS && digits.length <= PHONE_MAX_DIGITS;
    },
    { message: 'Numero di telefono non valido' }
  );

// Login: numero + password. Il vincolo di lunghezza minima sulla password
// non serve qui (arriva sempre gia' rispettato dalla registrazione), ma
// non costa nulla in piu' da rifiutare — non e' quello a distinguere
// questo schema da clientRegisterFormSchema sotto, e' l'assenza del nome.
export const clientAuthFormSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(8, 'La password deve avere almeno 8 caratteri'),
});

export type ClientAuthFormValues = z.infer<typeof clientAuthFormSchema>;

// .toLowerCase() dopo .trim(): l'email e' usata come chiave di ricerca
// (generatePasswordResetCode/completePasswordReset), deve confrontarsi
// sempre nella stessa forma indipendentemente da come e' stata digitata.
const emailSchema = z.string().trim().toLowerCase().email('Email non valida');

// Registrazione: il nome e' un dato dell'account (chi sei), non della
// singola prenotazione — va raccolto qui, in un unico form con numero e
// password, non in un passo successivo del flusso di prenotazione. L'email
// e' obbligatoria da qui in avanti: e' l'unico canale con cui il recupero
// password funziona davvero (vedi il commento su generatePasswordResetCode
// in lib/clients.ts sul perche' WhatsApp e' stato scartato).
export const clientRegisterFormSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(8, 'La password deve avere almeno 8 caratteri'),
  name: z.string().trim().min(1, 'Il nome è obbligatorio'),
  email: emailSchema,
});

export type ClientRegisterFormValues = z.infer<typeof clientRegisterFormSchema>;

// Per i clienti gia' registrati prima che l'email diventasse obbligatoria:
// aggiunta/aggiornata dal profilo, non solo in registrazione.
export const clientEmailUpdateFormSchema = z.object({
  email: emailSchema,
});

export type ClientEmailUpdateFormValues = z.infer<typeof clientEmailUpdateFormSchema>;

// Recupero password, passo 1: solo l'email — il codice viene mandato lì
// (lib/email.ts, account Gmail dedicato via SMTP).
export const clientPasswordResetRequestSchema = z.object({
  email: emailSchema,
});

export type ClientPasswordResetRequestValues = z.infer<typeof clientPasswordResetRequestSchema>;

// Recupero password, passo 2: email (per ritrovare la riga) + codice
// ricevuto via email + nuova password.
export const clientPasswordResetFormSchema = z.object({
  email: emailSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Il codice deve avere 6 cifre'),
  password: z.string().min(8, 'La password deve avere almeno 8 caratteri'),
});

export type ClientPasswordResetFormValues = z.infer<typeof clientPasswordResetFormSchema>;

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
