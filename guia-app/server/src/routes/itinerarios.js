import { Router } from 'express';
import { pool, uno, json } from '../db.js';
import { requiereSesion } from '../auth.js';

const r = Router();
r.use(requiereSesion);

const CODIGO = /^[A-Z]{3}(-P)?-\d{2}$|^BSA-P\d{2}$/;
function validar(body) {
  const nombre = String(body.nombre || 'Mi viaje').trim().slice(0, 120) || 'Mi viaje';
  const lugares = Array.isArray(body.lugares) ? body.lugares.filter((c) => typeof c === 'string' && CODIGO.test(c)).slice(0, 80) : [];
  return { nombre, lugares: [...new Set(lugares)], inicio: salidaValida(body.inicio) };
}
function salidaValida(x) {
  const lat = Number(x?.lat); const lng = Number(x?.lng);
  if (!x || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { nombre: String(x.nombre || 'Punto en el mapa').trim().slice(0, 120), lat, lng };
}
const salida = (f) => ({
  id: f.id, nombre: f.nombre,
  lugares: json(f.lugares),
  inicio: f.inicio ? json(f.inicio) : null,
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
    const { nombre, lugares, inicio } = validar(req.body);
    const [ins] = await pool.query('INSERT INTO itinerarios (usuario_id, nombre, lugares, inicio) VALUES (?,?,?,?)',
      [req.usuario.id, nombre, JSON.stringify(lugares), inicio && JSON.stringify(inicio)]);
    res.status(201).json({ itinerario: salida(await uno('SELECT * FROM itinerarios WHERE id = ?', [ins.insertId])) });
  } catch (e) { next(e); }
});

r.put('/:id', async (req, res, next) => {
  try {
    const { nombre, lugares, inicio } = validar(req.body);
    const [up] = await pool.query('UPDATE itinerarios SET nombre = ?, lugares = ?, inicio = ?, actualizado_en = CURRENT_TIMESTAMP WHERE id = ? AND usuario_id = ?',
      [nombre, JSON.stringify(lugares), inicio && JSON.stringify(inicio), Number(req.params.id), req.usuario.id]);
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
