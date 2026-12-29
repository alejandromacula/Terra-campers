// Comentarios en las fichas: los escribe quien tiene cuenta y los aprueba el administrador.
import { Router } from 'express';
import { pool } from '../db.js';
import { limitar, requiereRol, requiereSesion } from '../auth.js';

const r = Router();
const CODIGO = /^(NOR|LIT|CUY|COR|AND|AUS|BSA)-P?\d{2}$/;
const ESTADOS = ['pendiente', 'publicado', 'oculto'];
const envolver = (f) => (req, res, next) => Promise.resolve(f(req, res)).catch(next);

// ---------- panel ----------
r.get('/', requiereRol('admin'), envolver(async (_req, res) => {
  const [l] = await pool.query(`SELECT c.id, c.codigo, c.texto, c.estado, c.creado_en, TRIM(CONCAT(u.nombre, ' ', u.apellido)) nombre, u.email FROM comentarios c JOIN usuarios u ON u.id = c.usuario_id
    ORDER BY c.estado = 'pendiente' DESC, c.creado_en DESC, c.id DESC LIMIT 300`);
  res.set('Cache-Control', 'no-store');
  res.json({ comentarios: l });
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
  res.json({ comentarios: l.map((c) => ({ ...c, nombre: (c.nombre || 'Alguien').split(' ')[0], mio: !!c.mio })) });
}));
r.post('/:codigo', requiereSesion, limitar(10, 60), envolver(async (req, res) => {
  if (!CODIGO.test(req.params.codigo)) return res.status(404).json({ error: 'No existe.' });
  const texto = String(req.body.texto || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (texto.length < 5) return res.status(400).json({ error: 'Escribí un poco más.' });
  if (texto.length > 1000) return res.status(400).json({ error: 'Es muy largo: hasta 1.000 letras.' });
  await pool.query('INSERT INTO comentarios (usuario_id, codigo, texto, creado_en) VALUES (?,?,?, UTC_TIMESTAMP())', [req.usuario.id, req.params.codigo, texto]);
  res.status(201).json({ ok: true });
}));
r.delete('/:id', requiereSesion, envolver(async (req, res) => {
  const [x] = await pool.query('DELETE FROM comentarios WHERE id = ? AND usuario_id = ?', [Number(req.params.id), req.usuario.id]);
  if (!x.affectedRows) return res.status(404).json({ error: 'No encontramos ese comentario.' });
  res.json({ ok: true });
}));

export default r;
