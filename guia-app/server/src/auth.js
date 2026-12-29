import crypto from 'node:crypto';
import { pool, uno } from './db.js';
import { config } from './config.js';
import { cifrarClave, claveValida } from './clave.js';

export const COOKIE = 'tc_sesion';

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const aleatorio = () => crypto.randomBytes(32).toString('base64url');

// Link de un solo uso para confirmar la cuenta o ingresar. En la base solo se guarda el hash.
export async function crearLink(usuarioId, tipo) {
  const token = aleatorio();
  const expira = new Date(Date.now() + config.linkHoras * 3600e3);
  await pool.query('INSERT INTO links_mail (usuario_id, token_hash, tipo, expira_en) VALUES (?,?,?,?)',
    [usuarioId, sha256(token), tipo, expira]);
  return `${config.baseUrl}/api/auth/link?token=${token}`;
}

// Consume el link: devuelve el usuario o null si no existe, ya se usó o venció.
export async function usarLink(token) {
  if (!token || typeof token !== 'string' || token.length > 100) return null;
  const fila = await uno(
    `SELECT l.id, l.tipo, l.usuario_id FROM links_mail l
     WHERE l.token_hash = ? AND l.usado_en IS NULL AND l.expira_en > UTC_TIMESTAMP()`, [sha256(token)]);
  if (!fila) return null;
  const [r] = await pool.query('UPDATE links_mail SET usado_en = UTC_TIMESTAMP() WHERE id = ? AND usado_en IS NULL', [fila.id]);
  if (r.affectedRows !== 1) return null;
  // Cualquier link que llegó al mail prueba que el mail es del usuario: lo marca confirmado.
  const usuario = await uno('SELECT * FROM usuarios WHERE id = ?', [fila.usuario_id]);
  if (!usuario.email_confirmado) {
    const rol = config.adminEmails.includes(usuario.email) ? 'admin' : usuario.rol;
    await pool.query('UPDATE usuarios SET email_confirmado = 1, confirmado_en = UTC_TIMESTAMP(), rol = ? WHERE id = ?', [rol, usuario.id]);
  }
  return { ...usuario, tipo: fila.tipo };
}

export async function iniciarSesion(res, usuarioId, userAgent) {
  const id = aleatorio();
  const expira = new Date(Date.now() + config.sesionDias * 86400e3);
  await pool.query('INSERT INTO sesiones (id_hash, usuario_id, expira_en, user_agent) VALUES (?,?,?,?)',
    [sha256(id), usuarioId, expira, (userAgent || '').slice(0, 255)]);
  await pool.query('UPDATE usuarios SET ultimo_login = UTC_TIMESTAMP() WHERE id = ?', [usuarioId]);
  res.cookie(COOKIE, id, {
    httpOnly: true, sameSite: 'lax', secure: config.baseUrl.startsWith('https://'), expires: expira, path: '/',
  });
}

// Los mails de ADMIN_EMAILS entran con ADMIN_CLAVE. Se crean o actualizan al arrancar.
export async function prepararAdmins() {
  if (!config.adminClave) return;
  if (!claveValida(config.adminClave)) { console.warn('ADMIN_CLAVE tiene que tener al menos 8 caracteres: no se usa.'); return; }
  const hash = await cifrarClave(config.adminClave);
  for (const email of config.adminEmails) {
    await pool.query(`INSERT INTO usuarios (email, nombre, rol, email_confirmado, confirmado_en, clave_hash) VALUES (?, 'Administrador', 'admin', 1, UTC_TIMESTAMP(), ?)
      ON DUPLICATE KEY UPDATE rol = 'admin', email_confirmado = 1, clave_hash = VALUES(clave_hash)`, [email, hash]);
  }
}

export async function cerrarSesion(req, res) {
  const id = req.cookies?.[COOKIE];
  if (id) await pool.query('DELETE FROM sesiones WHERE id_hash = ?', [sha256(id)]);
  res.clearCookie(COOKIE, { path: '/' });
}

// Middleware: carga req.usuario si hay una sesión válida.
export async function cargarUsuario(req, _res, next) {
  try {
    const id = req.cookies?.[COOKIE];
    if (id) {
      req.usuario = await uno(
        `SELECT u.id, u.email, u.nombre, u.apellido, u.rol, u.email_confirmado, u.acepta_promos, u.region_interes
         FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
         WHERE s.id_hash = ? AND s.expira_en > UTC_TIMESTAMP()`, [sha256(id)]);
      // Última conexión: se anota como mucho cada 5 minutos y nunca frena el pedido.
      if (req.usuario) {
        pool.query(`UPDATE usuarios SET ultima_actividad = UTC_TIMESTAMP() WHERE id = ?
          AND (ultima_actividad IS NULL OR ultima_actividad < UTC_TIMESTAMP() - INTERVAL 5 MINUTE)`, [req.usuario.id])
          .catch((e) => console.error('ultima_actividad:', e.message));
      }
    }
    next();
  } catch (e) { next(e); }
}

export function requiereSesion(req, res, next) {
  if (!req.usuario) return res.status(401).json({ error: 'Necesitás entrar con tu mail.' });
  next();
}

// Roles: viajero (por defecto), operador (Terra Campers: reservas, más adelante) y admin.
export const requiereRol = (...roles) => (req, res, next) => {
  if (!req.usuario) return res.status(401).json({ error: 'Necesitás entrar con tu mail.' });
  if (!roles.includes(req.usuario.rol)) return res.status(403).json({ error: 'No tenés permiso para esto.' });
  next();
};

// Límite simple de pedidos por IP para registro e ingreso (evita abuso del envío de mails).
const intentos = new Map();
export function limitar(maximo, minutos) {
  return (req, res, next) => {
    // Con baseUrl: varias rutas terminan en "/" y si no compartirían la cuenta.
    const clave = `${req.ip}:${req.method}:${req.baseUrl}${req.path}`;
    const ahora = Date.now();
    const lista = (intentos.get(clave) || []).filter((t) => ahora - t < minutos * 60e3);
    if (lista.length >= maximo) return res.status(429).json({ error: 'Demasiados intentos. Probá de nuevo en unos minutos.' });
    lista.push(ahora);
    intentos.set(clave, lista);
    next();
  };
}
