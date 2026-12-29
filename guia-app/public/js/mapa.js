// Mapa de Argentina con Leaflet (incluido en la app). El contorno viaja con la app y se ve sin señal;
// con conexión se suma encima el mapa del Instituto Geográfico Nacional.
import { estado } from './estado.js';

const TESELAS = [
  { url: 'https://wms.ign.gob.ar/geoserver/gwc/service/tms/1.0.0/capabaseargenmap@EPSG%3A3857@png/{z}/{x}/{-y}.png', attribution: 'Mapa: <a href="https://www.ign.gob.ar" target="_blank" rel="noopener">IGN</a>' },
  { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: 'Mapa: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' },
];
const ARGENTINA = [[-55.1, -73.6], [-21.8, -53.6]];

let carga = null;
function traer() {
  carga ||= (async () => {
    const pedir = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('No pudimos abrir el mapa.'); return r.json(); };
    const hoja = document.createElement('link');
    hoja.rel = 'stylesheet'; hoja.href = '/vendor/leaflet/leaflet.css';
    const guion = document.createElement('script');
    guion.src = '/vendor/leaflet/leaflet.js';
    const listo = (el) => new Promise((ok, mal) => { el.onload = ok; el.onerror = () => mal(new Error('No pudimos abrir el mapa.')); document.head.append(el); });
    const [base] = await Promise.all([pedir('/mapa/argentina.json'), listo(hoja), listo(guion)]);
    return { L: window.L, base };
  })().catch((e) => { carga = null; throw e; });
  return carga;
}

/* Kilómetros en línea recta entre dos puntos [lat, lng]. */
export function distancia(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export const km = (n) => (n < 1 ? 'al lado' : `${(n < 100 ? Math.round(n) : Math.round(n / 10) * 10).toLocaleString('es-AR')} km`);
/* Lugares ordenados por cercanía a un punto. */
export const cercanos = (punto, sin = []) => estado.guia.lugares
  .filter((L) => L.coord && !sin.includes(L.codigo))
  .map((L) => ({ L, d: distancia(punto, L.coord) }))
  .sort((a, b) => a.d - b.d);

/* opciones: { alTocarLugar(codigo), alTocarMapa?([lat, lng]) }.
   Devuelve pintar({ inicio, paradas, cerca: { codigo: texto }, elegido }) y encuadrar(puntos). */
export async function crearMapa($caja, o) {
  const { L, base } = await traer();
  if (!$caja.isConnected) return null;
  const mapa = L.map($caja, { zoomControl: false, minZoom: 3, maxZoom: 15, maxBounds: [[-62, -95], [-12, -35]], zoomSnap: 0.5, attributionControl: true });
  mapa.attributionControl.setPrefix(false);
  L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(mapa);
  mapa.fitBounds(ARGENTINA);
  mapa.createPane('contorno').style.zIndex = 150; // debajo del mapa en línea
  const linea = { pane: 'contorno', interactive: false, renderer: L.canvas({ pane: 'contorno' }) };
  L.polygon(base.vecinos.map((p) => [p]), { ...linea, stroke: false, fillColor: '#E9EEE6', fillOpacity: 1 }).addTo(mapa);
  L.polygon(base.provincias.map((p) => [p]), { ...linea, color: '#CBD6C8', weight: 1, fillColor: '#F7F9F4', fillOpacity: 1 }).addTo(mapa);

  const poner = (i) => {
    const t = TESELAS[i];
    if (!t) return;
    let bien = 0; let mal = 0;
    const capa = L.tileLayer(t.url, { attribution: t.attribution, maxZoom: 15, className: 'teselas' });
    capa.on('tileload', () => { bien++; });
    capa.on('tileerror', () => { if (++mal >= 4 && !bien) { capa.off(); capa.remove(); poner(i + 1); } });
    capa.addTo(mapa);
  };
  if (navigator.onLine) poner(0);

  if (o.alTocarMapa) mapa.on('click', (e) => o.alTocarMapa([e.latlng.lat, e.latlng.lng]));
  const capa = L.layerGroup().addTo(mapa);
  const marca = (punto, clase, html, lado, titulo, codigo) => {
    const m = L.marker(punto, { icon: L.divIcon({ className: `pin ${clase}`, html, iconSize: [lado, lado] }), title: titulo, alt: titulo, keyboard: !!codigo, interactive: !!codigo,
      zIndexOffset: { 'pin-parada': 800, 'pin-inicio': 700, 'pin-cerca': 400 }[clase.split(' ')[0]] || 0 }).addTo(capa);
    if (codigo) m.on('click', () => o.alTocarLugar(codigo));
  };
  return {
    pintar({ inicio = null, paradas = [], cerca = {}, elegido = '', lista = estado.guia.lugares }) {
      capa.clearLayers();
      const camino = [...(inicio ? [[inicio.lat, inicio.lng]] : []), ...paradas.map((c) => estado.porCodigo[c]?.coord).filter(Boolean)];
      if (camino.length > 1) L.polyline(camino, { color: '#1F6B3A', weight: 2, interactive: false }).addTo(capa);
      for (const x of lista) {
        if (!x.coord) continue;
        const n = paradas.indexOf(x.codigo);
        const sel = x.codigo === elegido ? ' pin-elegido' : '';
        if (n >= 0) marca(x.coord, `pin-parada${sel}`, `<i>${n + 1}</i>`, 44, x.titulo, x.codigo);
        else if (x.codigo in cerca) marca(x.coord, `pin-cerca${cerca[x.codigo] ? '' : ' pin-sola'}${sel}`, `<i>${cerca[x.codigo]}</i>`, 44, x.titulo, x.codigo);
        else marca(x.coord, `pin-lugar${sel}`, '<i></i>', 30, x.titulo, x.codigo);
      }
      if (inicio) marca([inicio.lat, inicio.lng], 'pin-inicio', '<i></i>', 30, `Salida: ${inicio.nombre}`);
    },
    encuadrar(puntos, zoom = 9) {
      if (!puntos.length) mapa.fitBounds(ARGENTINA);
      else mapa.fitBounds(L.latLngBounds(puntos), { padding: [36, 36], maxZoom: zoom });
    },
    quitar() { mapa.remove(); },
  };
}
