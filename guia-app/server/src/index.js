import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { migrar } from './db.js';
import { cargarUsuario, requiereSesion, prepararAdmins } from './auth.js';
import { cargarInicial } from './inicial.js';
import { ErrorDatos } from './contrato-datos.js';
import rutasAuth from './routes/auth.js';
import rutasItinerarios from './routes/itinerarios.js';
import rutasAdmin from './routes/admin.js';
import { panel as rutasAlquiler, publicas as rutasFirma, pedidos as rutasPedidos } from './routes/alquileres.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const app = express();
app.set('trust proxy', 1); // detrás de un proxy inverso (nginx, Traefik, Caddy)
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  });
  next();
});
// Las firmas viajan como imagen: solo esas rutas aceptan pedidos más grandes.
app.use(['/api/firma', '/api/alquileres'], express.json({ limit: '1mb' }));
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());
app.use(cargarUsuario);

app.get('/api/salud', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', rutasAuth);
app.use('/api/itinerarios', rutasItinerarios);
app.use('/api/admin', rutasAdmin);
app.use('/api/alquileres', rutasAlquiler);
app.use('/api/firma', rutasFirma);
app.use('/api/pedidos', rutasPedidos);

// El contenido de la guía solo para cuentas confirmadas: es lo que se da a cambio del mail.
app.get('/data/guia.json', requiereSesion, (_req, res) => {
  res.set('Cache-Control', 'private, no-cache');
  res.sendFile(path.join(raiz, 'data', 'guia.json'));
});

app.use('/img', express.static(path.join(raiz, 'img'), { maxAge: '30d', immutable: true }));
app.use(express.static(raiz, {
  setHeaders(res, archivo) {
    if (archivo.endsWith('sw.js') || archivo.endsWith('.html') || archivo.endsWith('.webmanifest')) res.set('Cache-Control', 'no-cache');
  },
}));
app.use('/api', (_req, res) => res.status(404).json({ error: 'No existe.' }));
app.get('*', (_req, res) => res.sendFile(path.join(raiz, 'index.html')));

app.use((err, _req, res, _next) => {
  if (err instanceof ErrorDatos) return res.status(err.estado).json({ error: err.message });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'El archivo o la firma es demasiado grande.' });
  console.error(err);
  res.status(500).json({ error: 'Algo salió mal. Probá de nuevo en un rato.' });
});

if (!fs.existsSync(path.join(raiz, 'data', 'guia.json'))) {
  console.warn('Falta public/data/guia.json: corré scripts/armar-datos.mjs (el Dockerfile lo hace solo).');
}
await migrar();
await cargarInicial();
await prepararAdmins();
app.listen(config.port, () => console.log(`Guía de Ruta en ${config.baseUrl} (puerto ${config.port})`));
