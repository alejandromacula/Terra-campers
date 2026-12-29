import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { calcularVersion } from './version.js';
import { migrar } from './db.js';
import { ordenarVisitas } from './visitas.js';
import { cargarUsuario, prepararAdmins } from './auth.js';
import { cargarInicial } from './inicial.js';
import { ErrorDatos } from './contrato-datos.js';
import rutasAuth from './routes/auth.js';
import rutasGuias from './routes/guias.js';
import rutasItinerarios from './routes/itinerarios.js';
import rutasMarcas from './routes/marcas.js';
import rutasComentarios, { limpiarFotos } from './routes/comentarios.js';
import rutasEnlaces from './routes/enlaces.js';
import { eventos as rutasEventos, estadisticas as rutasEstadisticas, borrarViejos } from './routes/estadisticas.js';
import rutasAdmin from './routes/admin.js';
import { panel as rutasAlquiler, publicas as rutasDatos, pedidos as rutasPedidos } from './routes/alquileres.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const app = express();
const version = calcularVersion(raiz);
// Archivos que llevan la versión escrita adentro.
const conVersion = (archivo, tipo) => {
  const t = fs.readFileSync(path.join(raiz, archivo), 'utf8').replaceAll('__VERSION__', version);
  return (_req, res) => { res.set('Cache-Control', 'no-cache'); res.type(tipo).send(t); };
};
const inicio = conVersion('index.html', 'html');
app.set('trust proxy', 1); // detrás de un proxy inverso (nginx, Traefik, Caddy)
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https://wms.ign.gob.ar https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  });
  next();
});
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());
app.use(cargarUsuario);

app.get('/api/version', (_req, res) => { res.set('Cache-Control', 'no-store'); res.json({ version }); });
app.get('/api/salud', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', rutasAuth);
app.use('/api/guias', rutasGuias);
app.use('/api/itinerarios', rutasItinerarios);
app.use('/api/marcas', rutasMarcas);
app.use('/api/comentarios', rutasComentarios);
app.use('/api/enlaces', rutasEnlaces);
app.use('/api/eventos', rutasEventos);
app.use('/api/estadisticas', rutasEstadisticas);
app.use('/api/admin', rutasAdmin);
app.use('/api/alquileres', rutasAlquiler);
app.use('/api/mis-datos', rutasDatos);
app.use('/api/pedidos', rutasPedidos);

// Los lugares se ven sin cuenta.
app.get('/data/guia.json', (_req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(raiz, 'data', 'guia.json'));
});

app.use('/img', express.static(path.join(raiz, 'img'), { maxAge: '30d', immutable: true }));
app.get(['/', '/index.html'], inicio);
app.get('/sw.js', conVersion('sw.js', 'js'));
app.use(express.static(raiz, {
  setHeaders(res, archivo) {
    if (archivo.endsWith('sw.js') || archivo.endsWith('.html') || archivo.endsWith('.webmanifest')) res.set('Cache-Control', 'no-cache');
  },
}));
app.use('/api', (_req, res) => res.status(404).json({ error: 'No existe.' }));
app.get('*', inicio);

app.use((err, _req, res, _next) => {
  if (err instanceof ErrorDatos) return res.status(err.estado).json({ error: err.message });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Es demasiado texto.' });
  console.error(err);
  res.status(500).json({ error: 'Algo salió mal. Probá de nuevo en un rato.' });
});

if (!fs.existsSync(path.join(raiz, 'data', 'guia.json'))) {
  console.warn('Falta public/data/guia.json: corré scripts/armar-datos.mjs (el Dockerfile lo hace solo).');
}
await migrar();
await cargarInicial();
await prepararAdmins();
await ordenarVisitas().catch((e) => console.error('estadísticas:', e.message));
borrarViejos(); limpiarFotos();
setInterval(() => { borrarViejos(); limpiarFotos(); }, 86400e3).unref();
app.listen(config.port, () => console.log(`Terra Campers en ${config.baseUrl} (puerto ${config.port})`));
