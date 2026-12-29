// Links cortos para las publicaciones: /g/<codigo> abre la pantalla elegida y anota de dónde vino.
import { Router } from 'express';
import crypto from 'node:crypto';
import { pool, uno } from '../db.js';
import { limitar, requiereRol } from '../auth.js';
import { config } from '../config.js';
import { persona } from '../visitas.js';

const r = Router();
const LETRAS = 'abcdefghjkmnpqrstuvwxyz23456789'; // sin las que se confunden (l, 1, o, 0, i)
const CODIGO = /^[a-z0-9]{4,12}$/;
const DESTINO = /^\/(explorar|viaje|reservar|guia\/[a-z0-9-]{2,30}|lugar\/[A-Z]{3}-P?\d{2})$/;
const nuevo = () => Array.from({ length: 6 }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join('');
const envolver = (f) => (req, res, next) => Promise.resolve(f(req, res)).catch(next);

// Lo que usa la app al entrar por un link. No devuelve el nombre.
r.get('/:codigo/destino', limitar(200, 15), envolver(async (req, res) => {
  const e = CODIGO.test(req.params.codigo) ? await uno('SELECT destino FROM enlaces WHERE codigo = ?', [req.params.codigo]) : null;
  res.json({ destino: e?.destino || '/explorar', existe: !!e });
}));

r.use(requiereRol('admin'), (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
r.get('/', envolver(async (_req, res) => {
  const [l] = await pool.query(`SELECT e.codigo, e.nombre, e.destino, e.creado_en, COUNT(v.id) visitas, COUNT(DISTINCT ${persona()}) personas FROM enlaces e
    LEFT JOIN visitas v ON v.origen = CONVERT(CONCAT('g:', e.codigo) USING utf8mb4) COLLATE utf8mb4_unicode_ci AND v.visitante NOT IN (SELECT visitante FROM internos) GROUP BY e.codigo, e.nombre, e.destino, e.creado_en ORDER BY e.creado_en DESC, e.codigo`);
  res.json({ base: `${config.baseUrl}/g/`, enlaces: l });
}));
r.post('/', envolver(async (req, res) => {
  const nombre = String(req.body.nombre || '').trim().slice(0, 80);
  const destino = String(req.body.destino || '');
  if (!nombre) return res.status(400).json({ error: 'Ponele un nombre, por ejemplo "Reel de los lagos".' });
  if (!DESTINO.test(destino)) return res.status(400).json({ error: 'Elegí a dónde lleva el link.' });
  for (let i = 0; i < 5; i++) {
    const codigo = nuevo();
    try { await pool.query('INSERT INTO enlaces (codigo, nombre, destino) VALUES (?,?,?)', [codigo, nombre, destino]); return res.status(201).json({ codigo }); } catch (e) { if (e.code !== 'ER_DUP_ENTRY') throw e; }
  }
  throw new Error('No se pudo crear el código del link');
}));
r.put('/:codigo', envolver(async (req, res) => {
  const nombre = String(req.body.nombre || '').trim().slice(0, 80);
  if (!nombre) return res.status(400).json({ error: 'El nombre no puede quedar vacío.' });
  await pool.query('UPDATE enlaces SET nombre = ? WHERE codigo = ?', [nombre, req.params.codigo]);
  res.json({ ok: true });
}));

export default r;
