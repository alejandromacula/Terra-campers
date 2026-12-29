// Alquileres: reservas, disponibilidad, pólizas, datos del contrato y PDF para imprimir.
import { Router } from 'express';
import { pool, uno, json } from '../db.js';
import { requiereRol, requiereSesion, limitar, sha256, aleatorio } from '../auth.js';
import { config as cfg } from '../config.js';
import { hayMail, mandar, mailReservaConfirmada, mailReservaNueva } from '../mail.js';
import { armarPdf } from '../contrato-pdf.js';
import {
  COBERTURAS, CONFIG_VACIA, ErrorDatos, GRUPOS, avisos, calcular, esFecha, hoyAr, limpiarConfig, limpiarInquilino, limpiarPoliza, limpiarReserva,
  limpiarReservas, RESERVAS_VACIO, sumarDias,
} from '../contrato-datos.js';

const envolver = (f) => (req, res, next) => Promise.resolve(f(req, res)).catch(next);
const numeroContrato = (f) => `TC-${f.retiro_fecha.slice(0, 4)}-${String(f.id).padStart(4, '0')}`;
const COLUMNAS = `id, usuario_id, estado, retiro_fecha, devolucion_fecha, datos, inquilino, creado_en`;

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
  return { ...f, datos: json(f.datos), inquilino: json(f.inquilino) };
}
async function datosContrato(f) {
  const [config, poliza] = await Promise.all([leerConfig(), polizaPara(f.retiro_fecha, f.devolucion_fecha)]);
  return { numero: numeroContrato(f), config, poliza, reserva: { ...f.datos, inquilino: f.inquilino } };
}
const mandarPdf = (res, pdf, nombre) => {
  res.set({ 'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename="${nombre}.pdf"` });
  res.send(pdf);
};
async function chocaCon(desde, hasta, id = 0, publico = false) {
  const f = await uno(`SELECT id, retiro_fecha, inquilino FROM reservas WHERE estado NOT IN ('pedida','cancelada') AND id <> ? AND retiro_fecha < ? AND devolucion_fecha > ? LIMIT 1`, [id, hasta, desde]);
  if (f && publico) throw new ErrorDatos('Esas fechas ya están ocupadas. Elegí otras.', 409);
  if (f) throw new ErrorDatos(`Esas fechas se pisan con la reserva ${numeroContrato(f)}${json(f.inquilino).nombre ? ` de ${json(f.inquilino).nombre}` : ''}.`, 409);
}
const resumen = (f) => ({
  id: f.id, numero: numeroContrato(f), estado: f.estado, retiro_fecha: f.retiro_fecha, devolucion_fecha: f.devolucion_fecha, inquilino: f.inquilino, datos: f.datos, ...calcular(f.datos),
});

// ---------- panel (admin y operador) ----------
export const panel = Router();
panel.use(requiereRol('admin', 'operador'), (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

panel.get('/inicio', envolver(async (_req, res) => {
  const hoy = hoyAr();
  const [filas] = await pool.query(`SELECT ${COLUMNAS} FROM reservas WHERE estado <> 'cancelada' ORDER BY retiro_fecha`);
  const lista = filas.map((f) => resumen({ ...f, datos: json(f.datos), inquilino: json(f.inquilino) }));
  const firmes = lista.filter((x) => x.estado !== 'pedida');
  const ingresos = {};
  for (const x of firmes) if (x.retiro_fecha.startsWith(hoy.slice(0, 7)) && x.total !== null) ingresos[x.datos.moneda] = (ingresos[x.datos.moneda] || 0) + x.total;
  const u = await uno('SELECT MAX(hasta) hasta FROM polizas');
  const vigente = await polizaPara(hoy, hoy);
  const config = await leerConfig();
  res.json({
    hoy, ingresos, pedidas: lista.filter((x) => x.estado === 'pedida').length,
    en_viaje: firmes.find((x) => x.retiro_fecha <= hoy && x.devolucion_fecha >= hoy) || null,
    proximas: firmes.filter((x) => x.retiro_fecha > hoy).slice(0, 5),
    comentarios: Number((await uno("SELECT COUNT(*) n FROM comentarios WHERE estado = 'pendiente'")).n),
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
  res.json({ hoy: hoyAr(), reservas: filas.map((f) => resumen({ ...f, datos: json(f.datos), inquilino: json(f.inquilino) })) });
}));
panel.get('/reservas/:id', envolver(async (req, res) => {
  const f = await buscar('id = ?', Number(req.params.id));
  const { poliza } = await datosContrato(f);
  res.json({ reserva: resumen(f), avisos: avisos(poliza), grupos: GRUPOS });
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
  const d = limpiarReserva(req.body.datos || {});
  const q = limpiarInquilino(req.body.inquilino);
  await chocaCon(d.retiro_fecha, d.devolucion_fecha, f.id);
  await pool.query("UPDATE reservas SET retiro_fecha = ?, devolucion_fecha = ?, datos = ?, inquilino = ?, estado = 'confirmada' WHERE id = ?",
    [d.retiro_fecha, d.devolucion_fecha, JSON.stringify(d), JSON.stringify(q), f.id]);
  if (f.estado === 'pedida' && q.email && await hayMail()) mandar(mailReservaConfirmada({ email: q.email, nombre: q.nombre, desde: d.retiro_fecha, hasta: d.devolucion_fecha, hora: d.retiro_hora, lugar: d.retiro_lugar }));
  res.json({ id: f.id });
}));
panel.post('/reservas/:id/cancelar', envolver(async (req, res) => {
  const f = await buscar('id = ?', Number(req.params.id));
  await pool.query("UPDATE reservas SET estado = 'cancelada', link_hash = NULL, link_expira = NULL WHERE id = ?", [f.id]);
  res.json({ ok: true });
}));
// Link personal para que el cliente complete sus datos sin tener cuenta.
panel.post('/reservas/:id/link', envolver(async (req, res) => {
  const f = await buscar('id = ?', Number(req.params.id));
  if (f.estado === 'cancelada') throw new ErrorDatos('Esta reserva está cancelada.');
  const token = aleatorio();
  await pool.query('UPDATE reservas SET link_hash = ?, link_expira = ? WHERE id = ?', [sha256(token), new Date(`${f.devolucion_fecha}T23:59:59Z`), f.id]);
  res.json({ link: `${cfg.baseUrl}/#/mis-datos/${token}` });
}));
panel.get('/contrato-en-blanco.pdf', envolver(async (_req, res) => mandarPdf(res, await armarPdf(null), 'Contrato en blanco')));
panel.get('/reservas/:id/contrato.pdf', envolver(async (req, res) => {
  const d = await datosContrato(await buscar('id = ?', Number(req.params.id)));
  mandarPdf(res, await armarPdf(d, String(req.query.incluir || '').split(',')), `Contrato ${d.numero}`);
}));

// ---------- link del cliente (sin cuenta) ----------
export const publicas = Router();
publicas.use(limitar(100, 15), (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
async function porToken(req) {
  const t = String(req.params.token || '');
  const f = t.length === 43 ? await buscar('link_expira > UTC_TIMESTAMP() AND link_hash = ?', sha256(t)).catch((e) => { if (e.estado !== 404) throw e; }) : null;
  if (!f || f.estado === 'cancelada') throw new ErrorDatos('Este link venció o ya no sirve. Pedile uno nuevo a Terra Campers.', 404);
  return f;
}
publicas.get('/:token', envolver(async (req, res) => {
  const f = await porToken(req);
  const { retiro_fecha, retiro_hora, retiro_lugar, devolucion_fecha, devolucion_hora, moneda, garantia } = f.datos;
  res.json({ numero: numeroContrato(f), estado: f.estado, completo: !!(f.inquilino.dni && f.inquilino.conductores?.length), vehiculo: (await leerConfig()).vehiculo.modelo, inquilino: f.inquilino,
    reserva: { retiro_fecha, retiro_hora, retiro_lugar, devolucion_fecha, devolucion_hora, moneda, garantia, ...calcular(f.datos) } });
}));
publicas.put('/:token', envolver(async (req, res) => {
  const f = await porToken(req);
  const q = limpiarInquilino(req.body, { completo: true, reserva: f.datos });
  await pool.query('UPDATE reservas SET inquilino = ? WHERE id = ?', [JSON.stringify(q), f.id]);
  res.json({ ok: true });
}));

// ---------- reservas desde la app (con o sin cuenta) ----------
export const pedidos = Router();
pedidos.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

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

pedidos.get('/', requiereSesion, envolver(async (req, res) => {
  const [filas] = await pool.query(`SELECT ${COLUMNAS} FROM reservas WHERE usuario_id = ? ORDER BY retiro_fecha DESC`, [req.usuario.id]);
  res.json({ reservas: filas.map((f) => {
    const { id, numero, estado, retiro_fecha, devolucion_fecha, dias, total, saldo, datos } = resumen({ ...f, datos: json(f.datos), inquilino: json(f.inquilino) });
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
  // Para pedir alcanza con el contacto. Los datos del contrato se completan después, con el link.
  const { nombre, telefono, email } = req.body;
  const q = limpiarInquilino({ nombre, telefono, email });
  if (!q.nombre) throw new ErrorDatos('Escribí tu nombre.');
  if (q.telefono.replace(/\D/g, '').length < 8) throw new ErrorDatos('Revisá el WhatsApp, con el código de área.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(q.email)) throw new ErrorDatos('Revisá el mail, parece que falta algo.');
  const token = aleatorio();
  const [r] = await pool.query("INSERT INTO reservas (usuario_id, estado, retiro_fecha, devolucion_fecha, datos, inquilino, link_hash, link_expira) VALUES (?,'pedida',?,?,?,?,?,?)",
    [req.usuario?.id ?? null, desde, hasta, JSON.stringify(d), JSON.stringify(q), sha256(token), new Date(`${hasta}T23:59:59Z`)]);
  if (await hayMail()) mandar(mailReservaNueva({ id: r.insertId, nombre: q.nombre, desde, hasta }));
  res.json({ id: r.insertId, numero: numeroContrato({ id: r.insertId, retiro_fecha: desde }), token });
}));
