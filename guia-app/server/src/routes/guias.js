// Las guías en PDF a cambio del mail. No crea sesión: quien deja el mail queda como contacto, sin contraseña.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { pool, uno } from '../db.js';
import { aleatorio, limitar, sha256 } from '../auth.js';
import { config } from '../config.js';
import { hayMail, mandar, mailGuia } from '../mail.js';

// Mismos id que public/js/guias.js.
const NOMBRES = {
  pueblos: 'Pueblos de Buenos Aires', 'siete-lagos': 'Siete Lagos y Bariloche', comarca: 'El Bolsón, Esquel y Los Alerces', 'ruta-40': 'Patagonia por la Ruta 40', costa: 'La costa patagónica',
  'tierra-del-fuego': 'Tierra del Fuego', norte: 'Salta y Jujuy', litoral: 'Iberá, misiones e Iguazú', cuyo: 'San Juan, La Rioja y Mendoza', cordoba: 'Sierras de Córdoba',
};
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,180}\.[^\s@]{2,}$/;
const archivo = (id) => {
  if (!Object.hasOwn(NOMBRES, id)) return null;
  const f = path.join(config.carpetaGuias, `${id}.pdf`);
  return fs.existsSync(f) ? f : null;
};

const r = Router();

// El link que llega al mail: abrirlo confirma que el mail es de esa persona y lleva al PDF. No abre la sesión.
r.get('/mail/:token', limitar(60, 15), async (req, res, next) => {
  try {
    const p = await uno('SELECT id, usuario_id, guia FROM pedidos_guia WHERE token_hash = ?', [sha256(String(req.params.token))]);
    if (!p || !archivo(p.guia)) return res.redirect('/#/guia/pueblos');
    // Algunos servicios de mail revisan los links antes que la persona: piden HEAD, que no confirma.
    if (req.method === 'GET') {
      await pool.query('UPDATE pedidos_guia SET confirmado_en = UTC_TIMESTAMP() WHERE id = ? AND confirmado_en IS NULL', [p.id]);
      await pool.query('UPDATE usuarios SET email_confirmado = 1, confirmado_en = UTC_TIMESTAMP() WHERE id = ? AND email_confirmado = 0 AND clave_hash IS NULL', [p.usuario_id]);
    }
    res.set('Cache-Control', 'no-store');
    return res.redirect(`/api/guias/${p.guia}.pdf`);
  } catch (e) { return next(e); }
});

r.get('/:id.pdf', (req, res) => {
  const f = archivo(req.params.id);
  if (!f) return res.status(404).json({ error: 'No existe.' });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="terra-campers-${req.params.id}.pdf"`, 'Cache-Control': 'public, max-age=3600' });
  res.sendFile(f);
});

r.get('/:id', (req, res) => res.json({ pdf: !!archivo(req.params.id) }));

r.post('/:id', limitar(20, 15), async (req, res, next) => {
  try {
    const { id } = req.params;
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!EMAIL.test(email)) return res.status(400).json({ error: 'Revisá el mail, parece que falta algo.' });
    if (!archivo(id)) return res.status(404).json({ error: 'Esta guía no está disponible en este momento.' });
    // La respuesta es la misma exista o no la cuenta, y nunca cambia los datos de una que ya existe.
    const origen = [`guia-${id}`, String(req.body.origen || '').trim()].filter(Boolean).join(' ').slice(0, 60);
    await pool.query("INSERT INTO usuarios (email, nombre, origen) VALUES (?, '', ?) ON DUPLICATE KEY UPDATE email = email", [email, origen]);
    const mail = await hayMail();
    const token = aleatorio();
    const u = await uno('SELECT id FROM usuarios WHERE email = ?', [email]);
    const [p] = await pool.query('INSERT INTO pedidos_guia (usuario_id, guia, token_hash, origen, pedido_en) VALUES (?,?,?,?, UTC_TIMESTAMP())',
      [u.id, id, sha256(token), String(req.body.origen || '').trim().slice(0, 60) || 'directo']);
    if (mail) mandar(mailGuia(email, { id, nombre: NOMBRES[id], token }).then(() => pool.query('UPDATE pedidos_guia SET mail_enviado = 1 WHERE id = ?', [p.insertId])));
    res.json({ ok: true, mail });
  } catch (e) { next(e); }
});

export default r;
