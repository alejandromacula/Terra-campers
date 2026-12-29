// Dejar la app en la pantalla de inicio del teléfono. En Android el navegador ofrece hacerlo solo; en iPhone hay que mostrar los pasos.
import { ico } from './iconos.js';
import { estado } from './estado.js';
import { medir } from './medir.js';

const CLAVE = 'tc-instalar'; // cuándo cerró el aviso
const ESPERA = 7 * 86400e3; // si lo cierra, vuelve a aparecer a la semana
let pedido = null;
let instalada = false;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedido = e; });
window.addEventListener('appinstalled', () => { instalada = true; pedido = null; medir('instalar', 'instalada'); quitarAvisos(); });

const ua = navigator.userAgent;
const enApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const esAndroid = /Android/.test(ua);
const esInstagram = /Instagram|FBAN|FBAV|FB_IAB/.test(ua);

export const puedeInstalar = () => !instalada && !enApp() && (esIOS || esAndroid || !!pedido);
const cerrado = () => { try { return Date.now() - Number(localStorage.getItem(CLAVE) || 0) < ESPERA; } catch { return false; } };
const quitarAvisos = () => document.querySelectorAll('#instalar-app,.renglon[data-instalar-app]').forEach((x) => x.remove());

/* Aviso de Explorar. */
export function avisoInstalar() {
  if (!puedeInstalar() || cerrado()) return '';
  return `<aside class="instalar" id="instalar-app" aria-label="Agregar al inicio"><img src="/icons/blanco-192.png" alt="" width="44" height="44">
    <div><b>Agregala a tu inicio</b><span>Queda como una aplicación y abre sin señal</span></div>
    <button class="btn btn-chico btn-cta" data-instalar-app>Agregar</button><button class="cerrar" data-cerrar-instalar aria-label="Cerrar">×</button></aside>`;
}
/* Renglón para Perfil y para la pantalla de la guía descargada: no se puede cerrar. */
export function renglonInstalar() {
  if (!puedeInstalar()) return '';
  return `<button class="renglon" data-instalar-app>${ico.bajar}<span><b>Agregar al inicio</b><span class="chico">Te queda como una aplicación en el teléfono</span></span>${ico.flecha}</button>`;
}

function pasos() {
  if (esInstagram) {
    return ['Instagram no deja agregarla desde acá. Primero abrila en tu navegador:', [
      'Tocá los <b>tres puntos</b> (···) de arriba a la derecha.',
      `Elegí <b>Abrir en el navegador</b>${esIOS ? ' o <b>Abrir en Safari</b>' : ' o <b>Abrir en Chrome</b>'}.`,
      'Ahí volvé a tocar <b>Agregar</b> en el aviso de Explorar.']];
  }
  if (esIOS) {
    return ['Son tres toques:', [
      `Tocá <b>Compartir</b> <span class="tecla">${ico.compartir}</span>. Si no lo ves, está dentro de los tres puntos (···).`,
      `Bajá y elegí <b>Agregar a inicio</b> <span class="tecla">${ico.mas}</span>.`,
      `Tocá <b>Agregar</b>, arriba a la derecha.${estado.usuario ? ' La primera vez que la abras, entrá de nuevo con tu cuenta.' : ''}`]];
  }
  return ['Son tres toques:', [
    'Tocá el <b>menú</b> del navegador (⋮), arriba a la derecha.',
    'Elegí <b>Agregar a la pantalla principal</b> o <b>Instalar aplicación</b>.',
    'Confirmá con <b>Instalar</b> o <b>Agregar</b>.']];
}

async function pedir() {
  medir('instalar', 'abrio');
  if (pedido) {
    const p = pedido; pedido = null; // el navegador permite usarlo una sola vez
    p.prompt();
    await p.userChoice.catch(() => {});
    return;
  }
  const [intro, lista] = pasos();
  document.querySelector('dialog.hoja')?.remove();
  const $d = document.createElement('dialog');
  $d.className = 'hoja';
  $d.setAttribute('aria-labelledby', 'inst-t');
  $d.innerHTML = `<div class="form"><div class="cabecera"><h2 id="inst-t">Agregala a tu inicio</h2><button type="button" class="cerrar" aria-label="Cerrar">×</button></div>
    <p>${intro}</p><ol class="pasos-instalar">${lista.map((x) => `<li><span>${x}</span></li>`).join('')}</ol>
    <button type="button" class="btn btn-cta ancho" data-listo>Entendido</button></div>`;
  document.body.append($d);
  $d.addEventListener('close', () => $d.remove());
  $d.addEventListener('click', (e) => { if (e.target === $d || e.target.closest('.cerrar,[data-listo]')) $d.close(); });
  $d.showModal();
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-instalar-app]')) pedir();
  else if (e.target.closest('[data-cerrar-instalar]')) { try { localStorage.setItem(CLAVE, Date.now()); } catch { /* sin almacenamiento */ } document.getElementById('instalar-app')?.remove(); }
});
