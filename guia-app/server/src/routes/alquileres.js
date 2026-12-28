// Alquileres: reservas, pólizas, datos del contrato, PDF y firma en pantalla.
import { Router } from 'express';
import crypto from 'node:crypto';
import { pool, uno, json } from '../db.js';
import { requiereRol, requiereSesion, limitar, sha256, aleatorio } from '../auth.js';
import { config as cfg } from '../config.js';
import { armarPdf } from '../contrato-pdf.js';
import {
  COBERTURAS, CONFIG_VACIA, ErrorDatos, calcular, esFecha, faltantes, hoyAr, limpiarConfig, limpiarInquilino, limpiarPoliza, limpiarReserva,
  limpiarReservas, RESERVAS_VACIO, sumarDias,
} from '../contrato-datos.js';

const envolver = (f) => (req, res, next) => Promise.resolve(f(req, res)).catch(next);
const numeroContrato = (f) => `TC-${f.retiro_fecha.slice(0, 4)}-${String(f.id).padStart(4, '0')}`;
const COLUMNAS = `id, usuario_id, estado, retiro_fecha, devolucion_fecha, datos, inquilino, link_expira, contrato, firmas, huella, pdf IS NOT NULL tiene_pdf, creado_en`;

async function leerConfig() {
  const f = await uno('SELECT datos FROM configuracion WHERE id = 1');
  return limpiarConfig(f ? json(f.datos) : CONFIG_VACIA);
}
async function leerReservas() {
  const f = await uno('SELECT datos FROM configuracion WHERE id = 2');
  return limpiarReservas(f ? json(f.datos) : RESERVAS_VACIO);
}
const guardarFila = (id, d) => pool.query('INSERT INTO configuracion (id, datos) VALUES (?, ?) ON DUPLICATE KEY UPDATE datos = VALUES(datos)', [id, JSON.stringify(d)]);
async function polizaPara(desde, hasta) {
  const f = await uno('SELECT id, datos FROM polizas WHERE desde <= ? AND hasta >= ? ORDER BY desde DESC, id DESC LIMIT 1', [desde, hasta]);
  return f ? { id: f.id, ...json(f.datos) } : null;
}
async function buscar(donde, valor) {
  const f = await uno(`SELECT ${COLUMNAS} FROM reservas WHERE ${donde}`, [valor]);
  if (!f) throw new ErrorDatos('No encontramos esa reserva.', 404);
  return { ...f, datos: json(f.datos), inquilino: json(f.inquilino), contrato: f.contrato && json(f.contrato), firmas: f.firmas ? JSON.parse(f.firmas) : null };
}
const firmado = (f) => ['firmada_inquilino', 'firmada'].includes(f.estado);

// Los datos con los que se arma el contrato. Una vez firmado se usa la copia guardada.
async function datosContrato(f) {
  if (f.contrato) return f.contrato;
  const [config, poliza] = await Promise.all([leerConfig(), polizaPara(f.retiro_fecha, f.devolucion_fecha)]);
  const { notas, ...reserva } = f.datos;
  return { numero: numeroContrato(f), config, poliza, reserva: { ...reserva, inquilino: f.inquilino, fecha_firma: hoyAr() } };
}
const huellaDe = (d) => crypto.createHash('sha256').update(JSON.stringify(ordenar(d))).digest('hex');
const ordenar = (v) => (Array.isArray(v) ? v.map(ordenar) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])])) : v);

function leerFirma(dato) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dato || '');
  const b = m && Buffer.from(m[1], 'base64');
  if (!b || b.length < 200 || b.length > 250e3 || b.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new ErrorDatos('Falta la firma o no se pudo leer. Firmá de nuevo.');
  return b.toString('base64');
}
const conImagen = (x) => x && { ...x, imagen: Buffer.from(x.imagen, 'base64') };
async function pdfDe(f) {
  if (f.tiene_pdf) return (await uno('SELECT pdf FROM reservas WHERE id = ?', [f.id])).pdf;
  const q = f.firmas;
  const firmas = q ? { locatario: conImagen(q.locatario), conductores: q.conductores.map(conImagen), locador: conImagen(q.locador) } : {};
  return armarPdf(await datosContrato(f), firmas, f.huella || '');
}
async function mandarPdf(res, f) {
  const pdf = await pdfDe(f);
  res.set({ 'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename="Contrato ${numeroContrato(f)}.pdf"` });
  res.send(pdf);
}
async function chocaCon(desde, hasta, id = 0, publico = false) {
  const f = await uno(`SELECT id, retiro_fecha, inquilino FROM reservas WHERE estado NOT IN ('pedida','cancelada') AND id <> ? AND retiro_fecha < ? AND devolucion_fecha > ? LIMIT 1`, [id, hasta, desde]);
  if (f && publico) throw new ErrorDatos('Esas fechas ya están ocupadas. Elegí otras.', 409);
  if (f) throw new ErrorDatos(`Esas fechas se pisan con la reserva ${numeroContrato(f)}${json(f.inquilino).nombre ? ` de ${json(f.inquilino).nombre}` : ''}.`, 409);
}
const resumen = (f) => ({
  id: f.id, numero: numeroContrato(f), estado: f.estado, retiro_fecha: f.retiro_fecha, devolucion_fecha: f.devolucion_fecha, inquilino: f.inquilino, datos: f.datos,
  link_vigente: !!(f.link_expira && f.link_expira > new Date()), firmas: f.firmas && { locatario: f.firmas.locatario?.fecha, locador: f.firmas.locador?.fecha }, ...calcular(f.datos),
});

// ---------- panel (admin y operador) ----------
export const panel = Router();
panel.use(requiereRol('admin', 'operador'), (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

panel.get('/inicio', envolver(async (_req, res) => {
  const hoy = hoyAr();
  const [filas] = await pool.query(`SELECT ${COLUMNAS} FROM reservas WHERE estado <> 'cancelada' ORDER BY retiro_fecha`);
  const lista = filas.map((f) => resumen({ ...f, datos: json(f.datos), inquilino: json(f.inquilino), firmas: f.firmas ? JSON.parse(f.firmas) : null }));
  const firmes = lista.filter((x) => x.estado !== 'pedida');
  const ingresos = {};
  for (const x of firmes) if (x.retiro_fecha.startsWith(hoy.slice(0, 7)) && x.total !== null) ingresos[x.datos.moneda] = (ingresos[x.datos.moneda] || 0) + x.total;
  const u = await uno('SELECT MAX(hasta) hasta FROM polizas');
  const vigente = await polizaPara(hoy, hoy);
  const config = await leerConfig();
  res.json({
    hoy, ingresos, pedidas: lista.filter((x) => x.estado === 'pedida').length,
    en_viaje: firmes.find((x) => x.retiro_fecha <= hoy && x.devolucion_fecha >= hoy) || null,
    proximas: firmes.filter((x) => x.retiro_fecha > hoy).slice(0, 5), por_firmar: lista.filter((x) => x.estado === 'firmada_inquilino').length,
    poliza: vigente, poliza_ultima: u?.hasta || null, datos_completos: !!(config.locador.dni && config.vehiculo.patente),
  });
}));

panel.get('/config', envolver(async (_req, res) => res.json({ config: await leerConfig() })));
panel.put('/config', requiereRol('admin'), envolver(async (req, res) => {
  const c = limpiarConfig(req.body);
  await guardarFila(1, c);
  res.json({ config: c });
}));

panel.get('/disponibilidad', envolver(async (_req, res) => {
  const [bloqueos] = await pool.query('SELECT id, desde, hasta, motivo FROM bloqueos WHERE hasta >= ? ORDER BY desde', [sumarDias(hoyAr(), -60)]);
  const [filas] = await pool.query("SELECT id, estado, retiro_fecha, devolucion_fecha, inquilino FROM reservas WHERE estado <> 'cancelada' AND devolucion_fecha >= ? ORDER BY retiro_fecha", [sumarDias(hoyAr(), -60)]);
  res.json({ hoy: hoyAr(), ajustes: await leerReservas(), bloqueos, reservas: filas.map((f) => ({ id: f.id, estado: f.estado, desde: f.retiro_fecha, hasta: f.devolucion_fecha, nombre: json(f.inquilino).nombre })) });
}));
panel.put('/disponibilidad', envolver(async (req, res) => {
  const a = limpiarReservas(req.body);
  if (a.abiertas && !(Number((await leerConfig()).valores.precio_dia) > 0)) throw new ErrorDatos('Antes de abrir las reservas cargá el precio por día en "Datos y precios".');
  await guardarFila(2, a);
  res.json({ ajustes: a });
}));
panel.post('/bloqueos', envolver(async (req, res) => {
  const { desde, hasta } = req.body;
  if (!esFecha(desde) || !esFecha(hasta) || hasta < desde) throw new ErrorDatos('Revisá las fechas del bloqueo.');
  await pool.query('INSERT INTO bloqueos (desde, hasta, motivo) VALUES (?,?,?)', [desde, hasta, String(req.body.motivo || '').trim().slice(0, 120)]);
  res.json({ ok: true });
}));
panel.delete('/bloqueos/:id', envolver(async (req, res) => {
  await pool.query('DELETE FROM bloqueos WHERE id = ?', [Number(req.params.id)]);
  res.json({ ok: true });
}));

panel.get('/polizas', envolver(async (_req, res) => {
  const [filas] = await pool.query('SELECT id, datos FROM polizas ORDER BY hasta DESC, id DESC');
  res.json({ coberturas: COBERTURAS, hoy: hoyAr(), polizas: filas.map((f) => ({ id: f.id, ...json(f.datos) })) });
}));
const guardarPoliza = async (id, cuerpo) => {
  const p = limpiarPoliza(cuerpo);
  if (!id) return (await pool.query('INSERT INTO polizas (desde, hasta, datos) VALUES (?,?,?)', [p.desde, p.hasta, JSON.stringify(p)]))[0].insertId;
  const [r] = await pool.query('UPDATE polizas SET desde = ?, hasta = ?, datos = ? WHERE id = ?', [p.desde, p.hasta, JSON.stringify(p), id]);
  if (!r.affectedRows) throw new ErrorDatos('No encontramos esa póliza.', 404);
  return id;
};
panel.post('/polizas', requiereRol('admin'), envolver(async (req, res) => res.json({ id: await guardarPoliza(0, req.body) })));
panel.put('/polizas/:id', requiereRol('admin'), envolver(async (req, res) => res.json({ id: await guardarPoliza(Number(req.params.id), req.body) })));
panel.delete('/polizas/:id', requiereRol('admin'), envolver(async (req, res) => {
  await pool.query('DELETE FROM polizas WHERE id = ?', [Number(req.params.id)]);
  res.json({ ok: true });
}));

panel.get('/reservas', envolver(async (_req, res) => {
  const [filas] = await pool.query(`SELECT ${COLUMNAS} FROM reservas ORDER BY retiro_fecha DESC, id DESC LIMIT 500`);
  res.json({ hoy: hoyAr(), reservas: filas.map((f) => resumen({ ...f, datos: json(f.datos), inquilino: json(f.inquilino), firmas: f.firmas ? JSON.parse(f.firmas) : null })) });
}));
panel.get('/reservas/:id', envolver(async (req, res) => {
  const f = await buscar('id = ?', Number(req.params.id));
  const d = await datosContrato(f);
  res.json({ reserva: resumen(f), faltan: firmado(f) ? [] : faltantes(d.config, d.poliza, f.datos), poliza: d.poliza && { aseguradora: d.poliza.aseguradora, numero: d.poliza.numero, hasta: d.poliza.hasta } });
}));
panel.post('/reservas', envolver(async (req, res) => {
  const d = limpiarReserva(req.body.datos || {});
  const q = limpiarInquilino(req.body.inquilino);
  await chocaCon(d.retiro_fecha, d.devolucion_fecha);
  const [r] = await pool.query('INSERT INTO reservas (retiro_fecha, devolucion_fecha, datos, inquilino) VALUES (?,?,?,?)', [d.retiro_fecha, d.devolucion_fecha, JSON.stringify(d), JSON.stringify(q)]);
  res.json({ id: r.insertId });
}));
panel.put('/reservas/:id', envolver(async (req, res) => {
  const f = await buscar('id = ?', Number(req.params.id));
  if (firmado(f)) throw new ErrorDatos('El contrato ya tiene una firma. Para cambiarlo, primero anulá las firmas.', 409);
  const d = limpiarReserva(req.body.datos || {});
  const q = limpiarInquilino(req.body.inquilino);
  await chocaCon(d.retiro_fecha, d.devolucion_fecha, f.id);
  const [r] = await pool.query("UPDATE reservas SET retiro_fecha = ?, devolucion_fecha = ?, datos = ?, inquilino = ?, estado = 'confirmada' WHERE id = ? AND estado IN ('pedida','confirmada','cancelada')",
    [d.retiro_fecha, d.devolucion_fecha, JSON.stringify(d), JSON.stringify(q), f.id]);
  if (!r.affectedRows) throw new ErrorDatos('El contrato se firmó mientras lo editabas. Actualizá la página.', 409);
  res.json({ id: f.id });
}));
panel.post('/reservas/:id/cancelar', envolver(async (req, res) => {
  const f = await buscar('id = ?', Number(req.params.id));
  await pool.query("UPDATE reservas SET estado = 'cancelada', link_hash = NULL, link_expira = NULL WHERE id = ?", [f.id]);
  res.json({ ok: true });
}));
// Vuelve atrás un contrato firmado para corregirlo: hay que firmarlo de nuevo.
panel.post('/reservas/:id/anular-firmas', envolver(async (req, res) => {
  const f = await buscar('id = ?', Number(req.params.id));
  if (!firmado(f)) throw new ErrorDatos('Este contrato no tiene firmas.');
  await pool.query("UPDATE reservas SET estado = 'confirmada', contrato = NULL, firmas = NULL, huella = NULL, pdf = NULL, link_hash = NULL, link_expira = NULL WHERE id = ?", [f.id]);
  res.json({ ok: true });
}));
async function crearLinkFirma(f) {
  if (f.estado === 'pedida' || f.estado === 'cancelada') throw new ErrorDatos('Primero confirmá la reserva.');
  if (!firmado(f)) {
    const d = await datosContrato(f);
    const faltan = faltantes(d.config, d.poliza, f.datos);
    if (faltan.length) throw new ErrorDatos(faltan.join(' '));
  }
  // Sirve hasta 30 días después de la devolución, para que el inquilino pueda bajar su copia.
  const vence = new Date(Math.max(Date.parse(`${f.devolucion_fecha}T00:00:00Z`), Date.now()) + 30 * 86400e3);
  const token = aleatorio();
  await pool.query('UPDATE reservas SET link_hash = ?, link_expira = ? WHERE id = ?', [sha256(token), vence, f.id]);
  return token;
}
panel.post('/reservas/:id/link', envolver(async (req, res) => {
  const token = await crearLinkFirma(await buscar('id = ?', Number(req.params.id)));
  res.json({ link: `${cfg.baseUrl}/#/firmar/${token}` });
}));
panel.post('/reservas/:id/firmar', requiereRol('admin'), envolver(async (req, res) => {
  const f = await buscar('id = ?', Number(req.params.id));
  if (f.estado !== 'firmada_inquilino') throw new ErrorDatos('Primero tiene que firmar el inquilino.', 409);
  const L = f.contrato.config.locador;
  f.firmas.locador = { nombre: L.nombre, dni: L.dni, imagen: leerFirma(req.body.firma), fecha: new Date().toISOString(), ip: req.ip };
  const pdf = await pdfDe(f);
  const [r] = await pool.query("UPDATE reservas SET estado = 'firmada', firmas = ?, pdf = ? WHERE id = ? AND estado = 'firmada_inquilino' AND huella = ?", [JSON.stringify(f.firmas), pdf, f.id, f.huella]);
  if (!r.affectedRows) throw new ErrorDatos('El contrato cambió. Actualizá la página.', 409);
  res.json({ ok: true });
}));
panel.get('/reservas/:id/contrato.pdf', envolver(async (req, res) => mandarPdf(res, await buscar('id = ?', Number(req.params.id)))));

// ---------- link del inquilino (sin cuenta) ----------
export const publicas = Router();
publicas.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
async function porToken(req) {
  const t = String(req.params.token || '');
  const f = t.length === 43 ? await buscar('link_expira > UTC_TIMESTAMP() AND link_hash = ?', sha256(t)).catch((e) => { if (e.estado !== 404) throw e; }) : null;
  if (!f || f.estado === 'cancelada') throw new ErrorDatos('Este link venció o ya no sirve. Pedile uno nuevo a Terra Campers.', 404);
  return f;
}
const abiertas = limitar(200, 15);
publicas.get('/:token', abiertas, envolver(async (req, res) => {
  const f = await porToken(req);
  const d = await datosContrato(f);
  const { retiro_fecha, retiro_hora, retiro_lugar, devolucion_fecha, devolucion_hora, devolucion_lugar, moneda, garantia, sena } = d.reserva;
  res.json({
    numero: d.numero, estado: f.estado, vehiculo: d.config.vehiculo.modelo, inquilino: f.inquilino, huella: f.huella || huellaDe(d),
    reserva: { retiro_fecha, retiro_hora, retiro_lugar, devolucion_fecha, devolucion_hora, devolucion_lugar, moneda, garantia, sena, ...calcular(d.reserva) },
  });
}));
publicas.put('/:token/datos', limitar(40, 15), envolver(async (req, res) => {
  const f = await porToken(req);
  if (firmado(f)) throw new ErrorDatos('El contrato ya está firmado.', 409);
  const q = limpiarInquilino(req.body, { completo: true, reserva: f.datos });
  await pool.query("UPDATE reservas SET inquilino = ? WHERE id = ? AND estado = 'confirmada'", [JSON.stringify(q), f.id]);
  res.json({ inquilino: q, huella: huellaDe(await datosContrato({ ...f, inquilino: q })) });
}));
publicas.get('/:token/contrato.pdf', limitar(60, 15), envolver(async (req, res) => mandarPdf(res, await porToken(req))));
publicas.post('/:token/firmar', limitar(20, 15), envolver(async (req, res) => {
  const f = await porToken(req);
  if (firmado(f)) throw new ErrorDatos('El contrato ya está firmado.', 409);
  if (req.body.acepta !== true) throw new ErrorDatos('Marcá que leíste y aceptás el contrato.');
  const d = await datosContrato(f);
  const faltan = faltantes(d.config, d.poliza, f.datos);
  if (faltan.length) throw new ErrorDatos('El contrato todavía no está listo. Avisale a Terra Campers.', 409);
  const q = limpiarInquilino(f.inquilino, { completo: true, reserva: f.datos });
  const huella = huellaDe(d);
  // Solo se firma exactamente lo que se mostró en pantalla.
  if (req.body.huella !== huella) throw new ErrorDatos('El contrato cambió desde que lo abriste. Volvé a leerlo antes de firmar.', 409);
  const datos = { fecha: new Date().toISOString(), ip: req.ip, dispositivo: String(req.get('user-agent') || '').slice(0, 255) };
  const locatario = { nombre: q.nombre, dni: q.dni, imagen: leerFirma(req.body.firma), ...datos };
  const mismo = (a, b) => a.replace(/\W/g, '') === b.replace(/\W/g, '');
  const conductores = q.conductores.map((c, i) => (mismo(c.dni, q.dni) ? locatario : { nombre: c.nombre, dni: c.dni, imagen: leerFirma(req.body.conductores?.[i]), ...datos }));
  const [r] = await pool.query("UPDATE reservas SET estado = 'firmada_inquilino', contrato = ?, firmas = ?, huella = ? WHERE id = ? AND estado = 'confirmada' AND link_hash = ?",
    [JSON.stringify(d), JSON.stringify({ locatario, conductores }), huella, f.id, sha256(req.params.token)]);
  if (!r.affectedRows) throw new ErrorDatos('No se pudo guardar la firma. Probá de nuevo.', 409);
  res.json({ ok: true });
}));

// ---------- reservas desde la app (cualquier usuario con cuenta) ----------
export const pedidos = Router();
pedidos.use(requiereSesion, (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

pedidos.get('/disponibilidad', envolver(async (_req, res) => {
  const [a, { valores: v, vehiculo }] = await Promise.all([leerReservas(), leerConfig()]);
  if (!a.abiertas) return res.json({ abiertas: false });
  const hoy = hoyAr();
  const [b] = await pool.query('SELECT desde, hasta FROM bloqueos WHERE hasta >= ?', [hoy]);
  const [q] = await pool.query("SELECT retiro_fecha desde, devolucion_fecha hasta FROM reservas WHERE estado NOT IN ('pedida','cancelada') AND devolucion_fecha >= ?", [hoy]);
  const num = (x) => (x === '' ? null : Number(x));
  // ocupado: el día "hasta" queda libre para retirar (devolución y retiro el mismo día).
  res.json({
    abiertas: true, hoy, minimo_dias: a.minimo_dias, tope: a.hasta, vehiculo: vehiculo.modelo,
    ocupado: [...b.map((x) => ({ desde: x.desde, hasta: sumarDias(x.hasta, 1) })), ...q],
    precio_dia: num(v.precio_dia), limpieza: num(v.limpieza), garantia: num(v.garantia), km_por_dia: num(v.km_por_dia), moneda: v.moneda,
    lugar: v.lugar, retiro_hora: v.retiro_hora, devolucion_hora: v.devolucion_hora,
  });
}));

pedidos.get('/', envolver(async (req, res) => {
  const [filas] = await pool.query(`SELECT ${COLUMNAS} FROM reservas WHERE usuario_id = ? ORDER BY retiro_fecha DESC`, [req.usuario.id]);
  res.json({ reservas: filas.map((f) => {
    const { id, numero, estado, retiro_fecha, devolucion_fecha, dias, total, saldo, datos } = resumen({ ...f, datos: json(f.datos), inquilino: json(f.inquilino), firmas: null });
    return { id, numero, estado, retiro_fecha, devolucion_fecha, dias, total, saldo, moneda: datos.moneda };
  }) });
}));

pedidos.post('/', limitar(8, 60), envolver(async (req, res) => {
  const a = await leerReservas();
  if (!a.abiertas) throw new ErrorDatos('Las reservas online no están abiertas en este momento.', 403);
  const { valores: v } = await leerConfig();
  const { desde, hasta } = req.body;
  if (!esFecha(desde) || !esFecha(hasta) || desde <= hoyAr()) throw new ErrorDatos('Elegí una fecha de retiro a partir de mañana.');
  // El precio y las condiciones salen siempre de la configuración, nunca del pedido.
  const d = limpiarReserva({ ...v, retiro_fecha: desde, devolucion_fecha: hasta, retiro_lugar: v.lugar, devolucion_lugar: v.lugar, mascotas: req.body.mascotas, notas: req.body.notas });
  if (sumarDias(desde, a.minimo_dias) > hasta) throw new ErrorDatos(`El alquiler mínimo es de ${a.minimo_dias} días.`);
  if (a.hasta && hasta > a.hasta) throw new ErrorDatos('Esas fechas todavía no están habilitadas.');
  if (await uno('SELECT 1 FROM bloqueos WHERE desde < ? AND hasta >= ? LIMIT 1', [hasta, desde])) throw new ErrorDatos('Esas fechas ya están ocupadas. Elegí otras.', 409);
  await chocaCon(desde, hasta, 0, true);
  const q = limpiarInquilino(req.body.inquilino, { completo: true, reserva: d });
  const [r] = await pool.query("INSERT INTO reservas (usuario_id, estado, retiro_fecha, devolucion_fecha, datos, inquilino) VALUES (?,'pedida',?,?,?,?)",
    [req.usuario.id, desde, hasta, JSON.stringify(d), JSON.stringify(q)]);
  res.json({ id: r.insertId });
}));

pedidos.post('/:id/link', limitar(20, 15), envolver(async (req, res) => {
  const f = await buscar('id = ?', Number(req.params.id));
  if (f.usuario_id !== req.usuario.id) throw new ErrorDatos('No encontramos esa reserva.', 404);
  const token = await crearLinkFirma(f).catch((e) => {
    throw e instanceof ErrorDatos ? new ErrorDatos('Todavía estamos preparando tu contrato. Te avisamos apenas esté.', 409) : e;
  });
  res.json({ token });
}));
