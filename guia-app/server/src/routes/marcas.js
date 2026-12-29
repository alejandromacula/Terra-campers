// Lugares guardados y visitados de cada cuenta.
import { Router } from 'express';
import { pool } from '../db.js';
import { requiereSesion } from '../auth.js';

const r = Router();
r.use(requiereSesion);
const CODIGO = /^(NOR|LIT|CUY|COR|AND|AUS|BSA)-P?\d{2}$/;
const TIPOS = ['guardado', 'visitado'];

r.get('/', async (req, res, next) => {
  try {
    const [filas] = await pool.query('SELECT codigo, tipo FROM marcas WHERE usuario_id = ? ORDER BY creado_en DESC, codigo', [req.usuario.id]);
    res.set('Cache-Control', 'no-store');
    res.json(Object.fromEntries(TIPOS.map((t) => [t, filas.filter((f) => f.tipo === t).map((f) => f.codigo)])));
  } catch (e) { next(e); }
});

r.put('/:codigo', async (req, res, next) => {
  try {
    const { codigo } = req.params;
    const { tipo, activo } = req.body;
    if (!CODIGO.test(codigo) || !TIPOS.includes(tipo)) return res.status(400).json({ error: 'No pudimos guardar ese lugar.' });
    if (activo) await pool.query('INSERT IGNORE INTO marcas (usuario_id, codigo, tipo) VALUES (?,?,?)', [req.usuario.id, codigo, tipo]);
    else await pool.query('DELETE FROM marcas WHERE usuario_id = ? AND codigo = ? AND tipo = ?', [req.usuario.id, codigo, tipo]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default r;
