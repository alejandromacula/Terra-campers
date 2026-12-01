import { Router } from 'express';
import { pool, uno } from '../db.js';
import { requiereSesion } from '../auth.js';

const r = Router();
r.use(requiereSesion);

const CODIGO = /^[A-Z]{3}(-P)?-\d{2}$|^BSA-P\d{2}$/;
function validar(body) {
  const nombre = String(body.nombre || 'Mi viaje').trim().slice(0, 120) || 'Mi viaje';
  const lugares = Array.isArray(body.lugares) ? body.lugares.filter((c) => typeof c === 'string' && CODIGO.test(c)).slice(0, 80) : [];
  return { nombre, lugares: [...new Set(lugares)] };
}
const salida = (f) => ({
  id: f.id, nombre: f.nombre,
  lugares: typeof f.lugares === 'string' ? JSON.parse(f.lugares) : f.lugares,
  actualizado: f.actualizado_en,
});

r.get('/', async (req, res, next) => {
  try {
    const [filas] = await pool.query('SELECT * FROM itinerarios WHERE usuario_id = ? ORDER BY actualizado_en DESC', [req.usuario.id]);
    res.json({ itinerarios: filas.map(salida) });
  } catch (e) { next(e); }
});

r.post('/', async (req, res, next) => {
  try {
    const { nombre, lugares } = validar(req.body);
    const [ins] = await pool.query('INSERT INTO itinerarios (usuario_id, nombre, lugares) VALUES (?,?,?)',
      [req.usuario.id, nombre, JSON.stringify(lugares)]);
    res.status(201).json({ itinerario: salida(await uno('SELECT * FROM itinerarios WHERE id = ?', [ins.insertId])) });
  } catch (e) { next(e); }
});

r.put('/:id', async (req, res, next) => {
  try {
    const { nombre, lugares } = validar(req.body);
    const [up] = await pool.query('UPDATE itinerarios SET nombre = ?, lugares = ? WHERE id = ? AND usuario_id = ?',
      [nombre, JSON.stringify(lugares), Number(req.params.id), req.usuario.id]);
    if (!up.affectedRows) return res.status(404).json({ error: 'No encontramos ese viaje.' });
    res.json({ itinerario: salida(await uno('SELECT * FROM itinerarios WHERE id = ?', [Number(req.params.id)])) });
  } catch (e) { next(e); }
});

r.delete('/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM itinerarios WHERE id = ? AND usuario_id = ?', [Number(req.params.id), req.usuario.id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default r;
