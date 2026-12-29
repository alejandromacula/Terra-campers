// Guardar lugares para usar sin señal: la guía (texto) y las fotos de cada lugar en la caché del teléfono.
import { sinRecargar } from './version.js';

const CACHE = 'tc-offline';
export const soportado = 'caches' in window;

const urlsDe = (L) => [...L.fotos.map((s) => `/img/${s}.webp`), ...L.fotos.map((s) => `/img/t/${s}.webp`)];

export async function guardado(L) {
  if (!soportado) return false;
  const c = await caches.open(CACHE);
  return !!(await c.match(`/img/${L.fotos[0]}.webp`));
}

export async function cuantosGuardados(lugares) {
  const res = await Promise.all(lugares.map(guardado));
  return res.filter(Boolean).length;
}

// Descarga los lugares de a una foto por vez y avisa el avance (0 a 1).
export const descargar = (lugares, alAvanzar) => sinRecargar(() => bajar(lugares, alAvanzar));
async function bajar(lugares, alAvanzar = () => {}) {
  if (!soportado) throw new Error('Este navegador no permite guardar para usar sin señal.');
  try { await navigator.storage?.persist?.(); } catch { /* opcional */ }
  const c = await caches.open(CACHE);
  await Promise.all(['/data/guia.json', '/extra/lugares.json', '/extra/senderos.json', '/extra/planos.json', '/extra/ver.json'].map((u) => c.add(u).catch(() => {})));
  const urls = lugares.flatMap(urlsDe);
  let hechas = 0;
  let fallidas = 0;
  for (const u of urls) {
    if (!(await c.match(u))) {
      try {
        const r = await fetch(u, { credentials: 'same-origin' });
        if (r.ok) await c.put(u, r); else fallidas++;
      } catch { fallidas++; }
    }
    hechas++;
    alAvanzar(hechas / urls.length);
  }
  return { total: urls.length, fallidas };
}

export async function quitar(lugares) {
  if (!soportado) return;
  const c = await caches.open(CACHE);
  await Promise.all(lugares.flatMap(urlsDe).map((u) => c.delete(u)));
}

// Peso aproximado (MB) para avisar antes de descargar: unas 5 fotos por lugar.
export const pesoEstimado = (n) => Math.max(1, Math.round(n * 5 * 0.2));
