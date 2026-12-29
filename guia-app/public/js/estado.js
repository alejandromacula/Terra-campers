// Estado de la app: usuario, contenido de la guía y el viaje en armado (con sincronización).
import { api } from './api.js';

const leer = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

export const estado = {
  usuario: leer('tc-usuario', null),
  guia: null,
  porCodigo: {},
  viaje: { inicio: null, ...leer('tc-viaje', { id: null, nombre: 'Mi viaje', lugares: [] }) },
};

export async function cargarUsuario() {
  try {
    const { usuario } = await api('/auth/yo');
    estado.usuario = usuario;
    guardar('tc-usuario', usuario);
  } catch (e) {
    // Sin conexión: se usa el último usuario conocido para poder seguir usando la guía guardada.
    if (!e.sinConexion) { estado.usuario = null; guardar('tc-usuario', null); }
  }
  return estado.usuario;
}

export async function cargarGuia() {
  if (estado.guia) return estado.guia;
  const [r, c] = await Promise.all([fetch('/data/guia.json'), fetch('/mapa/lugares.json').catch(() => null)]);
  if (!r.ok) throw new Error('No pudimos cargar la guía.');
  estado.guia = await r.json();
  const coord = c?.ok ? await c.json() : {};
  for (const L of estado.guia.lugares) L.coord = coord[L.codigo] || null;
  estado.porCodigo = Object.fromEntries(estado.guia.lugares.map((L) => [L.codigo, L]));
  estado.regiones = Object.fromEntries(estado.guia.regiones.map((R) => [R.id, R]));
  return estado.guia;
}

export function salirLocal() {
  estado.usuario = null;
  guardar('tc-usuario', null);
  ponerMarcas({ guardado: [], visitado: [] });
  guardar('tc-marcas-falta', []);
}

// ---- viaje ----
let temporizador = null;
function cambioViaje() {
  guardar('tc-viaje', estado.viaje);
  clearTimeout(temporizador);
  temporizador = setTimeout(sincronizarViaje, 900);
}

export async function sincronizarViaje() {
  if (!estado.usuario || !navigator.onLine) return;
  const v = estado.viaje;
  try {
    const cuerpo = { nombre: v.nombre, lugares: v.lugares, inicio: v.inicio };
    if (v.id) await api(`/itinerarios/${v.id}`, { metodo: 'PUT', cuerpo });
    else if (v.lugares.length) {
      const { itinerario } = await api('/itinerarios', { metodo: 'POST', cuerpo });
      v.id = itinerario.id;
      guardar('tc-viaje', v);
    }
  } catch (e) {
    if (e.status === 404) { v.id = null; guardar('tc-viaje', v); }
  }
}
window.addEventListener('online', sincronizarViaje);

// Lugares guardados con corazón y lugares a los que ya fue. Viven en la cuenta; en el teléfono queda una copia.
let marcas = leer('tc-marcas', { guardado: [], visitado: [] });
const ponerMarcas = (m) => { marcas = m; guardar('tc-marcas', marcas); };
export const esFavorito = (codigo) => marcas.guardado.includes(codigo);
export const esVisitado = (codigo) => marcas.visitado.includes(codigo);
export const guardados = () => marcas.guardado;
export const visitados = () => marcas.visitado;
export function marcar(codigo, tipo) {
  const si = !marcas[tipo].includes(codigo);
  ponerMarcas({ ...marcas, [tipo]: si ? [...marcas[tipo], codigo] : marcas[tipo].filter((c) => c !== codigo) });
  api(`/marcas/${codigo}`, { metodo: 'PUT', cuerpo: { tipo, activo: si } }).catch(() => { guardar('tc-marcas-falta', [...leer('tc-marcas-falta', []).filter((x) => x.codigo !== codigo || x.tipo !== tipo), { codigo, tipo, activo: si }]); });
  return si;
}
// Sube lo que quedó pendiente sin señal y trae lo de la cuenta.
export async function sincronizarMarcas() {
  if (!estado.usuario || !navigator.onLine) return;
  try {
    for (const x of leer('tc-marcas-falta', [])) await api(`/marcas/${x.codigo}`, { metodo: 'PUT', cuerpo: { tipo: x.tipo, activo: x.activo } });
    guardar('tc-marcas-falta', []);
    ponerMarcas(await api('/marcas'));
  } catch { /* sin señal: queda la copia */ }
}
window.addEventListener('online', sincronizarMarcas);

export const enViaje = (codigo) => estado.viaje.lugares.includes(codigo);
export function alternarEnViaje(codigo) {
  const l = estado.viaje.lugares;
  estado.viaje.lugares = l.includes(codigo) ? l.filter((c) => c !== codigo) : [...l, codigo];
  cambioViaje();
  return enViaje(codigo);
}
export function agregarVarios(codigos) {
  estado.viaje.lugares = [...new Set([...estado.viaje.lugares, ...codigos])];
  cambioViaje();
}
export function moverEnViaje(codigo, delta) {
  const l = [...estado.viaje.lugares];
  const i = l.indexOf(codigo);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= l.length) return;
  [l[i], l[j]] = [l[j], l[i]];
  estado.viaje.lugares = l;
  cambioViaje();
}
export function renombrarViaje(nombre) {
  estado.viaje.nombre = (nombre || '').trim().slice(0, 120) || 'Mi viaje';
  cambioViaje();
}
export function salirDesde(inicio) {
  estado.viaje.inicio = inicio;
  cambioViaje();
}
export function usarViaje(v) {
  estado.viaje = { id: v.id ?? null, nombre: v.nombre || 'Mi viaje', lugares: [...(v.lugares || [])], inicio: v.inicio || null };
  guardar('tc-viaje', estado.viaje);
}
