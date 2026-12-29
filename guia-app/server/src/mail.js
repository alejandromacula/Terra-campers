import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { config } from './config.js';
import { pool, uno, json } from './db.js';

// La cuenta de Gmail se conecta desde el panel (Admin > Mail). Si no, se usa el SMTP del .env.
// La contraseña de aplicación se guarda cifrada con una clave que sale de DB_PASSWORD, así una copia de la base sola no alcanza.
const llave = () => crypto.scryptSync(config.db.password || 'sin-clave', 'terra-campers-mail', 32);
function cifrar(texto) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', llave(), iv);
  return Buffer.concat([iv, c.update(texto, 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}
function descifrar(dato) {
  const b = Buffer.from(dato, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', llave(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8');
}
const gmail = (usuario, clave) => ({ host: 'smtp.gmail.com', port: 465, secure: true, connectionTimeout: 15e3, greetingTimeout: 15e3, socketTimeout: 30e3, auth: { user: usuario, pass: clave } });
const crear = (opciones, from) => ({ from, envio: nodemailer.createTransport(opciones) });

let actual; // undefined = todavía no se leyó; null = no hay mail configurado
async function transporte() {
  if (actual !== undefined) return actual;
  const f = await uno('SELECT datos FROM configuracion WHERE id = 3');
  if (f) {
    const { usuario, clave } = json(f.datos);
    try { return (actual = crear(gmail(usuario, descifrar(clave)), `Terra Campers <${usuario}>`)); } catch {
      console.error('No se pudo leer la clave de Gmail (¿cambió DB_PASSWORD?). Conectala de nuevo desde el panel.');
    }
  }
  const s = config.smtp;
  actual = s.host && s.user && s.password ? crear({ host: s.host, port: s.port, secure: s.secure, auth: { user: s.user, pass: s.password } }, s.from) : null;
  return actual;
}
export const hayMail = async () => !!(await transporte());

export async function estadoMail() {
  const f = await uno('SELECT datos FROM configuracion WHERE id = 3');
  return { conectado: await hayMail(), usuario: f ? json(f.datos).usuario : '' };
}
// Prueba la cuenta contra Gmail y solo la guarda si funciona.
export async function conectarGmail(usuario, clave) {
  await nodemailer.createTransport(gmail(usuario, clave)).verify();
  await pool.query('INSERT INTO configuracion (id, datos) VALUES (3, ?) ON DUPLICATE KEY UPDATE datos = VALUES(datos)', [JSON.stringify({ usuario, clave: cifrar(clave) })]);
  actual = undefined;
}
export async function desconectarGmail() {
  await pool.query('DELETE FROM configuracion WHERE id = 3');
  actual = undefined;
}
export function motivo(e) {
  if (e.code === 'EAUTH') return 'Gmail rechazó la clave. Tiene que ser la contraseña de aplicación de 16 letras, no la de tu cuenta.';
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNREFUSED'].includes(e.code)) return 'El servidor no pudo llegar a Gmail. Puede que el hosting bloquee el envío de mails (puerto 465).';
  return 'Gmail no aceptó el envío. Probá de nuevo en unos minutos.';
}
// Los avisos nunca frenan lo que se estaba haciendo.
export const mandar = (promesa) => promesa.catch((e) => console.error('No se pudo enviar el mail:', e.code || '', e.message));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fecha = (f) => f.split('-').reverse().join('/');

function plantilla({ titulo, texto, boton, link, pie }) {
  // HTML simple y compatible con clientes de mail: tablas e estilos en línea.
  return `<!doctype html><html lang="es"><body style="margin:0;background:#050D09;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#EEF2EC">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:520px;background:#0E1E15;border:1px solid #23392B;border-radius:20px" cellpadding="0" cellspacing="0">
<tr><td style="padding:32px 28px 8px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#FF9A62;font-weight:bold">Terra Campers</td></tr>
<tr><td style="padding:8px 28px 0;font-size:26px;line-height:30px;font-weight:bold">${titulo}</td></tr>
<tr><td style="padding:14px 28px 0;font-size:16px;line-height:24px;color:#C2CCC5">${texto}</td></tr>
<tr><td style="padding:26px 28px"><a href="${link}" style="display:inline-block;background:#F0702A;color:#1A0B03;text-decoration:none;font-weight:bold;font-size:16px;padding:15px 26px;border-radius:14px">${boton}</a></td></tr>
<tr><td style="padding:0 28px 30px;font-size:13px;line-height:19px;color:#85918A">${pie}<br><br>Si el botón no funciona, copiá este link en el navegador:<br><span style="color:#A9B5AC;word-break:break-all">${link}</span></td></tr>
</table></td></tr></table></body></html>`;
}

export async function enviar(para, asunto, html, textoPlano) {
  const t = await transporte();
  if (!t) {
    // Los links abren la cuenta: solo se muestran en el log fuera de producción.
    if (!config.produccion) console.log(`\n[mail sin SMTP] Para: ${para}\nAsunto: ${asunto}\n${textoPlano}\n`);
    return;
  }
  await t.envio.sendMail({ from: t.from, to: para, subject: asunto, html, text: textoPlano });
}

export function mailConfirmar(usuario, link) {
  const html = plantilla({
    titulo: usuario.nombre ? `Hola, ${esc(usuario.nombre)}` : 'Tu cuenta está lista',
    texto: 'Confirmá tu mail para poder recuperarla si te olvidás la contraseña.',
    boton: 'Confirmar mi mail',
    link,
    pie: `El link vence en ${config.linkHoras} horas. Si no te registraste, ignorá este mail.`,
  });
  return enviar(usuario.email, 'Confirmá tu mail · Terra Campers', html,
    `Confirmá tu mail: ${link}`);
}

export function mailIngresar(usuario, link) {
  const html = plantilla({
    titulo: 'Tu link para entrar',
    texto: 'Tocá el botón para entrar. Después podés elegir una contraseña nueva en Cuenta.',
    boton: 'Entrar',
    link,
    pie: `El link sirve una sola vez y vence en ${config.linkHoras} horas. Si no lo pediste, ignorá este mail.`,
  });
  return enviar(usuario.email, 'Tu link para entrar · Terra Campers', html, `Entrá a Terra Campers: ${link}`);
}

export function mailGuia(email) {
  const link = `${config.baseUrl}/api/guia/guia-terra-campers.pdf`;
  return enviar(email, 'La guía en PDF · Terra Campers', plantilla({
    titulo: 'Acá está la guía', texto: 'Los lugares para recorrer Argentina en camper, con dónde dormir y cómo está el camino. Bajala con wifi antes de salir.',
    boton: 'Bajar la guía', link, pie: `Si querés alquilar la camper, las fechas libres están en ${config.baseUrl}`,
  }), `La guía en PDF: ${link}`);
}

export const mailPrueba = (para) => enviar(para, 'Prueba de mail · Terra Campers', plantilla({
  titulo: 'Funciona', texto: 'Tu Gmail quedó conectado. Desde ahora la app manda los mails con esta cuenta.', boton: 'Abrir el panel', link: `${config.baseUrl}/#/admin`, pie: 'Este mail es una prueba.',
}), 'Tu Gmail quedó conectado.');

export async function mailReservaNueva({ id, nombre, desde, hasta }) {
  const [admins] = await pool.query("SELECT email FROM usuarios WHERE rol = 'admin'");
  const link = `${config.baseUrl}/#/admin/reservas/${id}`;
  const html = plantilla({ titulo: 'Nueva reserva', texto: `${esc(nombre)} pidió la camper del ${fecha(desde)} al ${fecha(hasta)}.`, boton: 'Ver la reserva', link, pie: 'Confirmala o cancelala desde el panel.' });
  for (const a of admins) await enviar(a.email, `Nueva reserva: ${nombre}, ${fecha(desde)} al ${fecha(hasta)}`, html, `${nombre} pidió la camper del ${fecha(desde)} al ${fecha(hasta)}: ${link}`);
}
export function mailReservaConfirmada({ email, nombre, desde, hasta, hora, lugar }) {
  const link = `${config.baseUrl}/#/camper`;
  const texto = `Tu reserva del ${fecha(desde)} al ${fecha(hasta)} está confirmada. El retiro es a las ${hora} h${lugar ? ` en ${lugar}` : ''}.`;
  return enviar(email, 'Tu reserva está confirmada · Terra Campers', plantilla({ titulo: `¡Listo, ${esc(nombre.split(' ')[0])}!`, texto: esc(texto), boton: 'Ver mi reserva', link, pie: 'Traé tu DNI y tu licencia: el contrato lo firmamos en papel ese día.' }), `${texto} ${link}`);
}
