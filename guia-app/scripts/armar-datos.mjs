// Arma public/data/guia.json, las fotos en webp (public/img) y los íconos de la PWA
// a partir de la guía (guia-camper-argentina/diseno). Uso:
//   node scripts/armar-datos.mjs [carpeta-diseno]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(aqui, '..');
const diseno = path.resolve(process.argv[2] || path.join(app, '..', 'guia-camper-argentina', 'diseno'));
const pub = path.join(app, 'public');
const leer = (f) => JSON.parse(fs.readFileSync(path.join(diseno, f), 'utf8'));

const paginas = leer('paginas.json');
const creditos = fs.existsSync(path.join(diseno, 'creditos.json')) ? leer('creditos.json') : [];
const lugares = [];
for (const f of fs.readdirSync(path.join(diseno, 'datos')).filter((f) => f.endsWith('.json')).sort()) {
  lugares.push(...leer(path.join('datos', f)));
}

const fotos = (L) => [L.codigo + '-principal', L.destacada.img, ...L.fila.items.map((i) => i.img)];
const credito = Object.fromEntries(creditos.map((c) => [c.img, { autor: c.autor, licencia: c.licencia, url: c.url }]));

const guia = {
  version: new Date().toISOString(),
  regiones: Object.entries(paginas.regiones)
    .sort((a, b) => a[1].orden - b[1].orden)
    .map(([id, r]) => ({ id, nombre: r.nombre, color: r.color, ...paginas.aperturas[id] })),
  lugares: lugares.map((L, i) => ({ ...L, orden: i, fotos: fotos(L) })),
  creditos: credito,
};
fs.mkdirSync(path.join(pub, 'data'), { recursive: true });
fs.writeFileSync(path.join(pub, 'data', 'guia.json'), JSON.stringify(guia));
console.log(`guia.json: ${guia.lugares.length} lugares, ${guia.regiones.length} regiones`);

// Fotos: grande (1200 px) y miniatura (520 px), en webp. Solo las que cambiaron.
const slots = new Set(['portada', ...guia.regiones.map((r) => r.img), ...guia.lugares.flatMap((L) => L.fotos)]);
fs.mkdirSync(path.join(pub, 'img', 't'), { recursive: true });
let hechas = 0;
let faltan = 0;
await Promise.all([...slots].map(async (slot) => {
  const origen = ['jpg', 'png', 'webp'].map((e) => path.join(diseno, 'img', `${slot}.${e}`)).find((p) => fs.existsSync(p));
  if (!origen) { faltan++; return; }
  const t0 = fs.statSync(origen).mtimeMs;
  const salidas = [[path.join(pub, 'img', `${slot}.webp`), 1200, 74], [path.join(pub, 'img', 't', `${slot}.webp`), 520, 70]];
  for (const [destino, ancho, calidad] of salidas) {
    if (fs.existsSync(destino) && fs.statSync(destino).mtimeMs >= t0) continue;
    await sharp(origen).rotate().resize({ width: ancho, height: ancho, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: calidad }).toFile(destino);
    hechas++;
  }
}));
console.log(`fotos: ${hechas} generadas, ${faltan} sin imagen todavía`);

// Íconos de la PWA: logo verde centrado sobre blanco. Van a GitHub; si cambia el diseño, cambiar también el nombre para que los teléfonos lo actualicen.
const logo = path.join(diseno, 'marca', 'logo-verde.png');
if (fs.existsSync(logo)) {
  fs.mkdirSync(path.join(pub, 'icons'), { recursive: true });
  fs.mkdirSync(path.join(pub, 'marca'), { recursive: true });
  for (const n of ['logo-blanco', 'logo-verde']) {
    const o = path.join(diseno, 'marca', `${n}.png`);
    if (fs.existsSync(o)) await sharp(o).resize({ width: 480, withoutEnlargement: true }).png().toFile(path.join(pub, 'marca', `${n}.png`));
  }
  for (const [nombre, lado, margen] of [['blanco-192.png', 192, 0.1], ['blanco-512.png', 512, 0.1], ['blanco-maskable-512.png', 512, 0.2], ['blanco-apple.png', 180, 0.12]]) {
    const ancho = Math.round(lado * (1 - 2 * margen));
    const marca = await sharp(logo).resize({ width: ancho, height: ancho, fit: 'inside' }).toBuffer();
    await sharp({ create: { width: lado, height: lado, channels: 4, background: '#FFFFFF' } })
      .composite([{ input: marca, gravity: 'center' }]).png().toFile(path.join(pub, 'icons', nombre));
  }
  console.log('íconos listos');
}
