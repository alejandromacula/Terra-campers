// Mapas y distancias. Todo lo necesario viaja con la app: contorno, lagos, rutas nacionales y una red de rutas
// (Instituto Geográfico Nacional y Natural Earth) para dibujar los recorridos y contar kilómetros sin señal.
// Al acercarse, con conexión, se suma el mapa de OpenStreetMap.
import { estado } from './estado.js';

const ARGENTINA = [[-55.1, -73.6], [-21.8, -53.6]];
const cache = {};
const pedir = (u) => (cache[u] ||= fetch(u).then((r) => { if (!r.ok) throw new Error('No pudimos abrir el mapa.'); return r.json(); }).catch((e) => { delete cache[u]; throw e; }));

// Líneas guardadas en el formato compacto de Google (polyline).
export function leerLinea(s, f = 1e4) {
  const l = []; let i = 0; let la = 0; let lo = 0;
  const uno = () => { let r = 0; let d = 0; let b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << d; d += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length) { la += uno(); lo += uno(); l.push([la / f, lo / f]); }
  return l;
}

/* Kilómetros en línea recta entre dos puntos [lat, lng]. */
export function distancia(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export const km = (n) => `${(n < 100 ? Math.max(1, Math.round(n)) : Math.round(n / 5) * 5).toLocaleString('es-AR')} km`;

// ---------- red de rutas ----------
let red = null;
export async function cargarRed() {
  if (red) return red;
  const d = await pedir('/mapa/red.json');
  const nodos = leerLinea(d.nodos);
  const vecinos = nodos.map(() => []);
  d.tramos.forEach(([a, b, l], i) => { vecinos[a].push([b, l, i]); vecinos[b].push([a, l, i]); });
  red = { nodos, vecinos, tramos: d.tramos, lugares: d.lugares, acceso: d.acceso || {}, desde: new Map() };
  return red;
}
const nodoDe = (p) => {
  if (p.codigo && red.lugares[p.codigo] !== undefined) return red.lugares[p.codigo];
  let mejor = 0; let min = Infinity;
  red.nodos.forEach((n, i) => { const d = distancia(n, p.punto); if (d < min) { min = d; mejor = i; } });
  return mejor;
};
// Distancias desde un nodo a todos los demás (Dijkstra con montículo). Se guardan las últimas consultas.
function desdeNodo(o) {
  if (red.desde.has(o)) return red.desde.get(o);
  const dist = new Array(red.nodos.length).fill(Infinity); const previo = new Array(red.nodos.length).fill(null);
  const m = [[0, o]]; dist[o] = 0;
  const subir = (i) => { while (i) { const p = (i - 1) >> 1; if (m[p][0] <= m[i][0]) break; [m[p], m[i]] = [m[i], m[p]]; i = p; } };
  const bajar = () => { let i = 0; for (;;) { const a = 2 * i + 1; if (a >= m.length) break; const h = a + 1 < m.length && m[a + 1][0] < m[a][0] ? a + 1 : a; if (m[i][0] <= m[h][0]) break; [m[h], m[i]] = [m[i], m[h]]; i = h; } };
  while (m.length) {
    const [d, n] = m[0]; const fin = m.pop();
    if (m.length) { m[0] = fin; bajar(); }
    if (d > dist[n]) continue;
    for (const [v, l, t] of red.vecinos[n]) if (d + l < dist[v]) { dist[v] = d + l; previo[v] = [n, t]; m.push([dist[v], v]); subir(m.length - 1); }
  }
  if (red.desde.size > 60) red.desde.delete(red.desde.keys().next().value);
  red.desde.set(o, { dist, previo });
  return red.desde.get(o);
}
export const lugarA = (L) => ({ codigo: L.codigo, punto: L.coord });
// Kilómetros hasta la ruta más cercana. Donde se llega caminando desde el pueblo no se cuentan (están en red.acceso).
const hastaRuta = (p, n) => red.acceso[p.codigo] ?? distancia(p.punto, red.nodos[n]);
const kmEntre = (a, b, o, d) => {
  const na = o ?? nodoDe(a); const nb = d ?? nodoDe(b);
  const recta = distancia(a.punto, b.punto);
  const acceso = hastaRuta(a, na) + hastaRuta(b, nb);
  // Muy cerca, o cuando los dos usan el mismo cruce, vale más la distancia directa con un margen por las curvas.
  if (na === nb) return Math.min(recta * 1.3, acceso * 1.2);
  return desdeNodo(na).dist[nb] + acceso * 1.2;
};
/* { km, puntos } del recorrido por ruta entre dos puntos { codigo?, punto: [lat, lng] }. */
export function ruta(a, b) {
  const o = nodoDe(a); const d = nodoDe(b);
  const largo = kmEntre(a, b, o, d);
  if (o === d || !Number.isFinite(largo)) return { km: Number.isFinite(largo) ? largo : distancia(a.punto, b.punto) * 1.3, puntos: [a.punto, b.punto] };
  const { previo } = desdeNodo(o);
  const partes = [];
  for (let n = d; n !== o;) {
    const [p, t] = previo[n];
    const l = leerLinea(red.tramos[t][3]);
    partes.unshift(distancia(l[0], red.nodos[p]) > distancia(l.at(-1), red.nodos[p]) ? l.reverse() : l);
    n = p;
  }
  return { km: largo, puntos: [a.punto, ...partes.flat(), b.punto] };
}
/* Lugares ordenados por kilómetros de ruta desde un punto. */
export function cercanos(p, sin = []) {
  const o = nodoDe(p);
  return estado.guia.lugares.filter((L) => L.coord && !sin.includes(L.codigo))
    .map((L) => ({ L, d: kmEntre(p, lugarA(L), o) })).sort((a, b) => a.d - b.d);
}

// ---------- mapa ----------
let leaflet = null;
function traer() {
  leaflet ||= (async () => {
    const hoja = document.createElement('link'); hoja.rel = 'stylesheet'; hoja.href = '/vendor/leaflet/leaflet.css';
    const guion = document.createElement('script'); guion.src = '/vendor/leaflet/leaflet.js';
    const listo = (el) => new Promise((ok, mal) => { el.onload = ok; el.onerror = () => mal(new Error('No pudimos abrir el mapa.')); document.head.prepend(el); });
    const [base, det, ciudades] = await Promise.all([pedir('/mapa/argentina.json'), pedir('/mapa/detalle.json'), pedir('/mapa/ciudades.json'), listo(hoja), listo(guion)]);
    const lineas = (l) => l.map((x) => leerLinea(x, 1e3));
    return { L: window.L, base, ciudades, rutas: lineas(det.rutas), lagos: lineas(det.lagos), rios: lineas(det.rios) };
  })().catch((e) => { leaflet = null; throw e; });
  return leaflet;
}
const GRANDES = new Set(['Buenos Aires', 'Córdoba', 'Mendoza', 'Salta', 'Neuquén', 'Bariloche', 'Ushuaia', 'Posadas', 'Comodoro Rivadavia', 'Bahía Blanca', 'Río Gallegos']);
export const corto = (L) => L.ubicacion.split(' · ')[0];

/* opciones: { alTocarLugar?(codigo), alTocarMapa?([lat, lng]), quieto? }. Con quieto el mapa es una imagen, sin gestos. */
export async function crearMapa($caja, o = {}) {
  const { L, base, ciudades, rutas, lagos, rios } = await traer();
  if (!$caja.isConnected) return null;
  $caja.textContent = '';
  const fijo = o.quieto ? { dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false } : {};
  const mapa = L.map($caja, { zoomControl: false, minZoom: 3, maxZoom: 17, maxBounds: [[-62, -95], [-12, -35]], zoomSnap: 0.25, wheelPxPerZoomLevel: 90, ...fijo });
  mapa.attributionControl.setPrefix(false).addAttribution('IGN · Natural Earth');
  if (!o.quieto) L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(mapa);
  mapa.fitBounds(ARGENTINA);
  mapa.createPane('contorno').style.zIndex = 150; // debajo de OpenStreetMap
  const lienzo = L.canvas({ pane: 'contorno', padding: 0.4 });
  const e = { pane: 'contorno', renderer: lienzo, interactive: false, smoothFactor: 1.2 };
  L.polygon(base.vecinos.map((p) => [p]), { ...e, stroke: false, fillColor: '#ECEFEA', fillOpacity: 1 }).addTo(mapa);
  L.polygon(base.provincias.map((p) => [p]), { ...e, color: '#C3CFC0', weight: 0.8, dashArray: '4 3', fillColor: '#F7F9F3', fillOpacity: 1 }).addTo(mapa);
  L.polygon(lagos.map((p) => [p]), { ...e, stroke: false, fillColor: '#BFDCE6', fillOpacity: 1 }).addTo(mapa);
  L.polyline(rios, { ...e, color: '#BFDCE6', weight: 1.2 }).addTo(mapa);
  const viales = L.polyline(rutas, { ...e, color: '#D3DACE', weight: 1.4 }).addTo(mapa);

  // Nombres de ciudades según el acercamiento.
  const nombres = L.layerGroup().addTo(mapa);
  const alAcercar = () => {
    const z = mapa.getZoom();
    viales.setStyle({ weight: z < 6 ? 0.7 : 1.5 });
    nombres.clearLayers();
    if (z >= 10) return;
    for (const [n, la, lo] of ciudades) if (z >= 6.5 || (z >= 4 && GRANDES.has(n))) L.marker([la, lo], { icon: L.divIcon({ className: 'nombre-ciudad', html: n, iconSize: null }), interactive: false, keyboard: false, zIndexOffset: -500 }).addTo(nombres);
  };
  if (!o.sinCiudades) { mapa.on('zoomend', alAcercar); alAcercar(); }
  if (navigator.onLine) {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { minZoom: 10, maxZoom: 17, className: 'teselas', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(mapa);
  }
  if (o.alTocarMapa) mapa.on('click', (ev) => o.alTocarMapa([ev.latlng.lat, ev.latlng.lng]));

  const capa = L.layerGroup().addTo(mapa);
  const marca = (punto, clase, html, titulo, codigo, z = 0) => {
    const toca = !!codigo && !!o.alTocarLugar;
    const m = L.marker(punto, { icon: L.divIcon({ className: `pin ${clase}`, html, iconSize: [44, 44] }), title: titulo, alt: titulo, keyboard: toca, interactive: toca, zIndexOffset: z }).addTo(capa);
    if (toca) m.on('click', () => o.alTocarLugar(codigo));
  };
  return {
    /* { inicio, paradas: [codigo], cerca: { codigo: texto }, elegido, lista, visitados } */
    pintar({ inicio = null, paradas = [], cerca = {}, elegido = '', lista = estado.guia.lugares, visitados = null, soloLinea = false }) {
      capa.clearLayers();
      const camino = [...(inicio ? [{ punto: [inicio.lat, inicio.lng] }] : []), ...paradas.map((c) => estado.porCodigo[c]).filter((x) => x?.coord).map(lugarA)];
      if (camino.length > 1 && red) {
        const l = camino.slice(1).map((p, i) => ruta(camino[i], p).puntos);
        L.polyline(l, { color: '#fff', weight: 6, interactive: false, smoothFactor: 1.5 }).addTo(capa);
        L.polyline(l, { color: '#1F6B3A', weight: 3, interactive: false, smoothFactor: 1.5 }).addTo(capa);
      }
      for (const x of lista) {
        if (!x.coord) continue;
        const n = paradas.indexOf(x.codigo);
        const sel = x.codigo === elegido ? ' pin-elegido' : '';
        if (n >= 0 && !soloLinea) marca(x.coord, `pin-parada${sel}`, `<i>${n + 1}</i>`, x.titulo, x.codigo, 800);
        else if (cerca[x.codigo]) marca(x.coord, `pin-cerca${sel}`, `<i>${cerca[x.codigo]}</i>`, x.titulo, x.codigo, 400);
        else marca(x.coord, `pin-lugar${sel}${visitados && !visitados.includes(x.codigo) ? ' pin-falta' : ''}`, '<i></i>', x.titulo, x.codigo, visitados?.includes(x.codigo) ? 100 : 0);
      }
      if (inicio) marca([inicio.lat, inicio.lng], 'pin-inicio', '<i></i>', `Salida: ${inicio.nombre}`, '', 700);
    },
    linea(puntos, color = '#F0702A') {
      L.polyline(puntos, { color: '#fff', weight: 7, interactive: false }).addTo(capa);
      L.polyline(puntos, { color, weight: 3.5, interactive: false }).addTo(capa);
    },
    punto(p, texto, clase = 'pin-inicio') { marca(p, clase, `<i>${texto}</i>`, texto); },
    /* Nombres al lado de cada punto: [{ punto, texto, lado }]. Los que se pisarían no se ponen. */
    carteles(l) {
      const puestos = [];
      const nombres = new Set();
      for (const x of l) {
        const c = mapa.latLngToContainerPoint(x.punto); const w = x.texto.length * 6.8 + 12;
        const lados = c.x + w > mapa.getSize().x ? ['left'] : c.x - w < 0 ? ['right'] : [x.lado || 'right', x.lado === 'left' ? 'right' : 'left'];
        const caja = (s) => (s === 'right' ? [c.x, c.y - 9, c.x + w, c.y + 9] : [c.x - w, c.y - 9, c.x, c.y + 9]);
        const lado = lados.find((s) => { const k = caja(s); return !puestos.some((q) => k[0] < q[2] && k[2] > q[0] && k[1] < q[3] && k[3] > q[1]); });
        if (nombres.has(x.texto) || !lado) continue;
        nombres.add(x.texto); puestos.push(caja(lado)); this.cartel(x.punto, x.texto, lado);
      }
    },
    cartel(p, texto, lado = 'right') { L.marker(p, { icon: L.divIcon({ className: '', html: '', iconSize: [0, 0] }), interactive: false, keyboard: false }).bindTooltip(texto, { permanent: true, direction: lado, className: 'cartel', offset: lado === 'right' ? [9, 0] : lado === 'left' ? [-9, 0] : [0, -9] }).addTo(capa); },
    encuadrar(puntos, zoom = 10, margen = 40) {
      if (!puntos.length) mapa.fitBounds(ARGENTINA);
      else mapa.fitBounds(L.latLngBounds(puntos), { padding: [margen, margen], maxZoom: zoom });
    },
    quitar() { mapa.stop(); mapa.remove(); },
  };
}

// Mapas chicos de las fichas: se arman recién cuando están por verse, y se desarman al cambiar de pantalla.
let abiertos = [];
export function mapaChico($caja, armar, o = {}) {
  if (!$caja) return; // se cambió de pantalla antes de que cargara
  const ver = new IntersectionObserver(async ([x]) => {
    if (!x.isIntersecting) return;
    ver.disconnect();
    try {
      const m = await crearMapa($caja, { quieto: true, ...o });
      if (!m) return;
      abiertos.push(m);
      await armar(m);
    } catch { $caja.closest('[data-mapa]')?.remove(); }
  }, { rootMargin: '300px' });
  ver.observe($caja);
}
export function cerrarChicos() { abiertos.forEach((m) => m.quitar()); abiertos = []; }
