import { Router } from 'express';
import { pool, uno } from '../db.js';
import { requiereRol, limitar, iniciarSesion } from '../auth.js';
import { cifrarClave, claveValida, CLAVE_MINIMA } from '../clave.js';
import { conectarGmail, desconectarGmail, estadoMail, mailPrueba, motivo } from '../mail.js';

const r = Router();
r.use(requiereRol('admin'));

const COLUMNAS = 'id, email, nombre, apellido, rol, email_confirmado, confirmado_en, acepta_promos, region_interes, origen, ultimo_login, ultima_actividad, creado_en';
const ROLES = ['viajero', 'operador', 'admin'];
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,180}\.[^\s@]{2,}$/;
const limpiar = (s, max) => String(s ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const idDe = (req) => Number(req.params.id) || 0;

r.get('/resumen', async (_req, res, next) => {
  try {
    const [[t]] = await pool.query(`SELECT COUNT(*) total, SUM(email_confirmado) confirmados, SUM(acepta_promos) promos,
      SUM(creado_en > UTC_TIMESTAMP() - INTERVAL 7 DAY) ultimos7,
      SUM(COALESCE(GREATEST(ultimo_login, ultima_actividad), ultimo_login, ultima_actividad) > UTC_TIMESTAMP() - INTERVAL 7 DAY) activos7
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
    const [filas] = await pool.query(`SELECT ${COLUMNAS}, clave_hash IS NOT NULL tiene_clave,
      (SELECT COUNT(*) FROM sesiones s WHERE s.usuario_id = usuarios.id AND s.expira_en > UTC_TIMESTAMP()) sesiones
      FROM usuarios ${donde} ORDER BY creado_en DESC LIMIT 50 OFFSET ?`,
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
    if (!ROLES.includes(rol)) return res.status(400).json({ error: 'Rol inválido.' });
    if (Number(req.params.id) === req.usuario.id && rol !== 'admin') return res.status(400).json({ error: 'No podés sacarte tu propio rol de admin.' });
    await pool.query('UPDATE usuarios SET rol = ? WHERE id = ?', [rol, Number(req.params.id)]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Editar los datos de una cuenta: nombre, apellido, mail, rol, mail confirmado y promos.
r.put('/usuarios/:id', async (req, res, next) => {
  try {
    const id = idDe(req);
    const previo = await uno('SELECT id, email_confirmado FROM usuarios WHERE id = ?', [id]);
    if (!previo) return res.status(404).json({ error: 'No existe esa cuenta.' });
    const email = limpiar(req.body.email, 190).toLowerCase();
    const nombre = limpiar(req.body.nombre, 80);
    const apellido = limpiar(req.body.apellido, 80);
    const rol = String(req.body.rol || '');
    if (!EMAIL.test(email)) return res.status(400).json({ error: 'Revisá el mail: no parece válido.' });
    if (!nombre) return res.status(400).json({ error: 'Falta el nombre.' });
    if (!ROLES.includes(rol)) return res.status(400).json({ error: 'Rol inválido.' });
    if (id === req.usuario.id && rol !== 'admin') return res.status(400).json({ error: 'No podés sacarte tu propio rol de admin.' });
    const confirmado = req.body.email_confirmado ? 1 : 0;
    // MySQL asigna en orden: confirmado_en va antes para ver el valor anterior de email_confirmado.
    await pool.query(`UPDATE usuarios SET email = ?, nombre = ?, apellido = ?, rol = ?, acepta_promos = ?,
      confirmado_en = IF(? AND NOT email_confirmado, UTC_TIMESTAMP(), IF(?, confirmado_en, NULL)), email_confirmado = ? WHERE id = ?`,
    [email, nombre, apellido, rol, req.body.acepta_promos ? 1 : 0, confirmado, confirmado, confirmado, id]);
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya hay otra cuenta con ese mail.' });
    next(e);
  }
});

// Poner una contraseña nueva a cualquier cuenta. Cierra sus sesiones abiertas (salvo la tuya actual).
r.put('/usuarios/:id/clave', limitar(30, 15), async (req, res, next) => {
  try {
    const id = idDe(req);
    if (!claveValida(req.body.clave)) return res.status(400).json({ error: `La contraseña tiene que tener al menos ${CLAVE_MINIMA} caracteres.` });
    const [u] = await pool.query('UPDATE usuarios SET clave_hash = ? WHERE id = ?', [await cifrarClave(req.body.clave), id]);
    if (!u.affectedRows) return res.status(404).json({ error: 'No existe esa cuenta.' });
    await pool.query('DELETE FROM sesiones WHERE usuario_id = ?', [id]);
    if (id === req.usuario.id) await iniciarSesion(res, id, req.get('user-agent'));
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Cerrar todas las sesiones de una cuenta (por ejemplo, si perdió el teléfono).
r.delete('/usuarios/:id/sesiones', async (req, res, next) => {
  try {
    const id = idDe(req);
    if (id === req.usuario.id) return res.status(400).json({ error: 'Para cerrar tu propia sesión usá "Cerrar sesión" en Perfil.' });
    await pool.query('DELETE FROM sesiones WHERE usuario_id = ?', [id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Borrar una cuenta. Se borran sus viajes y sesiones; las reservas quedan, sin cuenta asociada.
r.delete('/usuarios/:id', async (req, res, next) => {
  try {
    const id = idDe(req);
    if (id === req.usuario.id) return res.status(400).json({ error: 'No podés borrar tu propia cuenta.' });
    const [u] = await pool.query('DELETE FROM usuarios WHERE id = ?', [id]);
    if (!u.affectedRows) return res.status(404).json({ error: 'No existe esa cuenta.' });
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
