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
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ]);
  });

  it('bug reale corretto: dichiara anche un-icona maskable con sfondo pieno, non solo quella trasparente (invisibile su sfondo di sistema scuro)', async () => {
    const response = GET();
    const body = await response.json();

    const maskable = body.icons.filter((icon: { purpose?: string }) => icon.purpose === 'maskable');
    expect(maskable).toHaveLength(2);
    expect(maskable.every((icon: { src: string }) => icon.src.includes('maskable'))).toBe(true);
  });

  it('elenca 4 screenshot del flusso di prenotazione, tutti form_factor narrow', async () => {
    const response = GET();
    const body = await response.json();

    expect(body.screenshots).toEqual([
      { src: '/screenshots/scelta-servizio.png', sizes: '985x2048', type: 'image/png', form_factor: 'narrow' },
      { src: '/screenshots/selezione-orario.png', sizes: '1011x2048', type: 'image/png', form_factor: 'narrow' },
      {
        src: '/screenshots/riepilogo-prenotazione.png',
        sizes: '1001x2048',
        type: 'image/png',
        form_factor: 'narrow',
      },
      { src: '/screenshots/conferma.png', sizes: '1007x2048', type: 'image/png', form_factor: 'narrow' },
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
