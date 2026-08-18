import fs from 'fs';
import path from 'path';
import vm from 'vm';

// public/sw.js e' un file statico servito com'e' (nessun bundler, nessun
// modulo): per testarne davvero la logica lo eseguiamo in un contesto vm
// con un finto scope da service worker (self/caches/fetch), catturando gli
// handler passati a self.addEventListener invece di girare in un browser
// vero.
function loadServiceWorker() {
  const code = fs.readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf-8');

  const listeners: Record<string, (event: unknown) => void> = {};
  const cacheStores = new Map<string, Map<string, unknown>>();

  function fakeCache(name: string) {
    if (!cacheStores.has(name)) cacheStores.set(name, new Map());
    const store = cacheStores.get(name)!;
    return {
      addAll: jest.fn(async (urls: string[]) => {
        urls.forEach((u) => store.set(u, { url: u }));
      }),
      match: jest.fn(async (request: { url: string } | string) => {
        const key = typeof request === 'string' ? request : request.url;
        return store.get(key);
      }),
      put: jest.fn(async (request: { url: string }, response: unknown) => {
        store.set(request.url, response);
      }),
    };
  }

  const mockFetch = jest.fn();

  const caches = {
    open: jest.fn(async (name: string) => fakeCache(name)),
    match: jest.fn(async (urlOrRequest: string | { url: string }) => {
      const key = typeof urlOrRequest === 'string' ? urlOrRequest : urlOrRequest.url;
      for (const store of cacheStores.values()) {
        if (store.has(key)) return store.get(key);
      }
      return undefined;
    }),
    keys: jest.fn(async () => Array.from(cacheStores.keys())),
    delete: jest.fn(async (name: string) => cacheStores.delete(name)),
  };

  const self = {
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      listeners[type] = handler;
    },
    registration: { showNotification: jest.fn() },
    clients: { matchAll: jest.fn(async () => []), openWindow: jest.fn() },
  };

  const sandbox: Record<string, unknown> = { self, caches, fetch: mockFetch, URL, Promise, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  return { listeners, caches, cacheStores, mockFetch, self };
}

function fakeEvent(overrides: Record<string, unknown> = {}) {
  const waitUntilPromises: Promise<unknown>[] = [];
  const respondWithPromises: Promise<unknown>[] = [];
  return {
    waitUntil: (p: Promise<unknown>) => waitUntilPromises.push(p),
    respondWith: (p: Promise<unknown> | unknown) => respondWithPromises.push(Promise.resolve(p)),
    _waitUntilPromises: waitUntilPromises,
    _respondWithPromises: respondWithPromises,
    ...overrides,
  };
}

describe('public/sw.js', () => {
  it('precarica offline.html e le icone all-installazione', async () => {
    const { listeners, cacheStores } = loadServiceWorker();

    const event = fakeEvent();
    listeners.install(event);
    await Promise.all(event._waitUntilPromises);

    const store = cacheStores.get('static-v1');
    expect(store?.has('/offline.html')).toBe(true);
    expect(store?.has('/icon-192.png')).toBe(true);
    expect(store?.has('/icon-512.png')).toBe(true);
  });

  it('elimina le cache di versioni precedenti all-attivazione', async () => {
    const { listeners, caches, cacheStores } = loadServiceWorker();
    cacheStores.set('static-v0', new Map());
    cacheStores.set('static-v1', new Map());

    const event = fakeEvent();
    listeners.activate(event);
    await Promise.all(event._waitUntilPromises);

    expect(caches.delete).toHaveBeenCalledWith('static-v0');
    expect(caches.delete).not.toHaveBeenCalledWith('static-v1');
  });

  it('una navigazione va sempre in rete, mai servita dalla cache', async () => {
    const { listeners, mockFetch } = loadServiceWorker();
    const networkResponse = { ok: true, body: 'pagina vera' };
    mockFetch.mockResolvedValue(networkResponse);

    const event = fakeEvent({ request: { mode: 'navigate', url: 'https://example.com/account' } });
    listeners.fetch(event);
    const result = await event._respondWithPromises[0];

    expect(mockFetch).toHaveBeenCalledWith(event.request);
    expect(result).toBe(networkResponse);
  });

  it('se la rete non risponde a una navigazione, mostra la pagina offline precaricata (mai una pagina vecchia)', async () => {
    const { listeners, mockFetch, caches } = loadServiceWorker();
    mockFetch.mockRejectedValue(new Error('offline'));

    const install = fakeEvent();
    listeners.install(install);
    await Promise.all(install._waitUntilPromises);

    const event = fakeEvent({ request: { mode: 'navigate', url: 'https://example.com/account' } });
    listeners.fetch(event);
    const result = await event._respondWithPromises[0];

    expect(caches.match).toHaveBeenCalledWith('/offline.html');
    expect(result).toEqual({ url: '/offline.html' });
  });

  it('un asset /_next/static/ viene servito dalla cache se presente, senza toccare la rete', async () => {
    const { listeners, mockFetch, cacheStores } = loadServiceWorker();
    cacheStores.set('static-v1', new Map([['https://example.com/_next/static/chunk.js', { cached: true }]]));

    const event = fakeEvent({
      request: { mode: 'no-cors', url: 'https://example.com/_next/static/chunk.js' },
    });
    listeners.fetch(event);
    const result = await event._respondWithPromises[0];

    expect(result).toEqual({ cached: true });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('un asset /_next/static/ assente in cache viene scaricato e poi salvato per la prossima volta', async () => {
    const { listeners, mockFetch, cacheStores } = loadServiceWorker();
    const response = { clone: () => ({ cloned: true }) };
    mockFetch.mockResolvedValue(response);

    const request = { mode: 'no-cors', url: 'https://example.com/_next/static/chunk.js' };
    const event = fakeEvent({ request });
    listeners.fetch(event);
    const result = await event._respondWithPromises[0];

    expect(result).toBe(response);
    expect(mockFetch).toHaveBeenCalledWith(request);
    expect(cacheStores.get('static-v1')?.get(request.url)).toEqual({ cloned: true });
  });

  it('una richiesta qualunque (API, webhook, immagini non hashate) non viene intercettata: nessun respondWith', () => {
    const { listeners, mockFetch } = loadServiceWorker();

    const event = fakeEvent({
      request: { mode: 'no-cors', url: 'https://example.com/api/whatsapp/webhook' },
    });
    listeners.fetch(event);

    expect(event._respondWithPromises).toHaveLength(0);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
