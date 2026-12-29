// Medición propia de uso, para las estadísticas del panel. Guarda qué pantallas se ven, cuánto tiempo y hasta dónde
// se bajó. No usa servicios de terceros ni guarda la dirección IP. No mide a quien administra.
import { estado } from './estado.js';

const id = () => (crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join(''));
const guardado = (caja, k, crear) => { try { return caja.getItem(k) || (caja.setItem(k, crear()), caja.getItem(k)); } catch { return crear(); } };
const visitante = guardado(localStorage, 'tc-visitante', id);
let sesion = null;
let cola = [];
let pantalla = null;
const PAUSA = 30 * 60e3; // después de media hora sin uso empieza otra visita

function deSesion() {
  let s = null;
  try { s = JSON.parse(sessionStorage.getItem('tc-visita')); } catch { /* sin almacenamiento */ }
  // Entrar por otro link cuenta como otra visita, para no mezclar publicaciones.
  if (dicho && s && s.o !== dicho) { s = null; sesion = null; }
  s = s && Date.now() - s.t < PAUSA ? s : (sesion && Date.now() - sesion.t < PAUSA ? sesion : { id: id(), o: origen() });
  s.t = Date.now(); sesion = s; dicho = '';
  try { sessionStorage.setItem('tc-visita', JSON.stringify(s)); } catch { /* sin almacenamiento */ }
  return s;
}
// Los links cortos (/g/<codigo>) y los compartidos (?o=c) dicen de dónde se viene. Se leen una vez y se sacan de la dirección.
let dicho = '';
export function llegarPor(codigo) { dicho = `g:${codigo}`; }
export const origenActual = () => deSesion().o;
export function limpiarDireccion() {
  const [ruta, q = ''] = location.hash.split('?');
  const h = new URLSearchParams(q); const b = new URLSearchParams(location.search);
  const uno = (k) => h.get(k) || b.get(k);
  const o = uno('o') === 'c' ? 'compartido' : uno('origen') || uno('utm_source');
  if (o) dicho = o.toLowerCase().slice(0, 60);
  let saco = false;
  for (const p of [h, b]) for (const k of [...p.keys()]) if (k === 'o' || k === 'origen' || k.startsWith('utm_') || k === 'fbclid' || k === 'igsh') { p.delete(k); saco = true; }
  if (saco) history.replaceState(null, '', `${location.pathname}${b.size ? `?${b}` : ''}${ruta}${h.size ? `?${h}` : ''}`);
}
function origen() {
  if (dicho) return dicho;
  if (/Instagram/.test(navigator.userAgent)) return 'instagram';
  if (/FBAN|FBAV/.test(navigator.userAgent)) return 'facebook';
  try { const h = new URL(document.referrer).hostname.replace(/^(www|l|m|lm)\./, ''); if (h && h !== location.hostname.replace(/^www\./, '')) return h.slice(0, 60); } catch { /* entrada directa */ }
  return 'directo';
}
const mide = () => !['admin', 'operador'].includes(estado.usuario?.rol);
const alto = () => { const e = document.documentElement; const max = e.scrollHeight - innerHeight; return max < 40 ? 100 : Math.min(100, Math.round((scrollY / max) * 100)); };

export function medir(tipo, detalle = '', mas = {}) {
  if (!mide()) return;
  cola.push({ tipo, detalle: String(detalle).slice(0, 60), pantalla: pantalla?.nombre || '', ...mas });
  if (cola.length >= 15) enviar();
}
function enviar() {
  if (!cola.length || !navigator.onLine) return;
  const s = deSesion();
  const cuerpo = JSON.stringify({ visitante, sesion: s.id, origen: s.o, instalada: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, eventos: cola.splice(0, 40) });
  const caja = new Blob([cuerpo], { type: 'application/json' });
  if (!navigator.sendBeacon?.('/api/eventos', caja)) fetch('/api/eventos', { method: 'POST', body: cuerpo, headers: { 'Content-Type': 'application/json' }, keepalive: true, credentials: 'same-origin' }).catch(() => {});
}

// Cierra la pantalla anterior con su tiempo a la vista y hasta dónde se bajó, y abre la nueva.
function cerrarPantalla() {
  if (!pantalla) return;
  if (pantalla.desde) pantalla.ms += Date.now() - pantalla.desde;
  if (pantalla.ms >= (pantalla.sigue ? 1000 : 300)) medir(pantalla.sigue ? 'sigue' : 'pantalla', pantalla.detalle, { segundos: Math.min(3600, Math.round(pantalla.ms / 1000)), scroll: pantalla.scroll });
  pantalla = null;
}
export function verPantalla(nombre, detalle = '') {
  if (pantalla?.nombre === nombre && pantalla.detalle === detalle) return;
  cerrarPantalla();
  pantalla = { nombre, detalle, ms: 0, scroll: 0, desde: document.visibilityState === 'visible' ? Date.now() : 0 };
}
let espera = 0;
addEventListener('scroll', () => { if (espera) return; espera = setTimeout(() => { espera = 0; if (pantalla) pantalla.scroll = Math.max(pantalla.scroll, alto()); }, 200); }, { passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    // En el teléfono este es el último aviso seguro antes de que se cierre: se manda todo y se sigue contando si vuelve.
    const p = pantalla; cerrarPantalla(); enviar();
    if (p) pantalla = { ...p, ms: 0, scroll: p.scroll, desde: 0, sigue: true };
  } else if (pantalla) pantalla.desde = Date.now();
});
addEventListener('pagehide', () => { cerrarPantalla(); enviar(); });
setInterval(enviar, 20000);
