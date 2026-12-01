import nodemailer from 'nodemailer';
import { config } from './config.js';

const transporte = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.password } : undefined,
    })
  : null;

function plantilla({ titulo, texto, boton, link, pie }) {
  // HTML simple y compatible con clientes de mail: tablas e estilos en línea.
  return `<!doctype html><html lang="es"><body style="margin:0;background:#050D09;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#EEF2EC">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:520px;background:#0E1E15;border:1px solid #23392B;border-radius:20px" cellpadding="0" cellspacing="0">
<tr><td style="padding:32px 28px 8px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#FF9A62;font-weight:bold">Guía de Ruta · Terra Campers</td></tr>
<tr><td style="padding:8px 28px 0;font-size:26px;line-height:30px;font-weight:bold">${titulo}</td></tr>
<tr><td style="padding:14px 28px 0;font-size:16px;line-height:24px;color:#C2CCC5">${texto}</td></tr>
<tr><td style="padding:26px 28px"><a href="${link}" style="display:inline-block;background:#F0702A;color:#1A0B03;text-decoration:none;font-weight:bold;font-size:16px;padding:15px 26px;border-radius:14px">${boton}</a></td></tr>
<tr><td style="padding:0 28px 30px;font-size:13px;line-height:19px;color:#85918A">${pie}<br><br>Si el botón no funciona, copiá este link en el navegador:<br><span style="color:#A9B5AC;word-break:break-all">${link}</span></td></tr>
</table></td></tr></table></body></html>`;
}

async function enviar(para, asunto, html, textoPlano) {
  if (!transporte) {
    // Sin SMTP configurado (desarrollo): el link queda en el log del contenedor.
    console.log(`\n[mail sin SMTP] Para: ${para}\nAsunto: ${asunto}\n${textoPlano}\n`);
    return;
  }
  await transporte.sendMail({ from: config.smtp.from, to: para, subject: asunto, html, text: textoPlano });
}

export function mailConfirmar(usuario, link) {
  const html = plantilla({
    titulo: `Hola, ${usuario.nombre}`,
    texto: 'Confirmá tu mail para entrar gratis a la Guía de Ruta: 154 lugares para recorrer Argentina en camper, rutas armadas y dónde dormir.',
    boton: 'Confirmar mi mail',
    link,
    pie: `El link vence en ${config.linkHoras} horas. Si no te registraste, ignorá este mail.`,
  });
  return enviar(usuario.email, 'Confirmá tu mail · Guía de Ruta', html,
    `Hola, ${usuario.nombre}. Confirmá tu mail para entrar a la Guía de Ruta: ${link}`);
}

export function mailIngresar(usuario, link) {
  const html = plantilla({
    titulo: 'Tu link para entrar',
    texto: 'Tocá el botón para entrar a la Guía de Ruta. No hace falta contraseña.',
    boton: 'Entrar a la guía',
    link,
    pie: `El link sirve una sola vez y vence en ${config.linkHoras} horas. Si no lo pediste, ignorá este mail.`,
  });
  return enviar(usuario.email, 'Tu link para entrar · Guía de Ruta', html, `Entrá a la Guía de Ruta: ${link}`);
}
