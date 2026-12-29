// Interruptores del panel: { fotos_visibles, guias_publicadas: [ids] }. Van en su propia fila de configuracion
// (1: datos y precios, 2: seguro, 3: mail, 4: estos, 5: visitas ya ordenadas).
import { json, pool, uno } from './db.js';

const FILA = 4;
export async function leerAjustes() {
  const f = await uno('SELECT datos FROM configuracion WHERE id = ?', [FILA]);
  const d = f ? json(f.datos) : {};
  return { fotos_visibles: !!d.fotos_visibles, guias_publicadas: Array.isArray(d.guias_publicadas) ? d.guias_publicadas : [] };
}
export async function guardarAjustes(cambios) {
  const d = JSON.stringify({ ...await leerAjustes(), ...cambios });
  await pool.query('INSERT INTO configuracion (id, datos) VALUES (?, ?) ON DUPLICATE KEY UPDATE datos = VALUES(datos)', [FILA, d]);
}
