// La versión de la app sale del contenido de sus archivos: cambia sola con cada actualización, sin acordarse de subir un número.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function calcularVersion(raiz) {
  const h = crypto.createHash('sha256');
  const recorrer = (dir) => {
    for (const x of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const ruta = path.join(dir, x.name);
      if (ruta === path.join(raiz, 'img')) continue; // las fotos no cambian y pesan mucho
      if (x.isDirectory()) recorrer(ruta);
      else { h.update(path.relative(raiz, ruta)); h.update(fs.readFileSync(ruta)); }
    }
  };
  recorrer(raiz);
  return h.digest('hex').slice(0, 12);
}
