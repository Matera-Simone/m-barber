import { GET } from '@/app/manifest.webmanifest/route';

describe('GET /manifest.webmanifest', () => {
  it('descrive una PWA installabile senza cache offline (nessun service worker dichiarato qui)', async () => {
    const response = GET();
    const body = await response.json();

    expect(body).toEqual({
      name: 'M-Barber App',
      short_name: 'M-Barber App',
      start_url: '/login',
      scope: '/',
      display: 'standalone',
      background_color: '#FFFFFF',
      theme_color: '#15181B',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });
  });

  it('start_url e pubblica (/login), non la dashboard protetta: un crawler o un installer non deve mai passare da un redirect per trovare manifest/service worker', async () => {
    const response = GET();
    const body = await response.json();

    expect(body.start_url).toBe('/login');
    expect(body.scope).toBe('/');
  });
});
