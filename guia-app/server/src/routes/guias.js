// Las guías en PDF a cambio del mail. No hay una dirección fija para bajarlas: cada pedido recibe su propio link, que vence.
// Una guía sin publicar solo la ve el administrador. No crea sesión: quien deja el mail queda como contacto, sin contraseña.
import { asociarPorMail } from '../visitas.js';
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { pool, uno } from '../db.js';
import { aleatorio, limitar, requiereRol, sha256 } from '../auth.js';
import { guardarAjustes, leerAjustes } from '../ajustes.js';
import { config } from '../config.js';
import { problemaDelMail } from '../correo.js';
import { hayMail, mandar, mailGuia } from '../mail.js';
import { GUIAS } from '../../../public/js/guias-datos.js';

const archivo = (id) => {
  if (!Object.hasOwn(GUIAS, id)) return null;
  const f = path.join(config.carpetaGuias, `${id}.pdf`);
  return fs.existsSync(f) ? f : null;
};

const r = Router();

const LINKS = {
  web: { hash: 'baja_hash', usos: 'bajadas_web', tope: 5, horas: 24 },
  mail: { hash: 'token_hash', usos: 'bajadas_mail', tope: 10, horas: 30 * 24 },
};
const publicada = async (id) => (await leerAjustes()).guias_publicadas.includes(id);
const esAdmin = (req) => req.usuario?.rol === 'admin';

function mandarPdf(res, id) {
  res.set({
    'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="terra-campers-${id}.pdf"`,
    'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer',
  });
  // Sin descargas por partes: cada pedido es una descarga entera y se puede contar.
  return res.sendFile(archivo(id), { acceptRanges: false, cacheControl: false });
}
// Entrega el PDF y suma un uso, todo en una sola consulta para que dos pedidos a la vez no pasen el tope.
async function usarLink(tipo, token) {
  const L = LINKS[tipo];
  const hash = sha256(String(token));
  const p = await uno(`SELECT id, usuario_id, guia, visitante FROM pedidos_guia WHERE ${L.hash} = ?`, [hash]);
  if (!p || !archivo(p.guia)) return { p: null };
  const [x] = await pool.query(`UPDATE pedidos_guia SET ${L.usos} = ${L.usos} + 1 WHERE id = ? AND ${L.usos} < ? AND pedido_en > UTC_TIMESTAMP() - INTERVAL ? HOUR`, [p.id, L.tope, L.horas]);
  return { p, sirve: x.affectedRows === 1 };
}
const vencido = (res, p) => res.redirect(p ? `/#/guia/${p.guia}?link=vencido` : '/#/explorar');

// Algunos servicios de mail revisan los links antes que la persona: piden HEAD, que no cuenta ni confirma.
r.head(['/mail/:token', '/bajar/:token'], (_req, res) => res.status(204).end());

r.get('/bajar/:token', limitar(60, 15), async (req, res, next) => {
  try {
    const { p, sirve } = await usarLink('web', req.params.token);
    return sirve ? mandarPdf(res, p.guia) : vencido(res, p);
  } catch (e) { return next(e); }
});

// El link que llega al mail: abrirlo confirma que el mail es de esa persona y entrega el PDF. No abre la sesión.
r.get('/mail/:token', limitar(60, 15), async (req, res, next) => {
  try {
    const { p, sirve } = await usarLink('mail', req.params.token);
    if (!sirve) return vencido(res, p);
    await pool.query('UPDATE pedidos_guia SET confirmado_en = UTC_TIMESTAMP() WHERE id = ? AND confirmado_en IS NULL', [p.id]);
    await pool.query('UPDATE usuarios SET email_confirmado = 1, confirmado_en = UTC_TIMESTAMP() WHERE id = ? AND email_confirmado = 0 AND clave_hash IS NULL', [p.usuario_id]);
    if (p.visitante) asociarPorMail(p.visitante, p.usuario_id).catch((e) => console.error('estadísticas:', e.message));
    return mandarPdf(res, p.guia);
  } catch (e) { return next(e); }
});

// ---------- panel ----------
r.get('/', requiereRol('admin'), async (_req, res, next) => {
  try {
    const { guias_publicadas: si } = await leerAjustes();
    res.set('Cache-Control', 'no-store').json({ guias: Object.keys(GUIAS).map((id) => ({ id, publicada: si.includes(id), pdf: !!archivo(id) })) });
  } catch (e) { next(e); }
});
r.put('/:id', requiereRol('admin'), async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!archivo(id)) return res.status(404).json({ error: 'No existe.' });
    const si = (await leerAjustes()).guias_publicadas.filter((x) => x !== id);
    await guardarAjustes({ guias_publicadas: req.body.publicada ? [...si, id] : si });
    return res.json({ ok: true });
  } catch (e) { return next(e); }
});
r.get('/:id.pdf', requiereRol('admin'), (req, res) => (archivo(req.params.id) ? mandarPdf(res, req.params.id) : res.status(404).json({ error: 'No existe.' })));

// ---------- landing ----------
r.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const si = await publicada(id);
    res.set('Cache-Control', 'no-store').json({ pdf: !!archivo(id) && (si || esAdmin(req)), publicada: si });
  } catch (e) { next(e); }
});

r.post('/:id', limitar(100, 15), async (req, res, next) => {
  try {
    const { id } = req.params;
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!archivo(id) || !(esAdmin(req) || await publicada(id))) return res.status(404).json({ error: 'Esta guía no está disponible en este momento.' });
    const problema = problemaDelMail(email);
    if (problema) return res.status(400).json({ error: problema });
    // La respuesta es la misma exista o no la cuenta, y nunca cambia los datos de una que ya existe.
    const origen = [`guia-${id}`, String(req.body.origen || '').trim()].filter(Boolean).join(' ').slice(0, 60);
    await pool.query("INSERT INTO usuarios (email, nombre, origen) VALUES (?, '', ?) ON DUPLICATE KEY UPDATE email = email", [email, origen]);
    const mail = await hayMail();
    const token = aleatorio();
    const baja = aleatorio();
    const u = await uno('SELECT id FROM usuarios WHERE email = ?', [email]);
    const [p] = await pool.query('INSERT INTO pedidos_guia (usuario_id, guia, token_hash, origen, visitante, baja_hash, pedido_en) VALUES (?,?,?,?,?,?, UTC_TIMESTAMP())',
      [u.id, id, sha256(token), String(req.body.origen || '').trim().slice(0, 60) || 'directo', /^[0-9a-f-]{32,36}$/i.test(req.body.visitante) ? req.body.visitante : null, sha256(baja)]);
    if (mail) mandar(mailGuia(email, { id, nombre: GUIAS[id].nombre, token }).then(() => pool.query('UPDATE pedidos_guia SET mail_enviado = 1 WHERE id = ?', [p.insertId])));
    res.set('Cache-Control', 'no-store').json({ ok: true, mail, link: `/api/guias/bajar/${baja}` });
  } catch (e) { next(e); }
});

export default r;
