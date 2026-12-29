// Service worker: la app abre sin señal y muestra lo que se descargó.
// El servidor reemplaza __VERSION__ por la versión de los archivos (server/src/version.js): se renueva solo en cada actualización.
const VERSION = 'tc-app-__VERSION__';
const APP = ['/', '/index.html', '/css/app.css', '/js/app.js', '/js/api.js', '/js/estado.js', '/js/offline.js', '/js/iconos.js', '/js/alquileres.js', '/js/calendario.js', '/js/viaje.js', '/js/mapa.js', '/js/guias.js', '/js/guias-datos.js', '/js/lugar.js', '/js/cuenta.js', '/js/recorrido.js', '/js/recomendar.js', '/js/salidas.js', '/js/instalar.js', '/js/medir.js', '/js/version.js', '/js/estadisticas.js', '/js/fotos.js',
  '/mapa/argentina.json', '/mapa/lugares.json', '/mapa/ciudades.json', '/mapa/detalle.json', '/mapa/red.json', '/extra/lugares.json', '/extra/senderos.json', '/extra/planos.json', '/extra/ver.json', '/vendor/leaflet/leaflet.js', '/vendor/leaflet/leaflet.css',
  '/manifest.webmanifest', '/marca/logo-verde.png', '/icons/blanco-192.png', '/img/portada.webp'];
const RECIENTES = 'tc-recientes'; // fotos vistas hace poco (con tope)
const TOPE = 300;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(APP.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('tc-app-') && k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function recortar() {
  const c = await caches.open(RECIENTES);
  const claves = await c.keys();
  for (const k of claves.slice(0, Math.max(0, claves.length - TOPE))) await c.delete(k);
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // siempre a la red

  // Páginas: red primero, si no hay señal la app guardada.
  if (request.mode === 'navigate') {
    e.respondWith(fetch(request).catch(() => caches.match('/index.html')));
    return;
  }

  // Contenido de la guía: red primero ; sin señal, la copia descargada.
  if (url.pathname === '/data/guia.json') {
    e.respondWith((async () => {
      try {
        const r = await fetch(request);
        if (r.ok) {
          const c = await caches.open('tc-offline');
          if (await c.match('/data/guia.json')) await c.put('/data/guia.json', r.clone());
        }
        return r;
      } catch {
        return (await caches.match('/data/guia.json')) || Response.error();
      }
    })());
    return;
  }

  // Fotos: lo descargado primero; si no está, de la red y se guarda entre las recientes.
  if (url.pathname.startsWith('/img/')) {
    e.respondWith((async () => {
      const guardada = await caches.match(url.pathname);
      if (guardada) return guardada;
      const r = await fetch(request);
      if (r.ok) {
        const c = await caches.open(RECIENTES);
        await c.put(url.pathname, r.clone());
        recortar();
      }
      return r;
    })());
    return;
  }

  // Archivos de la app: red primero, así nunca se mezclan versiones; si no hay señal o tarda más de 3 s, lo guardado.
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    const red = fetch(request).then((r) => { if (r.ok) c.put(request, r.clone()); return r; });
    const guardada = await c.match(request);
    if (!guardada) return red;
    let lista = false;
    // La página sabe así que usa un archivo guardado, que puede ser de la versión anterior.
    const avisar = async (id) => { if (!lista) (await self.clients.get(id))?.postMessage('archivo-guardado'); };
    return Promise.race([red.catch(() => guardada), new Promise((ok) => { setTimeout(() => { ok(guardada); avisar(e.clientId); }, 3000); })]).finally(() => { lista = true; });
  })());
});
