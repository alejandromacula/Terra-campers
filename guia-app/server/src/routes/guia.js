// La guía en PDF a cambio del mail. No crea sesión: quien deja el mail queda como contacto, sin contraseña.
import { Router } from 'express';
import fs from 'node:fs';
import { pool } from '../db.js';
import { limitar } from '../auth.js';
import { config } from '../config.js';
import { hayMail, mandar, mailGuia } from '../mail.js';

const r = Router();
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,180}\.[^\s@]{2,}$/;
const hayPdf = () => fs.existsSync(config.archivoGuia);

r.get('/', (_req, res) => res.json({ pdf: hayPdf() }));

r.post('/', limitar(20, 15), async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > 190) return res.status(400).json({ error: 'Revisá el mail, parece que falta algo.' });
    if (!hayPdf()) return res.status(404).json({ error: 'La guía en PDF no está disponible en este momento.' });
    const promos = req.body.acepta_promos ? 1 : 0;
    // La respuesta es la misma exista o no la cuenta. Solo se suma el permiso de promos, nunca se quita desde acá.
    await pool.query(`INSERT INTO usuarios (email, nombre, acepta_promos, origen) VALUES (?, '', ?, ?)
      ON DUPLICATE KEY UPDATE acepta_promos = GREATEST(acepta_promos, VALUES(acepta_promos))`,
    [email, promos, String(req.body.origen || '').trim().slice(0, 60) || 'guia-pdf']);
    const mail = await hayMail();
    if (mail) mandar(mailGuia(email));
    res.json({ ok: true, mail });
  } catch (e) { next(e); }
});

r.get('/guia-terra-campers.pdf', (_req, res) => {
  if (!hayPdf()) return res.status(404).json({ error: 'No existe.' });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="guia-terra-campers.pdf"', 'Cache-Control': 'public, max-age=3600' });
  fs.createReadStream(config.archivoGuia).pipe(res);
});

export default r;
