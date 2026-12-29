// Comentarios en las fichas: los escribe quien tiene cuenta y los aprueba el administrador.
import express, { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pool, uno, json } from '../db.js';
import { config } from '../config.js';
import { limitar, requiereRol, requiereSesion } from '../auth.js';

const r = Router();
const CODIGO = /^(NOR|LIT|CUY|COR|AND|AUS|BSA)-P?\d{2}$/;
const ESTADOS = ['pendiente', 'publicado', 'oculto'];
const FOTOS_MAX = 5; // por comentario
const FOTOS_DIA = 30; // por persona
const FOTO_PESO = '3mb';
const rutaFoto = (archivo) => path.join(config.carpetaFotos, `${archivo}.jpg`);
// Interruptor del panel: mientras esté apagado las fotos se reciben pero solo las ve el administrador.
const fotosVisibles = async () => { const f = await uno('SELECT datos FROM configuracion WHERE id = 3'); return !!(f && json(f.datos).fotos_visibles); };
const envolver = (f) => (req, res, next) => Promise.resolve(f(req, res)).catch(next);

// Borra del disco las fotos cuyo comentario o cuenta ya no existe (con una hora de margen por las que se están subiendo).
export async function limpiarFotos() {
  try {
    const hay = new Set((await pool.query('SELECT archivo FROM fotos'))[0].map((f) => `${f.archivo}.jpg`));
    for (const n of await fs.readdir(config.carpetaFotos)) {
      if (hay.has(n) || !/^[0-9a-f-]{36}\.jpg$/.test(n)) continue;
      const f = path.join(config.carpetaFotos, n);
      if (Date.now() - (await fs.stat(f)).mtimeMs > 3600e3) await fs.unlink(f);
    }
  } catch (e) { if (e.code !== 'ENOENT') console.error('fotos:', e.message); }
}
const conFotos = async (l) => {
  if (!l.length) return l;
  const [f] = await pool.query('SELECT id, comentario_id, oculta FROM fotos WHERE comentario_id IN (?) ORDER BY id', [l.map((c) => c.id)]);
  return l.map((c) => ({ ...c, fotos: f.filter((x) => x.comentario_id === c.id).map((x) => ({ id: x.id, oculta: !!x.oculta })) }));
};

// ---------- fotos ----------
r.get('/foto/:id.jpg', envolver(async (req, res) => {
  const f = await uno('SELECT f.archivo, f.oculta, c.estado, c.usuario_id FROM fotos f JOIN comentarios c ON c.id = f.comentario_id WHERE f.id = ?', [Number(req.params.id)]);
  const mia = f && req.usuario && (req.usuario.rol === 'admin' || req.usuario.id === f.usuario_id);
  if (!f || !(mia || (f.estado === 'publicado' && !f.oculta && await fotosVisibles()))) return res.status(404).json({ error: 'No existe.' });
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' });
  return res.sendFile(rutaFoto(f.archivo), (e) => { if (e && !res.headersSent) res.status(404).json({ error: 'No existe.' }); });
}));
r.post('/:id/fotos', requiereSesion, limitar(60, 60), express.raw({ type: 'image/jpeg', limit: FOTO_PESO }), envolver(async (req, res) => {
  const c = await uno("SELECT id FROM comentarios WHERE id = ? AND usuario_id = ? AND estado = 'pendiente' AND creado_en > UTC_TIMESTAMP() - INTERVAL 1 HOUR", [Number(req.params.id), req.usuario.id]);
  if (!c) return res.status(404).json({ error: 'No encontramos ese comentario.' });
  // La app manda siempre JPEG ya achicado. Se mira el contenido, no lo que dice el pedido.
  const b = req.body;
  if (!Buffer.isBuffer(b) || b.length < 1000 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff || b.at(-2) !== 0xff || b.at(-1) !== 0xd9) return res.status(400).json({ error: 'Esa foto no se puede usar. Probá con otra.' });
  const { n, dia } = await uno(`SELECT SUM(f.comentario_id = ?) n, COUNT(*) dia FROM fotos f JOIN comentarios x ON x.id = f.comentario_id WHERE x.usuario_id = ? AND (f.comentario_id = ? OR f.creado_en > UTC_TIMESTAMP() - INTERVAL 1 DAY)`, [c.id, req.usuario.id, c.id]);
  if (Number(n) >= FOTOS_MAX) return res.status(400).json({ error: `Hasta ${FOTOS_MAX} fotos por comentario.` });
  if (Number(dia) >= FOTOS_DIA) return res.status(429).json({ error: 'Por hoy ya subiste muchas fotos. Seguí mañana.' });
  const archivo = crypto.randomUUID();
  await fs.mkdir(config.carpetaFotos, { recursive: true });
  await fs.writeFile(rutaFoto(archivo), b);
  await pool.query('INSERT INTO fotos (comentario_id, archivo, creado_en) VALUES (?,?, UTC_TIMESTAMP())', [c.id, archivo]);
  return res.status(201).json({ ok: true });
}));

// ---------- panel ----------
r.put('/ajustes', requiereRol('admin'), envolver(async (req, res) => {
  const d = JSON.stringify({ fotos_visibles: !!req.body.fotos_visibles });
  await pool.query('INSERT INTO configuracion (id, datos) VALUES (3, ?) ON DUPLICATE KEY UPDATE datos = VALUES(datos)', [d]);
  res.json({ ok: true });
}));
r.put('/foto/:id', requiereRol('admin'), envolver(async (req, res) => {
  await pool.query('UPDATE fotos SET oculta = ? WHERE id = ?', [req.body.oculta ? 1 : 0, Number(req.params.id)]);
  res.json({ ok: true });
}));
r.get('/', requiereRol('admin'), envolver(async (_req, res) => {
  const [l] = await pool.query(`SELECT c.id, c.codigo, c.texto, c.estado, c.creado_en, TRIM(CONCAT(u.nombre, ' ', u.apellido)) nombre, u.email FROM comentarios c JOIN usuarios u ON u.id = c.usuario_id
    ORDER BY c.estado = 'pendiente' DESC, c.creado_en DESC, c.id DESC LIMIT 300`);
  res.set('Cache-Control', 'no-store');
  res.json({ fotos_visibles: await fotosVisibles(), comentarios: await conFotos(l) });
}));
r.put('/:id', requiereRol('admin'), envolver(async (req, res) => {
  if (!ESTADOS.includes(req.body.estado)) return res.status(400).json({ error: 'Estado inválido.' });
  await pool.query('UPDATE comentarios SET estado = ? WHERE id = ?', [req.body.estado, Number(req.params.id)]);
  res.json({ ok: true });
}));

// ---------- fichas ----------
// Se ve lo publicado y, además, lo propio que espera aprobación. Del resto de la gente, solo el nombre de pila.
r.get('/:codigo', envolver(async (req, res) => {
  if (!CODIGO.test(req.params.codigo)) return res.status(404).json({ error: 'No existe.' });
  const yo = req.usuario?.id ?? 0;
  const [l] = await pool.query(`SELECT c.id, c.texto, c.estado, c.creado_en, u.nombre, c.usuario_id = ? mio FROM comentarios c JOIN usuarios u ON u.id = c.usuario_id
    WHERE c.codigo = ? AND (c.estado = 'publicado' OR (c.estado = 'pendiente' AND c.usuario_id = ?)) ORDER BY c.creado_en DESC, c.id DESC LIMIT 50`, [yo, req.params.codigo, yo]);
  res.set('Cache-Control', 'no-store');
  // Las fotos de otras personas van solo si la sección está habilitada; las propias se ven siempre.
  const ver = await fotosVisibles();
  const con = (await conFotos(l)).map((c) => ({ ...c, fotos: c.fotos.filter((f) => c.mio || (ver && !f.oculta)).map((f) => f.id) }));
  res.json({ fotos_visibles: ver, comentarios: con.map((c) => ({ ...c, nombre: (c.nombre || 'Alguien').split(' ')[0], mio: !!c.mio })) });
}));
r.post('/:codigo', requiereSesion, limitar(10, 60), envolver(async (req, res) => {
  if (!CODIGO.test(req.params.codigo)) return res.status(404).json({ error: 'No existe.' });
  const texto = String(req.body.texto || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (texto.length < 5) return res.status(400).json({ error: 'Escribí un poco más.' });
  if (texto.length > 1000) return res.status(400).json({ error: 'Es muy largo: hasta 1.000 letras.' });
  const [x] = await pool.query('INSERT INTO comentarios (usuario_id, codigo, texto, creado_en) VALUES (?,?,?, UTC_TIMESTAMP())', [req.usuario.id, req.params.codigo, texto]);
  res.status(201).json({ id: x.insertId });
}));
r.delete('/:id', requiereSesion, envolver(async (req, res) => {
  const [f] = await pool.query('SELECT f.archivo FROM fotos f JOIN comentarios c ON c.id = f.comentario_id WHERE c.id = ? AND c.usuario_id = ?', [Number(req.params.id), req.usuario.id]);
  const [x] = await pool.query('DELETE FROM comentarios WHERE id = ? AND usuario_id = ?', [Number(req.params.id), req.usuario.id]);
  await Promise.all(f.map((y) => fs.unlink(rutaFoto(y.archivo)).catch(() => {})));
  if (!x.affectedRows) return res.status(404).json({ error: 'No encontramos ese comentario.' });
  res.json({ ok: true });
}));

export default r;
