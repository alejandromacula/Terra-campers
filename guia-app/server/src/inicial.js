// Carga los datos privados del primer arranque: cuenta de administrador, locador, camioneta y póliza.
// Nunca pisa lo que ya está cargado: después todo se cambia desde el panel.
import fs from 'node:fs/promises';
import { pool, uno } from './db.js';
import { config } from './config.js';
import { cifrarClave, claveValida } from './clave.js';
import { limpiarConfig, limpiarPoliza } from './contrato-datos.js';

export async function cargarInicial() {
  let x;
  try { x = JSON.parse(await fs.readFile(config.archivoInicial, 'utf8')); } catch (e) {
    if (e.code !== 'ENOENT') console.error(`No se pudo leer ${config.archivoInicial}: ${e.message}`);
    return;
  }
  const a = x.admin;
  if (a?.email && claveValida(a.clave)) {
    const email = a.email.trim().toLowerCase();
    const u = await uno('SELECT clave_hash FROM usuarios WHERE email = ?', [email]);
    if (!u?.clave_hash) {
      await pool.query(`INSERT INTO usuarios (email, nombre, apellido, rol, email_confirmado, confirmado_en, clave_hash) VALUES (?,?,?,'admin',1,UTC_TIMESTAMP(),?)
        ON DUPLICATE KEY UPDATE rol = 'admin', email_confirmado = 1, clave_hash = VALUES(clave_hash)`, [email, a.nombre || 'Administrador', a.apellido || '', await cifrarClave(a.clave)]);
      console.log(`Cuenta de administrador lista: ${email}`);
    }
  }
  if (x.config && !(await uno('SELECT 1 FROM configuracion WHERE id = 1'))) {
    await pool.query('INSERT INTO configuracion (id, datos) VALUES (1, ?)', [JSON.stringify(limpiarConfig(x.config))]);
  }
  if (x.poliza && !(await uno('SELECT 1 FROM polizas LIMIT 1'))) {
    const p = limpiarPoliza(x.poliza);
    await pool.query('INSERT INTO polizas (desde, hasta, datos) VALUES (?,?,?)', [p.desde, p.hasta, JSON.stringify(p)]);
  }
}
