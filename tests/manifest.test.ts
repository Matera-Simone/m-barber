import { GET } from '@/app/manifest.webmanifest/route';

describe('GET /manifest.webmanifest', () => {
  it('descrive una PWA installabile senza cache offline (nessun service worker dichiarato qui)', async () => {
    const response = GET();
    const body = await response.json();

    expect(body).toEqual({
      name: 'AI Receptionist — Configurazione',
      short_name: 'Receptionist',
      start_url: '/',
      display: 'standalone',
      background_color: '#FFFFFF',
      theme_color: '#15181B',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });
  });
});
