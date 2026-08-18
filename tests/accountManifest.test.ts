import { GET } from '@/app/account/manifest.webmanifest/route';

describe('GET /account/manifest.webmanifest', () => {
  it('bug reale corretto: scope punta a /account, non alla dashboard admin (/)', async () => {
    const response = GET();
    const body = await response.json();

    expect(body.scope).toBe('/account');
  });

  it('bug reale corretto: start_url e /account/login (pubblica), non /account (richiede sessione e reindirizza con un 307 che un crawler non segue)', async () => {
    const response = GET();
    const body = await response.json();

    expect(body.start_url).toBe('/account/login');
  });

  it('e installabile come PWA a schermo intero, con le stesse icone del resto del progetto', async () => {
    const response = GET();
    const body = await response.json();

    expect(body.display).toBe('standalone');
    expect(body.icons).toEqual([
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ]);
  });

  it('dichiara description, id, orientation e categories richiesti da PWABuilder', async () => {
    const response = GET();
    const body = await response.json();

    expect(body.description).toBe(
      'Prenota il tuo appuntamento al salone M-Barber in pochi tocchi, direttamente dal telefono.'
    );
    expect(body.id).toBe('/account');
    expect(body.orientation).toBe('portrait');
    expect(body.categories).toEqual(['business', 'lifestyle']);
  });

  it('si chiama "M-Barber App", come la dashboard admin (richiesta esplicita)', async () => {
    const response = GET();
    const body = await response.json();

    expect(body.name).toBe('M-Barber App');
    expect(body.short_name).toBe('M-Barber App');
  });
});
