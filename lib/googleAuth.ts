import { google } from 'googleapis';

// Un solo client OAuth condiviso. Nello scheletro attuale lavoriamo con un
// solo account Google (il tuo, di test) — quando servira supportare piu
// professionisti, il refresh_token verra letto da Supabase invece che da .env.
export function getOAuthClient() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}
