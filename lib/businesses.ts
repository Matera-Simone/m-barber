import { supabase } from './supabase';

const BUSINESSES_TABLE = 'businesses';

export interface BusinessRecord {
  id: string;
  name: string;
  opensAt: string;
  closesAt: string;
  // null = orario continuo (nessuna pausa), il caso di oggi. Se valorizzati,
  // entrambi cadono tra opensAt e closesAt (vincolo imposto da
  // businessFormSchema, non ricontrollato qui).
  breakStart: string | null;
  breakEnd: string | null;
  closedWeekdays: number[];
  timezone: string;
  slotGranularityMinutes: number;
  ownerPhoneNumber: string | null;
  minNoticeHours: number;
  // Stessa cache del token OAuth usata da askReceptionist (lib/ai.ts,
  // lib/googleAuth.ts): letta qui per lo stesso motivo — il controllo
  // "Google Calendar collegato" della dashboard (lib/systemStatus.ts)
  // altrimenti rifarebbe per intero lo scambio OAuth ad ogni caricamento
  // di Home, causa concreta di qualche secondo di ritardo verificata
  // navigando avanti e indietro tra le due pagine della dashboard.
  googleAccessToken: string | null;
  googleAccessTokenExpiresAt: string | null;
}

// Ancora single-tenant (vedi lib/ai.ts): la dashboard, come il motore,
// legge la prima (unica) riga di businesses.
export async function getBusiness(): Promise<BusinessRecord | null> {
  const { data, error } = await supabase
    .from(BUSINESSES_TABLE)
    .select(
      'id, name, opens_at, closes_at, break_start, break_end, closed_weekdays, timezone, slot_granularity_minutes, owner_phone_number, min_notice_hours, google_access_token, google_access_token_expires_at'
    )
    .limit(1)
    .maybeSingle();

  if (error || !data) {
    if (error) {
      console.error('Errore nel caricare il salone da Supabase:', error);
    }
    return null;
  }

  return {
    id: data.id,
    name: data.name,
    opensAt: data.opens_at,
    closesAt: data.closes_at,
    breakStart: data.break_start ?? null,
    breakEnd: data.break_end ?? null,
    closedWeekdays: data.closed_weekdays ?? [],
    timezone: data.timezone,
    slotGranularityMinutes: data.slot_granularity_minutes,
    ownerPhoneNumber: data.owner_phone_number ?? null,
    minNoticeHours: data.min_notice_hours,
    googleAccessToken: data.google_access_token ?? null,
    googleAccessTokenExpiresAt: data.google_access_token_expires_at ?? null,
  };
}

// Stesso schema di persistenza di askReceptionist (lib/ai.ts) per il
// refresh del token OAuth Google, riusato qui per lo stesso motivo:
// nessuna chiamata in piu' a Supabase, il chiamante lo invoca solo quando
// getAuthenticatedGoogleClient segnala un vero refresh (refreshedToken
// presente), non ad ogni caricamento della pagina.
export async function updateGoogleTokenCache(
  id: string,
  accessToken: string,
  expiresAt: string
): Promise<void> {
  const { error } = await supabase
    .from(BUSINESSES_TABLE)
    .update({ google_access_token: accessToken, google_access_token_expires_at: expiresAt })
    .eq('id', id);

  if (error) {
    console.error('Errore nel salvare la cache del token OAuth Google su Supabase:', error);
  }
}

// Aggiorna solo le colonne di "Quando sono disponibile": un salvataggio
// isolato da updateAssistantSettings, cosi' i due blocchi della dashboard
// non si sovrascrivono a vicenda con valori non ancora ricaricati.
export async function updateAvailability(
  id: string,
  input: {
    opensAt: string;
    closesAt: string;
    breakStart: string | null;
    breakEnd: string | null;
    closedWeekdays: number[];
  }
): Promise<boolean> {
  const { error } = await supabase
    .from(BUSINESSES_TABLE)
    .update({
      opens_at: input.opensAt,
      closes_at: input.closesAt,
      break_start: input.breakStart,
      break_end: input.breakEnd,
      closed_weekdays: input.closedWeekdays,
    })
    .eq('id', id);

  if (error) {
    console.error('Errore nel salvare gli orari del salone su Supabase:', error);
    return false;
  }
  return true;
}

export async function updateAssistantSettings(
  id: string,
  input: {
    name: string;
    timezone: string;
    slotGranularityMinutes: number;
    minNoticeHours: number;
    ownerPhoneNumber: string | null;
  }
): Promise<boolean> {
  const { error } = await supabase
    .from(BUSINESSES_TABLE)
    .update({
      name: input.name,
      timezone: input.timezone,
      slot_granularity_minutes: input.slotGranularityMinutes,
      min_notice_hours: input.minNoticeHours,
      owner_phone_number: input.ownerPhoneNumber,
    })
    .eq('id', id);

  if (error) {
    console.error("Errore nel salvare le impostazioni dell'assistente su Supabase:", error);
    return false;
  }
  return true;
}
