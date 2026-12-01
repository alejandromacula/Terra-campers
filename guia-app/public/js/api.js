// Llamadas al servidor. Devuelve el JSON o lanza un Error con el mensaje para mostrar.
export async function api(ruta, { metodo = 'GET', cuerpo } = {}) {
  let r;
  try {
    r = await fetch('/api' + ruta, {
      method: metodo,
      credentials: 'same-origin',
      headers: cuerpo ? { 'Content-Type': 'application/json' } : {},
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    const e = new Error('Sin conexión. Probá de nuevo cuando tengas señal.');
    e.sinConexion = true;
    throw e;
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(datos.error || 'Algo salió mal. Probá de nuevo.');
    e.status = r.status;
    throw e;
  }
  return datos;
}
