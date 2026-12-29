// Estadísticas de uso: recibe lo que mide la app (public/js/medir.js) y lo resume para el panel.
import { Router } from 'express';
import { pool, uno } from '../db.js';
import { limitar, requiereRol } from '../auth.js';

const ID = /^[0-9a-f-]{32,36}$/i;
// pantalla: se vio una pantalla · sigue: volvió a la misma después de cambiar de app (suma tiempo, no una vista más).
const TIPOS = new Set(['pantalla', 'sigue', 'guardar', 'fui', 'sumar', 'compartir', 'buscar', 'sin_resultado', 'sin_senal', 'registro', 'guia_mail', 'guia_pdf', 'reserva', 'recorrido', 'azar', 'mapa_externo', 'instagram']);
const PANTALLAS = new Set(['explorar', 'lugar', 'viaje', 'reservar', 'perfil', 'guia', 'datos', '']);
const MESES_GUARDADOS = 24;
const HORA_AR = 3; // Argentina no cambia la hora: siempre UTC-3
const texto = (x, n) => String(x ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const entero = (x, max) => Math.max(0, Math.min(max, Math.round(Number(x) || 0)));
const envolver = (f) => (req, res, next) => Promise.resolve(f(req, res)).catch(next);

export function borrarViejos() {
  pool.query('DELETE FROM visitas WHERE inicio < UTC_TIMESTAMP() - INTERVAL ? MONTH', [MESES_GUARDADOS]).catch((e) => console.error('estadísticas:', e.message));
}

// ---------- lo que manda la app ----------
export const eventos = Router();
eventos.post('/', limitar(600, 15), envolver(async (req, res) => {
  res.status(204).end(); // nunca frena a quien usa la app
  const { visitante, sesion, origen, instalada, eventos: lista } = req.body || {};
  const ua = req.get('user-agent') || '';
  if (!ID.test(visitante) || !ID.test(sesion) || !Array.isArray(lista) || !lista.length) return;
  if (/bot|crawl|spider|preview|headless|lighthouse/i.test(ua)) return;
  if (['admin', 'operador'].includes(req.usuario?.rol)) return;
  const filas = lista.slice(0, 40).filter((e) => e && TIPOS.has(e.tipo) && PANTALLAS.has(e.pantalla || ''))
    .map((e) => [sesion, e.tipo, e.pantalla || '', texto(e.detalle, 60), entero(e.segundos, 3600), entero(e.scroll, 100)]);
  if (!filas.length) return;
  const aparato = /iPhone|iPad|iPod/.test(ua) ? 'iphone' : /Android/.test(ua) ? 'android' : /Windows|Macintosh|X11|CrOS/.test(ua) ? 'compu' : 'otro';
  try {
    await pool.query(`INSERT INTO visitas (id, visitante, usuario_id, origen, dispositivo, instalada, inicio, fin)
      VALUES (?,?,?,?,?,?, UTC_TIMESTAMP(), UTC_TIMESTAMP())
      ON DUPLICATE KEY UPDATE fin = UTC_TIMESTAMP(), usuario_id = COALESCE(VALUES(usuario_id), usuario_id)`,
    [sesion, visitante, req.usuario?.id ?? null, texto(origen, 60).toLowerCase() || 'directo', aparato, instalada ? 1 : 0]);
    await pool.query('INSERT INTO eventos (visita_id, tipo, pantalla, detalle, segundos, scroll, creado_en) VALUES ?', [filas.map((f) => [...f, new Date()])]);
  } catch (e) { console.error('estadísticas:', e.message); }
}));

// ---------- panel ----------
export const estadisticas = Router();
estadisticas.use(requiereRol('admin'), (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const VISTAS = "tipo IN ('pantalla','sigue')";
const num = (x) => (x === null || x === undefined ? 0 : Number(x));

async function totales(desde, hasta) {
  const p = [desde, hasta];
  const [v, e, u, r] = await Promise.all([
    uno(`SELECT COUNT(*) visitas, COUNT(DISTINCT visitante) visitantes FROM visitas WHERE inicio >= ? AND inicio < ?`, p),
    uno(`SELECT SUM(e.segundos) segundos, SUM(e.tipo = 'pantalla') vistas, SUM(e.tipo = 'pantalla' AND e.pantalla = 'lugar') lugares,
      SUM(e.tipo = 'guia_mail') mails, SUM(e.tipo = 'guia_pdf') pdf FROM eventos e JOIN visitas v ON v.id = e.visita_id WHERE v.inicio >= ? AND v.inicio < ?`, p),
    uno("SELECT COUNT(*) n FROM usuarios WHERE rol = 'viajero' AND clave_hash IS NOT NULL AND creado_en >= ? AND creado_en < ?", p),
    uno('SELECT COUNT(*) n FROM reservas WHERE creado_en >= ? AND creado_en < ?', p),
  ]);
  const visitas = num(v.visitas);
  return {
    visitas, visitantes: num(v.visitantes), segundos: visitas ? num(e.segundos) / visitas : 0, vistas: visitas ? num(e.vistas) / visitas : 0, lugares: visitas ? num(e.lugares) / visitas : 0,
    mails: num(e.mails), pdf: num(e.pdf), registros: num(u.n), reservas: num(r.n),
  };
}

estadisticas.get('/', envolver(async (req, res) => {
  const dias = [1, 7, 30, 90, 365].includes(Number(req.query.dias)) ? Number(req.query.dias) : 30;
  // Días completos de Argentina, incluido hoy.
  const hoy = new Date(Date.now() - HORA_AR * 3600e3); hoy.setUTCHours(HORA_AR, 0, 0, 0);
  const desde = new Date(hoy.getTime() - (dias - 1) * 86400e3); const hasta = new Date(hoy.getTime() + 86400e3);
  const p = [desde, hasta];
  const filas = async (sql, params = p) => (await pool.query(sql, params))[0].map((f) => Object.fromEntries(Object.entries(f).map(([k, x]) => [k, typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x) && k !== 'clave' ? Number(x) : x])));
  const DE = 'FROM eventos e JOIN visitas v ON v.id = e.visita_id WHERE v.inicio >= ? AND v.inicio < ?';
  const local = `DATE_SUB(v.inicio, INTERVAL ${HORA_AR} HOUR)`;
  const [ahora, antes, porDia, nuevos, embudo, lugares, seguidos, pantallas, salidas, origenes, aparatos, horas, guias, busquedas, vacias, recorrido, visitas] = await Promise.all([
    totales(desde, hasta), totales(new Date(desde.getTime() - dias * 86400e3), desde),
    filas(`SELECT DATE_FORMAT(${local}, '%Y-%m-%d') clave, COUNT(*) visitas, COUNT(DISTINCT visitante) visitantes FROM visitas v WHERE v.inicio >= ? AND v.inicio < ? GROUP BY clave ORDER BY clave`),
    uno(`SELECT COUNT(*) total, SUM(primera >= ?) nuevos, SUM(n > 1) vuelven FROM (SELECT x.visitante, MIN(x.inicio) primera, SUM(x.inicio >= ? AND x.inicio < ?) n FROM visitas x
      WHERE x.visitante IN (SELECT visitante FROM visitas WHERE inicio >= ? AND inicio < ?) GROUP BY x.visitante) t`, [desde, desde, hasta, desde, hasta]),
    uno(`SELECT COUNT(DISTINCT v.visitante) entraron, COUNT(DISTINCT IF(e.pantalla = 'lugar' AND e.tipo = 'pantalla', v.visitante, NULL)) lugar,
      COUNT(DISTINCT IF(e.pantalla = 'lugar' AND e.scroll >= 50, v.visitante, NULL)) leyeron, COUNT(DISTINCT IF(e.tipo IN ('guardar','fui','sumar','sin_senal'), v.visitante, NULL)) hicieron,
      COUNT(DISTINCT IF(e.tipo = 'registro', v.visitante, NULL)) registro, COUNT(DISTINCT IF(e.pantalla = 'reservar', v.visitante, NULL)) reservar, COUNT(DISTINCT IF(e.tipo = 'reserva', v.visitante, NULL)) pidieron ${DE}`, p),
    filas(`SELECT e.detalle clave, SUM(e.tipo = 'pantalla') vistas, COUNT(DISTINCT v.visitante) visitantes, SUM(e.segundos) / NULLIF(SUM(e.tipo = 'pantalla'), 0) segundos,
      AVG(IF(e.tipo = 'pantalla', e.scroll, NULL)) scroll ${DE} AND e.pantalla = 'lugar' AND ${VISTAS.replace('tipo', 'e.tipo')} GROUP BY e.detalle ORDER BY vistas DESC, segundos DESC LIMIT 154`),
    // Desde qué lugar pasan a cuál, dentro de la misma visita.
    filas(`SELECT CONCAT(a, '>', b) clave, COUNT(*) n FROM (SELECT e.detalle b, LAG(e.detalle) OVER (PARTITION BY e.visita_id ORDER BY e.id) a ${DE} AND e.tipo = 'pantalla' AND e.pantalla = 'lugar') t
      WHERE a IS NOT NULL AND a <> b GROUP BY a, b ORDER BY n DESC LIMIT 12`),
    filas(`SELECT e.pantalla clave, SUM(e.tipo = 'pantalla') vistas, SUM(e.segundos) / NULLIF(SUM(e.tipo = 'pantalla'), 0) segundos, AVG(IF(e.tipo = 'pantalla', e.scroll, NULL)) scroll ${DE} AND e.tipo IN ('pantalla','sigue') GROUP BY e.pantalla ORDER BY vistas DESC`),
    filas(`SELECT e.pantalla clave, COUNT(*) n FROM eventos e JOIN (SELECT MAX(e.id) id ${DE} AND e.tipo = 'pantalla' GROUP BY e.visita_id) u ON u.id = e.id GROUP BY e.pantalla ORDER BY n DESC`),
    filas(`SELECT v.origen clave, COUNT(*) visitas, COUNT(DISTINCT v.visitante) visitantes, AVG(COALESCE(t.s, 0)) segundos, COALESCE(SUM(t.r), 0) registros, COALESCE(SUM(t.p), 0) reservas FROM visitas v
      LEFT JOIN (SELECT visita_id, SUM(segundos) s, MAX(tipo = 'registro') r, MAX(tipo = 'reserva') p FROM eventos GROUP BY visita_id) t ON t.visita_id = v.id
      WHERE v.inicio >= ? AND v.inicio < ? GROUP BY v.origen ORDER BY visitas DESC LIMIT 15`),
    filas('SELECT v.dispositivo clave, COUNT(*) n, SUM(v.instalada) instaladas FROM visitas v WHERE v.inicio >= ? AND v.inicio < ? GROUP BY v.dispositivo ORDER BY n DESC'),
    filas(`SELECT WEEKDAY(${local}) dia, HOUR(${local}) hora, COUNT(*) n FROM visitas v WHERE v.inicio >= ? AND v.inicio < ? GROUP BY dia, hora`),
    filas(`SELECT e.detalle clave, COUNT(DISTINCT IF(e.tipo = 'pantalla', v.visitante, NULL)) vieron, SUM(e.tipo = 'guia_mail') mails, SUM(e.tipo = 'guia_pdf') pdf ${DE} AND e.pantalla = 'guia' AND e.detalle <> '' GROUP BY e.detalle ORDER BY vieron DESC`),
    filas(`SELECT LOWER(e.detalle) clave, COUNT(*) n ${DE} AND e.tipo = 'buscar' GROUP BY LOWER(e.detalle) ORDER BY n DESC LIMIT 15`),
    filas(`SELECT LOWER(e.detalle) clave, COUNT(*) n ${DE} AND e.tipo = 'sin_resultado' GROUP BY LOWER(e.detalle) ORDER BY n DESC LIMIT 15`),
    filas(`SELECT e.detalle clave, COUNT(DISTINCT v.visitante) n ${DE} AND e.tipo = 'recorrido' GROUP BY e.detalle`),
    filas(`SELECT v.id, v.origen, v.dispositivo, v.instalada, v.inicio, u.id usuario, TRIM(CONCAT(u.nombre, ' ', u.apellido)) nombre, u.email, COALESCE(t.segundos, 0) segundos, COALESCE(t.vistas, 0) vistas, COALESCE(t.lugares, 0) lugares, COALESCE(t.acciones, 0) acciones,
      (SELECT COUNT(*) FROM visitas z WHERE z.visitante = v.visitante AND z.inicio <= v.inicio) numero FROM visitas v LEFT JOIN usuarios u ON u.id = v.usuario_id
      LEFT JOIN (SELECT visita_id, SUM(segundos) segundos, SUM(tipo = 'pantalla') vistas, SUM(tipo = 'pantalla' AND pantalla = 'lugar') lugares, SUM(tipo NOT IN ('pantalla','sigue','recorrido')) acciones FROM eventos GROUP BY visita_id) t ON t.visita_id = v.id
      WHERE v.inicio >= ? AND v.inicio < ? ORDER BY v.inicio DESC LIMIT 60`),
  ]);
  const [marcas] = await pool.query(`SELECT e.detalle clave, SUM(e.tipo = 'guardar') guardados, SUM(e.tipo = 'sumar') sumados, SUM(e.tipo = 'fui') fueron ${DE} AND e.tipo IN ('guardar','sumar','fui') GROUP BY e.detalle`, p);
  const m = Object.fromEntries(marcas.map((x) => [x.clave, x]));
  // Días sin visitas también cuentan: van en cero.
  const mapa = Object.fromEntries(porDia.map((x) => [x.clave, x]));
  const serie = Array.from({ length: dias }, (_, i) => { const k = new Date(desde.getTime() + i * 86400e3 - HORA_AR * 3600e3).toISOString().slice(0, 10); return { dia: k, visitas: mapa[k]?.visitas || 0, visitantes: mapa[k]?.visitantes || 0 }; });
  const numeros = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, num(x)]));
  res.json({
    dias, ahora, antes, serie, gente: numeros(nuevos), embudo: numeros(embudo), seguidos, pantallas, salidas, origenes, aparatos, horas, guias, busquedas, vacias, recorrido, visitas,
    lugares: lugares.map((x) => ({ ...x, guardados: num(m[x.clave]?.guardados), sumados: num(m[x.clave]?.sumados), fueron: num(m[x.clave]?.fueron) })),
  });
}));

// El paso a paso de una visita.
estadisticas.get('/visita/:id', envolver(async (req, res) => {
  const [e] = await pool.query('SELECT tipo, pantalla, detalle, segundos, scroll, creado_en FROM eventos WHERE visita_id = ? ORDER BY id LIMIT 300', [String(req.params.id)]);
  res.json({ eventos: e });
}));
