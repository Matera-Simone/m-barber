import manifest from '@/app/manifest';

describe('manifest', () => {
  it('descrive una PWA installabile senza cache offline (nessun service worker dichiarato qui)', () => {
    const result = manifest();

    expect(result).toEqual({
      name: 'AI Receptionist — Configurazione',
      short_name: 'Receptionist',
      start_url: '/',
      display: 'standalone',
      background_color: '#F7F6F3',
      theme_color: '#1F2328',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });
  });
});
