// Hoja para registrarse o entrar. Se abre al querer guardar algo sin cuenta y, al terminar, hace lo que se había pedido.
import { api } from './api.js';
import { estado } from './estado.js';
import { medir } from './medir.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
let alEntrar = async () => {};
export function preparar(x) { alEntrar = x.alEntrar; }

/* Ejecuta la acción si hay cuenta; si no, primero pide registrarse. */
export function conCuenta(motivo, accion) {
  if (estado.usuario) { accion(); return; }
  abrir(motivo, accion);
}

export function camposCuenta(crear) {
  return `${crear ? `<div class="dos"><label class="campo"><span>Nombre</span><input name="nombre" autocomplete="given-name" required maxlength="80"></label>
    <label class="campo"><span>Apellido</span><input name="apellido" autocomplete="family-name" required maxlength="80"></label></div>` : ''}
    <label class="campo"><span>Mail</span><input name="email" type="email" inputmode="email" autocomplete="${crear ? 'email' : 'username'}" required maxlength="190"></label>
    <label class="campo"><span>Contraseña${crear ? ' (8 caracteres o más)' : ''}</span><input name="clave" type="password" autocomplete="${crear ? 'new-password' : 'current-password'}" required maxlength="200"></label>
    <p class="error" role="alert" hidden></p>`;
}

/* Valida y manda el formulario. Devuelve true si quedó con la sesión abierta. */
export async function enviarCuenta(form, crear) {
  const $err = form.querySelector('.error');
  const btn = form.querySelector('[type=submit]');
  const falla = (t) => { $err.textContent = t; $err.hidden = false; return false; };
  const d = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, k === 'clave' ? v : v.trim()]));
  $err.hidden = true;
  if (crear && (!d.nombre || !d.apellido)) return falla('Escribí tu nombre y apellido.');
  if (!EMAIL.test(d.email)) return falla('Revisá el mail, parece que falta algo.');
  if (crear ? d.clave.length < 8 : !d.clave) return falla(crear ? 'La contraseña tiene que tener 8 caracteres o más.' : 'Escribí tu contraseña.');
  btn.disabled = true;
  try {
    await api(crear ? '/auth/registro' : '/auth/ingresar', { metodo: 'POST', cuerpo: d });
    if (crear) medir('registro');
    await alEntrar();
    return true;
  } catch (e) { btn.disabled = false; return falla(e.message); }
}

function abrir(motivo, accion) {
  document.querySelector('dialog.hoja')?.remove();
  const $d = document.createElement('dialog');
  $d.className = 'hoja';
  document.body.append($d);
  const pintar = (crear) => {
    $d.innerHTML = `<form class="form" novalidate aria-labelledby="hoja-titulo"><div class="cabecera"><h2 id="hoja-titulo">${crear ? motivo : 'Entrar'}</h2><button type="button" class="cerrar" aria-label="Cerrar">×</button></div>
      ${crear ? '<p class="chico">Es gratis y lo ves después en cualquier teléfono.</p>' : ''}
      ${camposCuenta(crear)}<button class="btn btn-cta ancho" type="submit">${crear ? 'Registrarme' : 'Entrar'}</button>
      <button class="btn btn-plano" type="button" data-cambiar>${crear ? 'Ya tengo cuenta' : 'Crear una cuenta'}</button></form>`;
    $d.querySelector('.cerrar').addEventListener('click', () => $d.close());
    $d.querySelector('[data-cambiar]').addEventListener('click', () => pintar(!crear));
    $d.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (await enviarCuenta(e.target, crear)) { $d.close(); accion(); }
    });
  };
  pintar(true);
  $d.addEventListener('close', () => $d.remove());
  $d.addEventListener('click', (e) => { if (e.target === $d) $d.close(); });
  $d.showModal();
}
