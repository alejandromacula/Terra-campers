// Elegir y preparar fotos: se achican en el teléfono y se vuelven a grabar, así no viajan los datos ocultos (como la ubicación).
const LADO = 1600;
const PESO = 900e3; // muchos servidores cortan los envíos de más de 1 MB
export const MAXIMO = 5;

async function abrir(archivo) {
  if (window.createImageBitmap) { try { return await createImageBitmap(archivo, { imageOrientation: 'from-image' }); } catch { /* sigue con <img> */ } }
  const url = URL.createObjectURL(archivo);
  try { const i = new Image(); i.src = url; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}
/* Devuelve un JPEG de hasta 1600 px y 900 KB de lado. */
export async function preparar(archivo) {
  let im;
  try { im = await abrir(archivo); } catch { throw new Error(`No pudimos abrir "${archivo.name}". Probá con otra foto.`); }
  const w = im.naturalWidth || im.width; const h = im.naturalHeight || im.height;
  const f = Math.min(1, LADO / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * f)); c.height = Math.max(1, Math.round(h * f));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
  im.close?.();
  for (const q of [0.84, 0.74, 0.62, 0.5, 0.36]) {
    const b = await new Promise((ok) => { c.toBlob(ok, 'image/jpeg', q); });
    if (b && b.size < PESO) return b;
  }
  throw new Error('Esa foto es demasiado pesada. Probá con otra.');
}
export async function subir(comentario, blob) {
  let r;
  try { r = await fetch(`/api/comentarios/${comentario}/fotos`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'image/jpeg' }, body: blob }); } catch { throw new Error('Se cortó la conexión.'); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'No se pudo subir la foto.');
}
