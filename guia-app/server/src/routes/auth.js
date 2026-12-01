import { Router } from 'express';
import { pool, uno } from '../db.js';
import { crearLink, usarLink, iniciarSesion, cerrarSesion, limitar } from '../auth.js';
import { mailConfirmar, mailIngresar } from '../mail.js';

const r = Router();
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,180}\.[^\s@]{2,}$/;
const limpiar = (s, max) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, max);

// Registro: nombre, apellido y mail. Manda el mail de confirmación.
r.post('/registro', limitar(6, 15), async (req, res, next) => {
  try {
    const email = limpiar(req.body.email, 190).toLowerCase();
    const nombre = limpiar(req.body.nombre, 80);
    const apellido = limpiar(req.body.apellido, 80);
    if (!EMAIL.test(email)) return res.status(400).json({ error: 'Revisá el mail: no parece válido.' });
    if (!nombre) return res.status(400).json({ error: 'Contanos tu nombre.' });

    let usuario = await uno('SELECT * FROM usuarios WHERE email = ?', [email]);
    if (!usuario) {
      const [ins] = await pool.query(
        'INSERT INTO usuarios (email, nombre, apellido, acepta_promos, region_interes, origen) VALUES (?,?,?,?,?,?)',
        [email, nombre, apellido, req.body.acepta_promos ? 1 : 0,
          limpiar(req.body.region_interes, 40) || null, limpiar(req.body.origen, 60) || null]);
      usuario = await uno('SELECT * FROM usuarios WHERE id = ?', [ins.insertId]);
    }
    // Si ya existía, le mandamos el link que corresponda sin revelar que la cuenta existe.
    const tipo = usuario.email_confirmado ? 'ingresar' : 'confirmar';
    const link = await crearLink(usuario.id, tipo);
    await (tipo === 'confirmar' ? mailConfirmar(usuario, link) : mailIngresar(usuario, link));
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Ingresar con el mail: manda un link de un solo uso.
r.post('/ingresar', limitar(6, 15), async (req, res, next) => {
  try {
    const email = limpiar(req.body.email, 190).toLowerCase();
    if (!EMAIL.test(email)) return res.status(400).json({ error: 'Revisá el mail: no parece válido.' });
    const usuario = await uno('SELECT * FROM usuarios WHERE email = ?', [email]);
    if (usuario) {
      const tipo = usuario.email_confirmado ? 'ingresar' : 'confirmar';
      const link = await crearLink(usuario.id, tipo);
      await (tipo === 'confirmar' ? mailConfirmar(usuario, link) : mailIngresar(usuario, link));
    }
    // Misma respuesta exista o no la cuenta.
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// El link del mail: confirma, abre la sesión y vuelve a la app.
r.get('/link', async (req, res, next) => {
  try {
    const usuario = await usarLink(req.query.token);
    if (!usuario) return res.redirect('/#/ingresar?link=vencido');
    await iniciarSesion(res, usuario.id, req.get('user-agent'));
    res.redirect(usuario.tipo === 'confirmar' ? '/#/bienvenida' : '/#/explorar');
  } catch (e) { next(e); }
});

r.post('/salir', async (req, res, next) => {
  try { await cerrarSesion(req, res); res.json({ ok: true }); } catch (e) { next(e); }
});

r.get('/yo', (req, res) => {
  if (!req.usuario) return res.json({ usuario: null });
  const { id, email, nombre, apellido, rol, email_confirmado: confirmado, acepta_promos: promos } = req.usuario;
  res.json({ usuario: { id, email, nombre, apellido, rol, confirmado: !!confirmado, promos: !!promos } });
});

export default r;
