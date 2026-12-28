import { Router } from 'express';
import { pool } from '../db.js';
import { requiereRol, limitar } from '../auth.js';
import { conectarGmail, desconectarGmail, estadoMail, mailPrueba, motivo } from '../mail.js';

const r = Router();
r.use(requiereRol('admin'));

const COLUMNAS = 'id, email, nombre, apellido, rol, email_confirmado, confirmado_en, acepta_promos, region_interes, origen, ultimo_login, creado_en';

r.get('/resumen', async (_req, res, next) => {
  try {
    const [[t]] = await pool.query(`SELECT COUNT(*) total, SUM(email_confirmado) confirmados, SUM(acepta_promos) promos,
      SUM(creado_en > UTC_TIMESTAMP() - INTERVAL 7 DAY) ultimos7, SUM(ultimo_login > UTC_TIMESTAMP() - INTERVAL 7 DAY) activos7
      FROM usuarios`);
    res.json({ total: Number(t.total), confirmados: Number(t.confirmados || 0), promos: Number(t.promos || 0),
      ultimos7: Number(t.ultimos7 || 0), activos7: Number(t.activos7 || 0) });
  } catch (e) { next(e); }
});

r.get('/usuarios', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const pagina = Math.max(1, Number(req.query.pagina) || 1);
    const donde = q ? 'WHERE email LIKE ? OR nombre LIKE ? OR apellido LIKE ?' : '';
    const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
    const [filas] = await pool.query(`SELECT ${COLUMNAS} FROM usuarios ${donde} ORDER BY creado_en DESC LIMIT 50 OFFSET ?`,
      [...params, (pagina - 1) * 50]);
    res.json({ usuarios: filas, pagina });
  } catch (e) { next(e); }
});

// Exportar todos en CSV (para cargarlos en la herramienta de mails).
r.get('/usuarios.csv', async (_req, res, next) => {
  try {
    const [filas] = await pool.query(`SELECT ${COLUMNAS} FROM usuarios ORDER BY creado_en DESC`);
    const cols = COLUMNAS.split(', ');
    const esc = (v) => {
      if (v === null || v === undefined) return '';
      const s = v instanceof Date ? v.toISOString() : String(v);
      // Evita que una celda empiece con = + - @ y se ejecute como fórmula en Excel.
      const seguro = /^[=+\-@]/.test(s) ? `'${s}` : s;
      return /[",\n;]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
    };
    const csv = [cols.join(','), ...filas.map((f) => cols.map((c) => esc(f[c])).join(','))].join('\n');
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="usuarios-guia.csv"');
    res.send('﻿' + csv);
  } catch (e) { next(e); }
});

r.put('/usuarios/:id/rol', async (req, res, next) => {
  try {
    const rol = String(req.body.rol || '');
    if (!['viajero', 'operador', 'admin'].includes(rol)) return res.status(400).json({ error: 'Rol inválido.' });
    if (Number(req.params.id) === req.usuario.id && rol !== 'admin') return res.status(400).json({ error: 'No podés sacarte tu propio rol de admin.' });
    await pool.query('UPDATE usuarios SET rol = ? WHERE id = ?', [rol, Number(req.params.id)]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Gmail: la clave se recibe una vez y nunca se devuelve.
r.get('/mail', async (_req, res, next) => { try { res.json(await estadoMail()); } catch (e) { next(e); } });
r.put('/mail', limitar(10, 15), async (req, res, next) => {
  const usuario = String(req.body.usuario || '').trim().toLowerCase();
  const clave = String(req.body.clave || '').replace(/\s/g, '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(usuario)) return res.status(400).json({ error: 'Revisá el mail.' });
  if (!/^[a-z]{16}$/i.test(clave)) return res.status(400).json({ error: 'La contraseña de aplicación tiene 16 letras.' });
  try {
    await conectarGmail(usuario, clave);
    await mailPrueba(usuario);
    res.json(await estadoMail());
  } catch (e) { if (!e.code || e.sqlState) return next(e); console.error('Gmail:', e.code, e.message); res.status(400).json({ error: motivo(e) }); }
});
r.delete('/mail', async (_req, res, next) => { try { await desconectarGmail(); res.json(await estadoMail()); } catch (e) { next(e); } });

export default r;
