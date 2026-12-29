// Las guías en PDF a cambio del mail. No crea sesión: quien deja el mail queda como contacto, sin contraseña.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { pool } from '../db.js';
import { limitar } from '../auth.js';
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
    if (mail) mandar(mailGuia(email, { id, nombre: NOMBRES[id] }));
    res.json({ ok: true, mail });
  } catch (e) { next(e); }
});

export default r;
