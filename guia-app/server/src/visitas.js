// Quién es cada visitante y cuándo empieza una visita nueva.
// - Una visita sigue siendo la misma hasta que pasa media hora sin uso, aunque se cierre la app, se abra otra pestaña o se entre por otro link.
// - Un navegador donde alguien entró con su cuenta (o confirmó el mail de una guía) queda asociado a esa persona, también sin la sesión
//   abierta y para lo que hizo antes. Así el teléfono y la computadora de la misma cuenta son una sola persona.
import crypto from 'node:crypto';
import { pool, uno } from './db.js';

const PAUSA = 30 * 60; // segundos
export const INTERNOS = '(SELECT visitante FROM internos)';
/* La persona de una visita: su cuenta o, si no se sabe quién es, el navegador. */
export const persona = (v = 'v') => `COALESCE(CONCAT('u', ${v}.usuario_id), ${v}.visitante)`;

// Desde que alguien del equipo entra con su cuenta, ese navegador queda marcado y no cuenta, tampoco lo que hizo antes.
export const marcarInterno = (visitante) => pool.query('INSERT IGNORE INTO internos (visitante, creado_en) VALUES (?, UTC_TIMESTAMP())', [visitante]);

// Los avisos se guardan de a uno: dos pestañas que mandan a la vez no pueden abrir dos visitas.
let fila = Promise.resolve();
const deAUno = (f) => { const r = fila.then(f); fila = r.catch(() => {}); return r; };

// Une las visitas de una misma persona separadas por menos de media hora. Queda la primera, con los pasos de las otras.
async function juntar(donde = '1 = 1', params = []) {
  const [l] = await pool.query(`SELECT v.id, ${persona()} quien, v.origen, v.inicio, v.fin, v.instalada, v.visitante IN ${INTERNOS} interno FROM visitas v WHERE ${donde} ORDER BY v.inicio, v.fin, v.id`, params);
  const abierta = new Map(); let unidas = 0;
  for (const x of l) {
    const k = `${x.quien} ${x.interno}`; const a = abierta.get(k);
    if (!a || x.inicio - a.fin >= PAUSA * 1000) { abierta.set(k, x); continue; }
    if (x.fin > a.fin) a.fin = x.fin;
    if (a.origen === 'directo') a.origen = x.origen;
    a.instalada = Math.max(a.instalada, x.instalada);
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      await c.query('UPDATE eventos SET visita_id = ? WHERE visita_id = ?', [a.id, x.id]);
      await c.query('UPDATE visitas SET fin = ?, origen = ?, instalada = ? WHERE id = ?', [a.fin, a.origen, a.instalada, a.id]);
      await c.query('DELETE FROM visitas WHERE id = ?', [x.id]);
      await c.commit(); unidas++;
    } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
  }
  return unidas;
}

async function asociar(visitante, usuario) {
  const antes = await uno('SELECT usuario_id FROM navegadores WHERE visitante = ?', [visitante]);
  if (antes?.usuario_id === usuario) return;
  await pool.query('INSERT INTO navegadores (visitante, usuario_id) VALUES (?,?) ON DUPLICATE KEY UPDATE usuario_id = VALUES(usuario_id)', [visitante, usuario]);
  await pool.query('UPDATE visitas SET usuario_id = ? WHERE visitante = ? AND usuario_id IS NULL', [usuario, visitante]);
  await juntar('v.usuario_id = ?', [usuario]);
}
/* Cuando alguien abre el link que le llegó al mail se sabe de quién es el navegador que pidió la guía. */
export const asociarPorMail = (visitante, usuario) => deAUno(async () => {
  const u = await uno('SELECT rol FROM usuarios WHERE id = ?', [usuario]);
  if (u?.rol === 'viajero' && !await uno('SELECT 1 FROM navegadores WHERE visitante = ?', [visitante])) await asociar(visitante, usuario);
});

/* Devuelve el id de la visita a la que van estos pasos; si no hay una abierta, la crea. */
export const visitaDe = (visitante, cuenta, { origen, aparato, instalada, segundos }) => deAUno(async () => {
  if (cuenta) await asociar(visitante, cuenta);
  const usuario = cuenta ?? (await uno('SELECT usuario_id FROM navegadores WHERE visitante = ?', [visitante]))?.usuario_id ?? null;
  // Quien estuvo leyendo un rato largo avisa recién al final: ese tiempo no es una pausa.
  const pausa = PAUSA + Math.min(3600, segundos);
  const a = await uno(`SELECT v.id FROM visitas v WHERE ${usuario ? 'v.usuario_id = ?' : 'v.usuario_id IS NULL AND v.visitante = ?'} AND v.fin > UTC_TIMESTAMP() - INTERVAL ? SECOND
    AND (v.visitante IN ${INTERNOS}) = (? IN ${INTERNOS}) ORDER BY v.fin DESC LIMIT 1`, [usuario ?? visitante, pausa, visitante]);
  if (a) {
    await pool.query("UPDATE visitas SET fin = UTC_TIMESTAMP(), origen = IF(origen = 'directo', ?, origen), instalada = GREATEST(instalada, ?) WHERE id = ?", [origen, instalada, a.id]);
    return a.id;
  }
  const id = crypto.randomUUID();
  await pool.query('INSERT INTO visitas (id, visitante, usuario_id, origen, dispositivo, instalada, inicio, fin) VALUES (?,?,?,?,?,?, UTC_TIMESTAMP(), UTC_TIMESTAMP())', [id, visitante, usuario, origen, aparato, instalada]);
  return id;
});

/* Una sola vez: ordena lo que se había medido antes de estas reglas. La fila 5 de configuracion anota que ya se hizo. */
export async function ordenarVisitas() {
  if (await uno('SELECT 1 FROM configuracion WHERE id = 5')) return;
  // Primero los mails confirmados y después las cuentas, que son más seguras y pisan a los otros.
  await pool.query(`INSERT INTO navegadores (visitante, usuario_id) SELECT g.visitante, g.usuario_id FROM pedidos_guia g JOIN usuarios u ON u.id = g.usuario_id
    WHERE g.visitante IS NOT NULL AND g.confirmado_en IS NOT NULL AND u.rol = 'viajero' ORDER BY g.id ON DUPLICATE KEY UPDATE usuario_id = VALUES(usuario_id)`);
  await pool.query('INSERT INTO navegadores (visitante, usuario_id) SELECT v.visitante, v.usuario_id FROM visitas v WHERE v.usuario_id IS NOT NULL ORDER BY v.inicio ON DUPLICATE KEY UPDATE usuario_id = VALUES(usuario_id)');
  await pool.query('UPDATE visitas v JOIN navegadores n ON n.visitante = v.visitante SET v.usuario_id = n.usuario_id WHERE v.usuario_id IS NULL');
  const n = await juntar();
  await pool.query("INSERT INTO configuracion (id, datos) VALUES (5, '{\"visitas_ordenadas\":true}')");
  console.log(`Estadísticas: ${n} visitas repetidas se unieron con la que les corresponde`);
}
