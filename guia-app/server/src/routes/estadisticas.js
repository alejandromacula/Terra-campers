// Estadísticas de uso: recibe lo que mide la app (public/js/medir.js) y lo resume para el panel.
import { Router } from 'express';
import { pool, uno } from '../db.js';
import { limitar, requiereRol } from '../auth.js';
import { INTERNOS, marcarInterno, persona, visitaDe } from '../visitas.js';

const ID = /^[0-9a-f-]{32,36}$/i;
// pantalla: se vio una pantalla · sigue: volvió a la misma después de cambiar de app (suma tiempo, no una vista más).
const TIPOS = new Set(['pantalla', 'sigue', 'guardar', 'fui', 'sumar', 'compartir', 'comentar', 'buscar', 'sin_resultado', 'sin_senal', 'registro', 'guia_mail', 'guia_pdf', 'reserva', 'recorrido', 'azar', 'mapa_externo', 'instagram', 'instalar', 'recomendar']);
const PANTALLAS = new Set(['explorar', 'recomendar', 'lugar', 'viaje', 'reservar', 'perfil', 'guia', 'datos', '']);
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
eventos.post('/', limitar(5000, 15), envolver(async (req, res) => {
  res.status(204).end(); // nunca frena a quien usa la app
  const { visitante, origen, instalada, eventos: lista } = req.body || {};
  const ua = req.get('user-agent') || '';
  if (!ID.test(visitante) || !Array.isArray(lista) || !lista.length) return;
  if (/bot|crawl|spider|preview|headless|lighthouse/i.test(ua)) return;
  const filas = lista.slice(0, 40).filter((e) => e && TIPOS.has(e.tipo) && PANTALLAS.has(e.pantalla || ''))
    .map((e) => [e.tipo, e.pantalla || '', texto(e.detalle, 60), entero(e.segundos, 3600), entero(e.scroll, 100)]);
  if (!filas.length) return;
  const aparato = /iPhone|iPad|iPod/.test(ua) ? 'iphone' : /Android/.test(ua) ? 'android' : /Windows|Macintosh|X11|CrOS/.test(ua) ? 'compu' : 'otro';
  try {
    if (['admin', 'operador'].includes(req.usuario?.rol)) await marcarInterno(visitante);
    const visita = await visitaDe(visitante, req.usuario?.id ?? null, { origen: texto(origen, 60).toLowerCase() || 'directo', aparato, instalada: instalada ? 1 : 0, segundos: filas.reduce((t, f) => t + f[3], 0) });
    await pool.query('INSERT INTO eventos (visita_id, tipo, pantalla, detalle, segundos, scroll, creado_en) VALUES ?', [filas.map((f) => [visita, ...f, new Date()])]);
  } catch (e) { console.error('estadísticas:', e.message); }
}));

// ---------- panel ----------
export const estadisticas = Router();
estadisticas.use(requiereRol('admin'), (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const num = (x) => (x === null || x === undefined ? 0 : Number(x));

// Condición de fechas, de origen si se eligió, y sin las visitas del equipo salvo que se pidan. Siempre sobre la tabla visitas con alias v.
const filtro = (desde, hasta, origen, mias) => ({ sql: `v.inicio >= ? AND v.inicio < ?${origen ? ' AND v.origen = ?' : ''}${mias ? '' : ` AND v.visitante NOT IN ${INTERNOS}`}`, p: origen ? [desde, hasta, origen] : [desde, hasta] });

// Cuentas creadas para probar desde un navegador del equipo.
const PROPIOS = `(SELECT usuario_id FROM visitas WHERE usuario_id IS NOT NULL AND visitante IN ${INTERNOS})`;
// Pedidos de guías (alias g, con su usuario u). Los parámetros son los mismos que los de filtro().
const filtroPedidos = (origen, mias) => `g.pedido_en >= ? AND g.pedido_en < ?${origen ? ' AND g.origen = ?' : ''}${mias ? '' : ` AND u.rol = 'viajero' AND (g.visitante IS NULL OR g.visitante NOT IN ${INTERNOS}) AND u.id NOT IN ${PROPIOS}`}`;
async function totales(desde, hasta, origen, mias) {
  const f = filtro(desde, hasta, origen, mias);
  const [v, e, u, r] = await Promise.all([
    uno(`SELECT COUNT(*) visitas, COUNT(DISTINCT ${persona()}) visitantes FROM visitas v WHERE ${f.sql}`, f.p),
    uno(`SELECT SUM(e.segundos) segundos, SUM(e.tipo = 'pantalla') vistas, SUM(e.tipo = 'pantalla' AND e.pantalla = 'lugar') lugares,
      SUM(e.tipo = 'guia_mail') mails, SUM(e.tipo = 'guia_pdf') pdf, SUM(e.tipo = 'registro') registros, SUM(e.tipo = 'reserva') reservas FROM eventos e JOIN visitas v ON v.id = e.visita_id WHERE ${f.sql}`, f.p),
    origen ? null : uno("SELECT COUNT(*) n FROM usuarios WHERE rol = 'viajero' AND clave_hash IS NOT NULL AND creado_en >= ? AND creado_en < ?" + (mias ? '' : ` AND id NOT IN ${PROPIOS}`), [desde, hasta]),
    origen ? null : uno('SELECT COUNT(*) n FROM reservas WHERE creado_en >= ? AND creado_en < ?' + (mias ? '' : ` AND (usuario_id IS NULL OR usuario_id NOT IN ${PROPIOS})`), [desde, hasta]),
  ]);
  const visitas = num(v.visitas);
  return {
    visitas, visitantes: num(v.visitantes), segundos: visitas ? num(e.segundos) / visitas : 0, vistas: visitas ? num(e.vistas) / visitas : 0, lugares: visitas ? num(e.lugares) / visitas : 0,
    mails: num(e.mails), pdf: num(e.pdf), registros: num(origen ? e.registros : u.n), reservas: num(origen ? e.reservas : r.n),
  };
}

// Pares "de este lugar a este otro" más repetidos. Las filas vienen en el orden en que pasaron.
function pasosEntre(l) {
  const ultimo = new Map(); const n = new Map();
  for (const { visita, detalle } of l) {
    const a = ultimo.get(visita);
    if (a && a !== detalle) n.set(`${a}>${detalle}`, (n.get(`${a}>${detalle}`) || 0) + 1);
    ultimo.set(visita, detalle);
  }
  return [...n].map(([clave, x]) => ({ clave, n: x })).sort((a, b) => b.n - a.n).slice(0, 12);
}

const DIA = 86400e3;
// Las fechas van como AAAA-MM-DD de Argentina; acá se pasan a la hora UTC en que empieza ese día.
const inicioDe = (f) => new Date(Date.parse(`${f}T00:00:00Z`) + HORA_AR * 3600e3);
const fechaDe = (d) => new Date(d.getTime() - HORA_AR * 3600e3).toISOString().slice(0, 10);
async function periodo(q) {
  const tipo = ['dia', 'semana', 'mes', 'todo'].includes(q.periodo) ? q.periodo : 'mes';
  const hoy = fechaDe(new Date());
  let f = /^\d{4}-\d{2}-\d{2}$/.test(q.fecha || '') && !Number.isNaN(Date.parse(q.fecha)) ? q.fecha : hoy;
  if (f > hoy) f = hoy;
  const x = new Date(`${f}T00:00:00Z`);
  const mas = (n) => new Date(x.getTime() + n * DIA).toISOString().slice(0, 10);
  let a; let b; let previo;
  if (tipo === 'dia') { a = f; b = mas(1); previo = mas(-1); }
  if (tipo === 'semana') { const d = (x.getUTCDay() + 6) % 7; a = mas(-d); b = mas(7 - d); previo = mas(-d - 7); }
  if (tipo === 'mes') { const m = (n) => new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + n, 1)).toISOString().slice(0, 10); a = m(0); b = m(1); previo = m(-1); }
  if (tipo === 'todo') { const v = await uno('SELECT MIN(i) i FROM (SELECT MIN(inicio) i FROM visitas UNION ALL SELECT MIN(pedido_en) FROM pedidos_guia) t'); a = v.i ? fechaDe(new Date(v.i)) : hoy; b = fechaDe(new Date(Date.now() + DIA)); }
  const desde = inicioDe(a); const hasta = inicioDe(b);
  let antes = null;
  if (previo) {
    // Si el período todavía no terminó, se compara con la misma cantidad de tiempo del anterior.
    const va = Math.min(Date.now(), hasta.getTime()) - desde.getTime();
    antes = [inicioDe(previo), Date.now() < hasta.getTime() ? new Date(Math.min(inicioDe(previo).getTime() + va, desde.getTime())) : desde];
  }
  return { tipo, desde, hasta, antes, fecha: f, primero: a, ultimo: fechaDe(new Date(hasta.getTime() - 1)), hoy, en_curso: Date.now() < hasta.getTime() };
}

estadisticas.get('/', envolver(async (req, res) => {
  // El navegador desde el que se mira el panel es del equipo.
  if (ID.test(req.query.yo || '')) await marcarInterno(req.query.yo);
  const mias = req.query.mias === '1';
  const { desde, hasta, antes: previo, ...per } = await periodo(req.query);
  const origen = texto(req.query.origen, 60).toLowerCase();
  const f = filtro(desde, hasta, origen, mias);
  const p = f.p;
  const filas = async (sql, params = p) => (await pool.query(sql, params))[0].map((x) => Object.fromEntries(Object.entries(x).map(([k, y]) => [k, typeof y === 'string' && /^-?\d+(\.\d+)?$/.test(y) && !['clave', 'nombre', 'email'].includes(k) ? Number(y) : y])));
  const DE = `FROM eventos e JOIN visitas v ON v.id = e.visita_id WHERE ${f.sql}`;
  const local = `DATE_SUB(v.inicio, INTERVAL ${HORA_AR} HOUR)`;
  const [ahora, antes, porDia, nuevos, embudo, lugares, seguidos, pantallas, salidas, origenes, aparatos, horas, guias, busquedas, vacias, recorrido, visitas, todosOrigenes, enlaces, mails] = await Promise.all([
    totales(desde, hasta, origen, mias), previo ? totales(previo[0], previo[1], origen, mias) : null,
    filas(`SELECT DATE_FORMAT(${local}, '${per.tipo === 'dia' ? '%H' : '%Y-%m-%d'}') clave, COUNT(*) visitas FROM visitas v WHERE ${f.sql} GROUP BY clave ORDER BY clave`),
    uno(`SELECT COUNT(*) total, SUM(primera >= ?) nuevos, SUM(n > 1) vuelven FROM (SELECT ${persona('x')} quien, MIN(x.inicio) primera, SUM(x.inicio >= ? AND x.inicio < ?) n FROM visitas x
      WHERE ${persona('x')} IN (SELECT ${persona()} FROM visitas v WHERE ${f.sql}) GROUP BY quien) t`, [desde, desde, hasta, ...p]),
    uno(`SELECT COUNT(DISTINCT ${persona()}) entraron, COUNT(DISTINCT IF(e.pantalla = 'lugar' AND e.tipo = 'pantalla', ${persona()}, NULL)) lugar,
      COUNT(DISTINCT IF(e.pantalla = 'lugar' AND e.scroll >= 50, ${persona()}, NULL)) leyeron, COUNT(DISTINCT IF(e.tipo IN ('guardar','fui','sumar','sin_senal','comentar'), ${persona()}, NULL)) hicieron,
      COUNT(DISTINCT IF(e.tipo = 'registro', ${persona()}, NULL)) registro, COUNT(DISTINCT IF(e.pantalla = 'reservar', ${persona()}, NULL)) reservar, COUNT(DISTINCT IF(e.tipo = 'reserva', ${persona()}, NULL)) pidieron ${DE}`, p),
    filas(`SELECT e.detalle clave, SUM(e.tipo = 'pantalla') vistas, COUNT(DISTINCT ${persona()}) visitantes, SUM(e.segundos) / NULLIF(SUM(e.tipo = 'pantalla'), 0) segundos,
      AVG(IF(e.tipo = 'pantalla', e.scroll, NULL)) scroll ${DE} AND e.pantalla = 'lugar' AND e.tipo IN ('pantalla','sigue') GROUP BY e.detalle ORDER BY vistas DESC, segundos DESC LIMIT 154`),
    // Desde qué lugar pasan a cuál, dentro de la misma visita.
    // Se cuenta acá y no en la consulta: el servidor usa MySQL 5.7, que no tiene funciones de ventana (LAG).
    pool.query(`SELECT e.visita_id visita, e.detalle ${DE} AND e.tipo = 'pantalla' AND e.pantalla = 'lugar' ORDER BY e.id DESC LIMIT 50000`, p).then(([l]) => pasosEntre(l.reverse())),
    filas(`SELECT e.pantalla clave, SUM(e.tipo = 'pantalla') vistas, SUM(e.segundos) / NULLIF(SUM(e.tipo = 'pantalla'), 0) segundos, AVG(IF(e.tipo = 'pantalla', e.scroll, NULL)) scroll ${DE} AND e.tipo IN ('pantalla','sigue') GROUP BY e.pantalla ORDER BY vistas DESC`),
    filas(`SELECT e.pantalla clave, COUNT(*) n FROM eventos e JOIN (SELECT MAX(e.id) id ${DE} AND e.tipo = 'pantalla' GROUP BY e.visita_id) u ON u.id = e.id GROUP BY e.pantalla ORDER BY n DESC`),
    filas(`SELECT v.origen clave, COUNT(*) visitas, COUNT(DISTINCT ${persona()}) visitantes, AVG(COALESCE(t.s, 0)) segundos, COALESCE(SUM(t.m), 0) mails, COALESCE(SUM(t.r), 0) registros, COALESCE(SUM(t.p), 0) reservas FROM visitas v
      LEFT JOIN (SELECT e.visita_id, SUM(e.segundos) s, MAX(e.tipo = 'guia_mail') m, MAX(e.tipo = 'registro') r, MAX(e.tipo = 'reserva') p ${DE} GROUP BY e.visita_id) t ON t.visita_id = v.id
      WHERE ${f.sql} GROUP BY v.origen ORDER BY visitas DESC LIMIT 25`, [...p, ...p]),
    filas(`SELECT v.dispositivo clave, COUNT(*) n, SUM(v.instalada) instaladas FROM visitas v WHERE ${f.sql} GROUP BY v.dispositivo ORDER BY n DESC`),
    filas(`SELECT WEEKDAY(${local}) dia, HOUR(${local}) hora, COUNT(*) n FROM visitas v WHERE ${f.sql} GROUP BY dia, hora`),
    filas(`SELECT e.detalle clave, COUNT(DISTINCT IF(e.tipo = 'pantalla', ${persona()}, NULL)) vieron, SUM(e.tipo = 'guia_mail') mails, SUM(e.tipo = 'guia_pdf') pdf ${DE} AND e.pantalla = 'guia' AND e.detalle <> '' GROUP BY e.detalle ORDER BY vieron DESC`),
    filas(`SELECT LOWER(e.detalle) clave, COUNT(*) n ${DE} AND e.tipo = 'buscar' GROUP BY LOWER(e.detalle) ORDER BY n DESC LIMIT 15`),
    filas(`SELECT LOWER(e.detalle) clave, COUNT(*) n ${DE} AND e.tipo = 'sin_resultado' GROUP BY LOWER(e.detalle) ORDER BY n DESC LIMIT 15`),
    filas(`SELECT e.detalle clave, COUNT(DISTINCT ${persona()}) n ${DE} AND e.tipo = 'recorrido' GROUP BY e.detalle`),
    filas(`SELECT v.id, v.origen, v.dispositivo, v.instalada, v.inicio, u.id usuario, TRIM(CONCAT(u.nombre, ' ', u.apellido)) nombre, u.email, COALESCE(t.segundos, 0) segundos, COALESCE(t.vistas, 0) vistas, COALESCE(t.lugares, 0) lugares, COALESCE(t.acciones, 0) acciones,
      (SELECT COUNT(*) FROM visitas z WHERE (z.usuario_id = v.usuario_id OR (v.usuario_id IS NULL AND z.usuario_id IS NULL AND z.visitante = v.visitante)) AND z.inicio <= v.inicio) numero FROM (SELECT * FROM visitas v WHERE ${f.sql} ORDER BY v.inicio DESC LIMIT 60) v LEFT JOIN usuarios u ON u.id = v.usuario_id
      LEFT JOIN LATERAL_T t ON t.visita_id = v.id ORDER BY v.inicio DESC`.replace('LATERAL_T', `(SELECT e.visita_id, SUM(e.segundos) segundos, SUM(e.tipo = 'pantalla') vistas, SUM(e.tipo = 'pantalla' AND e.pantalla = 'lugar') lugares, SUM(e.tipo NOT IN ('pantalla','sigue','recorrido')) acciones ${DE} GROUP BY e.visita_id)`), [...p, ...p]),
    filas('SELECT v.origen clave, COUNT(*) n FROM visitas v GROUP BY v.origen ORDER BY n DESC LIMIT 60', []),
    filas('SELECT codigo clave, nombre FROM enlaces', []),
    filas(`SELECT g.id, u.email, g.guia, g.origen, g.mail_enviado, g.pedido_en, g.confirmado_en, TIMESTAMPDIFF(SECOND, g.pedido_en, g.confirmado_en) tardo FROM pedidos_guia g JOIN usuarios u ON u.id = g.usuario_id
      WHERE ${filtroPedidos(origen, mias)} ORDER BY g.pedido_en DESC LIMIT 2000`),
  ]);
  const [marcas] = await pool.query(`SELECT e.detalle clave, SUM(e.tipo = 'guardar') guardados, SUM(e.tipo = 'sumar') sumados, SUM(e.tipo = 'fui') fueron ${DE} AND e.tipo IN ('guardar','sumar','fui') GROUP BY e.detalle`, p);
  const m = Object.fromEntries(marcas.map((x) => [x.clave, x]));
  // Horas o días sin visitas también cuentan: van en cero. No se muestran los que todavía no llegaron.
  const mapa = Object.fromEntries(porDia.map((x) => [x.clave, x.visitas]));
  const fin = Math.min(hasta.getTime(), Date.now());
  const serie = per.tipo === 'dia'
    ? Array.from({ length: Math.ceil((fin - desde.getTime()) / 3600e3) }, (_, i) => ({ dia: String(i).padStart(2, '0'), visitas: mapa[String(i).padStart(2, '0')] || 0 }))
    : Array.from({ length: Math.ceil((fin - desde.getTime()) / DIA) }, (_, i) => { const k = fechaDe(new Date(desde.getTime() + i * DIA)); return { dia: k, visitas: mapa[k] || 0 }; });
  // Confirmación de mails: mitad de la gente tarda menos que "mitad".
  const conf = mails.filter((x) => x.confirmado_en).map((x) => x.tardo).sort((a, b) => a - b);
  const confirmacion = { pedidos: mails.length, enviados: mails.filter((x) => x.mail_enviado).length, confirmados: conf.length, mitad: conf.length ? conf[Math.floor((conf.length - 1) / 2)] : null };
  const numeros = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, num(x)]));
  res.json({
    periodo: per, origen, mias, nombres: Object.fromEntries(enlaces.map((x) => [`g:${x.clave}`, x.nombre])), todos_origenes: todosOrigenes, confirmacion, mails: mails.slice(0, 100), ahora, antes, serie, gente: numeros(nuevos), embudo: numeros(embudo), seguidos, pantallas, salidas, origenes, aparatos, horas, guias, busquedas, vacias, recorrido, visitas,
    lugares: lugares.map((x) => ({ ...x, guardados: num(m[x.clave]?.guardados), sumados: num(m[x.clave]?.sumados), fueron: num(m[x.clave]?.fueron) })),
  });
}));

// Quiénes descargaron guías: una fila por persona, con buscador, filtro, orden y páginas.
const POR_PAGINA = 20;
const ORDEN = { nombre: "u.nombre = '', u.nombre", apellido: "u.apellido = '', u.apellido", email: 'u.email', cuantas: 'cuantas', ultima: 'ultima' };
estadisticas.get('/descargas', envolver(async (req, res) => {
  const { desde, hasta } = await periodo(req.query);
  const origen = texto(req.query.origen, 60).toLowerCase();
  const mias = req.query.mias === '1';
  const buscar = texto(req.query.buscar, 80);
  const guia = texto(req.query.guia, 30); // una guía, o "+" para quienes tienen más de una
  const p = filtro(desde, hasta, origen, mias).p;
  const DE = `FROM pedidos_guia g JOIN usuarios u ON u.id = g.usuario_id WHERE ${filtroPedidos(origen, mias)}`;
  const partes = [...p]; let donde = ''; let teniendo = '';
  if (buscar) { donde = " AND CONCAT(u.nombre, ' ', u.apellido, ' ', u.email) LIKE ?"; partes.push(`%${buscar.replace(/[\\%_]/g, '\\$&')}%`); }
  if (guia === '+') teniendo = 'HAVING cuantas > 1';
  else if (guia) { teniendo = 'HAVING SUM(g.guia = ?) > 0'; partes.push(guia); }
  const grupo = `SELECT u.id, u.nombre, u.apellido, u.email, MAX(g.pedido_en) ultima, COUNT(DISTINCT g.guia) cuantas ${DE}${donde} GROUP BY u.id, u.nombre, u.apellido, u.email ${teniendo}`;
  const { n } = await uno(`SELECT COUNT(*) n FROM (${grupo}) t`, partes);
  const paginas = Math.max(1, Math.ceil(num(n) / POR_PAGINA));
  const pagina = Math.min(paginas, Math.max(1, entero(req.query.pagina, 1e6)));
  const orden = Object.hasOwn(ORDEN, req.query.orden) ? req.query.orden : 'ultima';
  const sentido = req.query.sentido === 'asc' ? 'ASC' : 'DESC';
  const [l] = await pool.query(`${grupo} ORDER BY ${ORDEN[orden]} ${sentido}, u.id DESC LIMIT ? OFFSET ?`, [...partes, POR_PAGINA, (pagina - 1) * POR_PAGINA]);
  // Las guías de cada persona de esta página. Los pedidos sin link propio son de antes de que se contaran las descargas.
  const [g] = l.length ? await pool.query(`SELECT u.id, g.guia, SUM(g.bajadas_web + g.bajadas_mail) bajadas, SUM(g.baja_hash IS NULL) viejos ${DE} AND u.id IN (?) GROUP BY u.id, g.guia ORDER BY MIN(g.pedido_en)`, [...p, l.map((x) => x.id)]) : [[]];
  const [t] = await pool.query(`SELECT g.guia, COUNT(DISTINCT u.id) n ${DE} GROUP BY g.guia ORDER BY n DESC`, p);
  res.json({
    total: num(n), pagina, paginas, orden, sentido: sentido.toLowerCase(), por_guia: t.map((x) => ({ guia: x.guia, n: num(x.n) })),
    personas: l.map((x) => ({ nombre: x.nombre || '', apellido: x.apellido || '', email: x.email, ultima: x.ultima, guias: g.filter((y) => y.id === x.id).map((y) => ({ guia: y.guia, bajo: num(y.bajadas) > 0 || num(y.viejos) > 0 })) })),
  });
}));

// El paso a paso de una visita.
estadisticas.get('/visita/:id', envolver(async (req, res) => {
  const [e] = await pool.query('SELECT tipo, pantalla, detalle, segundos, scroll, creado_en FROM eventos WHERE visita_id = ? ORDER BY id LIMIT 300', [String(req.params.id)]);
  // Las otras visitas de la misma persona, para seguir su recorrido en el tiempo.
  const [otras] = await pool.query(`SELECT v.inicio, v.dispositivo, v.origen, COALESCE(SUM(e.segundos), 0) segundos, COALESCE(SUM(e.tipo = 'pantalla' AND e.pantalla = 'lugar'), 0) lugares
    FROM visitas y JOIN visitas v ON v.id <> y.id AND (v.usuario_id = y.usuario_id OR (y.usuario_id IS NULL AND v.usuario_id IS NULL AND v.visitante = y.visitante))
    LEFT JOIN eventos e ON e.visita_id = v.id WHERE y.id = ? GROUP BY v.id, v.inicio, v.dispositivo, v.origen ORDER BY v.inicio DESC LIMIT 20`, [String(req.params.id)]);
  res.json({ eventos: e, otras: otras.map((x) => ({ ...x, segundos: num(x.segundos), lugares: num(x.lugares) })) });
}));
