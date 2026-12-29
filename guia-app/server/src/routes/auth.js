import { Router } from 'express';
import { pool, uno } from '../db.js';
import { crearLink, usarLink, iniciarSesion, cerrarSesion, limitar, requiereSesion } from '../auth.js';
import { config } from '../config.js';
import { problemaDelMail } from '../correo.js';
import { cifrarClave, claveCorrecta, claveValida, CLAVE_MINIMA } from '../clave.js';
import { hayMail, mandar, mailConfirmar, mailIngresar } from '../mail.js';

const r = Router();
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,180}\.[^\s@]{2,}$/;
const limpiar = (s, max) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, max);

// Qué puede hacer la pantalla de ingreso: sin mail configurado no se ofrece recuperar la cuenta.
r.get('/opciones', async (_req, res, next) => { try { res.json({ mail: await hayMail() }); } catch (e) { next(e); } });

// Registro: nombre, apellido, mail y contraseña. Entra en el momento, sin esperar ningún mail.
r.post('/registro', limitar(10, 15), async (req, res, next) => {
  try {
    const email = limpiar(req.body.email, 190).toLowerCase();
    const nombre = limpiar(req.body.nombre, 80);
    const apellido = limpiar(req.body.apellido, 80);
    const problema = problemaDelMail(email);
    if (problema) return res.status(400).json({ error: problema });
    if (!nombre) return res.status(400).json({ error: 'Escribí tu nombre.' });
    if (!claveValida(req.body.clave)) return res.status(400).json({ error: `La contraseña tiene que tener al menos ${CLAVE_MINIMA} caracteres.` });

    const previo = await uno('SELECT * FROM usuarios WHERE email = ?', [email]);
    // Una cuenta que quedó a medias (nunca confirmada y sin contraseña) se puede volver a registrar.
    // También quien solo dejó el mail para bajar una guía (sin nombre ni contraseña), aunque lo haya confirmado.
    const aMedias = previo && !previo.clave_hash && previo.rol === 'viajero' && (!previo.email_confirmado || !previo.nombre);
    if ((previo && !aMedias) || config.adminEmails.includes(email)) {
      return res.status(409).json({ error: 'Ya hay una cuenta con ese mail. Entrá con tu contraseña.' });
    }
    const clave = await cifrarClave(req.body.clave);
    const datos = [nombre, apellido, req.body.acepta_promos ? 1 : 0, limpiar(req.body.region_interes, 40) || null, clave];
    let id = previo?.id;
    if (aMedias) await pool.query('UPDATE usuarios SET nombre = ?, apellido = ?, acepta_promos = ?, region_interes = ?, clave_hash = ?, email_confirmado = 0, confirmado_en = NULL WHERE id = ?', [...datos, id]);
    else {
      const [ins] = await pool.query('INSERT INTO usuarios (nombre, apellido, acepta_promos, region_interes, clave_hash, email, origen) VALUES (?,?,?,?,?,?,?)',
        [...datos, email, limpiar(req.body.origen, 60) || null]);
      id = ins.insertId;
    }
    await iniciarSesion(res, id, req.get('user-agent'));
    if (await hayMail()) mandar(crearLink(id, 'confirmar').then((link) => mailConfirmar({ email, nombre }, link)));
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya hay una cuenta con ese mail. Entrá con tu contraseña.' });
    next(e);
  }
});

r.post('/ingresar', limitar(10, 15), async (req, res, next) => {
  try {
    const email = limpiar(req.body.email, 190).toLowerCase();
    const usuario = await uno('SELECT id, clave_hash FROM usuarios WHERE email = ?', [email]);
    if (!(await claveCorrecta(req.body.clave, usuario?.clave_hash))) return res.status(401).json({ error: 'El mail o la contraseña no coinciden.' });
    await iniciarSesion(res, usuario.id, req.get('user-agent'));
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Olvidé mi contraseña: manda un link de un solo uso (solo si hay mail configurado).
r.post('/recuperar', limitar(6, 15), async (req, res, next) => {
  try {
    if (!(await hayMail())) return res.status(400).json({ error: 'Escribinos por WhatsApp o Instagram y te ayudamos a recuperar la cuenta.' });
    const email = limpiar(req.body.email, 190).toLowerCase();
    if (!EMAIL.test(email)) return res.status(400).json({ error: 'Revisá el mail: no parece válido.' });
    const usuario = await uno('SELECT * FROM usuarios WHERE email = ?', [email]);
    if (usuario) mandar(crearLink(usuario.id, 'ingresar').then((link) => mailIngresar(usuario, link)));
    // Misma respuesta exista o no la cuenta.
    res.json({ ok: true });
  } catch (e) { next(e); }
});

r.put('/clave', requiereSesion, limitar(10, 15), async (req, res, next) => {
  try {
    const u = await uno('SELECT clave_hash FROM usuarios WHERE id = ?', [req.usuario.id]);
    // Quien entró con un link del mail en los últimos 15 minutos puede cambiarla sin la anterior.
    const porLink = await uno("SELECT 1 FROM links_mail WHERE usuario_id = ? AND tipo = 'ingresar' AND usado_en > UTC_TIMESTAMP() - INTERVAL 15 MINUTE", [req.usuario.id]);
    if (u.clave_hash && !porLink && !(await claveCorrecta(req.body.actual, u.clave_hash))) return res.status(400).json({ error: 'La contraseña actual no es correcta.' });
    if (!claveValida(req.body.nueva)) return res.status(400).json({ error: `La contraseña tiene que tener al menos ${CLAVE_MINIMA} caracteres.` });
    await pool.query('UPDATE usuarios SET clave_hash = ? WHERE id = ?', [await cifrarClave(req.body.nueva), req.usuario.id]);
    await pool.query('DELETE FROM sesiones WHERE usuario_id = ?', [req.usuario.id]);
    await iniciarSesion(res, req.usuario.id, req.get('user-agent'));
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// El link del mail: confirma, abre la sesión y vuelve a la app.
r.get('/link', async (req, res, next) => {
  try {
    const usuario = await usarLink(req.query.token);
    if (!usuario) return res.redirect('/#/perfil?link=vencido');
    await iniciarSesion(res, usuario.id, req.get('user-agent'));
    res.redirect(usuario.tipo === 'confirmar' ? '/#/explorar' : '/#/perfil?clave=nueva');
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
