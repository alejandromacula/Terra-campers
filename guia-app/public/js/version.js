// Mantiene la app al día. En el teléfono, volver a abrirla muchas veces retoma la pantalla que quedó en memoria sin cargar
// nada: por eso, cada vez que aparece en pantalla, compara su versión con la del servidor y, si hay una nueva, se recarga sola.
import { origenActual } from './medir.js';

const MIA = document.querySelector('meta[name=version]')?.content || '';
const PROBADA = 'tc-version-probada';
const CADA = 30 * 60e3;
let nueva = ''; // versión que falta cargar
let mezclada = false; // algún archivo salió de lo guardado porque la conexión estaba lenta
let escribiendo = false; // hay algo cargado en un formulario: no se pierde por actualizar
let tareas = 0;
let ultima = 0;

/* Mientras dura (por ejemplo, guardar lugares sin señal) no se recarga. */
export async function sinRecargar(f) { tareas++; try { return await f(); } finally { tareas--; } }

function recargar() {
  // Una sola vez por versión: si algo en el medio sigue entregando la vieja, no queda recargando sin parar.
  try { if (sessionStorage.getItem(PROBADA) === nueva) { nueva = ''; return false; } sessionStorage.setItem(PROBADA, nueva); } catch { return false; }
  origenActual(); // deja anotado de dónde vino antes de recargar
  location.reload();
  return true;
}
const sePuede = () => nueva && !tareas && !escribiendo && !document.querySelector('dialog[open]');

async function revisar(aplicar) {
  if (!MIA || !navigator.onLine) return;
  ultima = Date.now();
  try {
    const r = await fetch('/api/version', { cache: 'no-store' });
    const { version } = r.ok ? await r.json() : {};
    if (!version || version === MIA) return;
    nueva = version;
  } catch { return; } // sin señal se sigue con lo guardado
  navigator.serviceWorker?.getRegistration().then((s) => s?.update()).catch(() => {});
  if (aplicar && sePuede()) recargar();
}

/* Al cambiar de pantalla: devuelve true si se está recargando para tomar la versión nueva. */
export function alCambiarDePantalla() {
  escribiendo = false;
  return sePuede() ? recargar() : false;
}

export function mantenerAlDia() {
  for (const t of ['input', 'change', 'click']) document.addEventListener(t, (e) => { if (e.target.closest?.('form')) escribiendo = true; }, true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisar(true); });
  addEventListener('pageshow', (e) => { if (e.persisted) revisar(true); });
  // Con la app abierta mucho tiempo (el panel en la computadora) se toma al pasar a otra pantalla.
  setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - ultima > CADA) revisar(false); }, 60e3);
  revisar(true);

  if (!('serviceWorker' in navigator)) return;
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'archivo-guardado') mezclada = true; });
  navigator.serviceWorker.startMessages?.();
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && mezclada) { mezclada = false; nueva = `${MIA}+`; if (sePuede()) recargar(); } });
  const registrar = () => navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
  if (document.readyState === 'complete') registrar(); else addEventListener('load', registrar);
}
