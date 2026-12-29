// Kilómetros y trazado por ruta entre lugares, con el mismo cálculo que usa la app (public/js/mapa.js), para usar desde Node.
import fs from 'node:fs';
const pub = new URL('../public/', import.meta.url);
const leer = (f) => JSON.parse(fs.readFileSync(new URL(f, pub), 'utf8'));
// mapa.js está pensado para el navegador: se le da lo mínimo que necesita.
globalThis.window ??= { addEventListener() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.addEventListener ??= () => {};
globalThis.fetch = async (u) => ({ ok: true, json: async () => leer(String(u).replace(/^\//, '')) });
const mapa = await import('../public/js/mapa.js');
await mapa.cargarRed();
export const coord = leer('mapa/lugares.json');
export const base = { ...leer('mapa/argentina.json'), detalle: leer('mapa/detalle.json') };
export const leerLinea = mapa.leerLinea;
export const ruta = (a, b) => mapa.ruta({ codigo: a, punto: coord[a] }, { codigo: b, punto: coord[b] });
