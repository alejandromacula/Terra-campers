// Terra Campers. Router por hash y pantallas.
import { api } from './api.js';
import { ico, icoDato } from './iconos.js';
import {
  estado, cargarUsuario, cargarGuia, salirLocal, sincronizarViaje,
  enViaje, alternarEnViaje, usarViaje,
} from './estado.js';
import * as offline from './offline.js';
import * as alquileres from './alquileres.js';
import * as viaje from './viaje.js';
import { crearMapa, cercanos, km } from './mapa.js';

const $app = document.getElementById('app');
const $nav = document.getElementById('nav');
const $acciones = document.getElementById('tope-acciones');
const $aviso = document.getElementById('aviso');

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const img = (slot, chica = true) => `/img/${chica ? 't/' : ''}${encodeURIComponent(slot)}.webp`;
const foto = (slot, alt = '', chica = true, carga = 'lazy') => `<img src="${img(slot, chica)}" alt="${esc(alt)}" loading="${carga}" decoding="async">`;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let temporizadorAviso;
export function avisar(texto) {
  $aviso.textContent = texto;
  $aviso.hidden = false;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => { $aviso.hidden = true; }, 2600);
}

// Las fotos que todavía no existen se ocultan (sin manejadores en línea por la política de seguridad).
document.addEventListener('error', (e) => {
  if (e.target instanceof HTMLImageElement) e.target.classList.add('sin-foto');
}, true);

function leerRuta() {
  const [camino, consulta = ''] = (location.hash.replace(/^#/, '') || '/').split('?');
  const partes = camino.split('/').filter(Boolean);
  return { partes, params: new URLSearchParams(consulta) };
}
const ir = (ruta) => { if (location.hash === '#' + ruta) enrutar(); else location.hash = ruta; };

const mostrarError = ($el, texto) => { $el.textContent = texto; $el.hidden = false; };
const sinTildes = (t) => t.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
// Botones de la barra de arriba, propios de cada pantalla.
export const acciones = (html = '') => { $acciones.innerHTML = html; return $acciones; };

alquileres.preparar({ $app, esc, avisar, ir, estado });
viaje.preparar({ $app, esc, avisar, ir, estado, foto, plural, compartir, acciones, pintarNav });

// ---------- barra de navegación ----------
const SECCIONES = [
  ['inicio', 'Inicio', ico.inicio],
  ['lugares', 'Lugares', ico.explorar],
  ['reservar', 'Reservar', ico.camper],
  ['viaje', 'Mi viaje', ico.viaje],
  ['cuenta', 'Cuenta', ico.perfil],
];
const esAdmin = () => ['admin', 'operador'].includes(estado.usuario?.rol);
function pintarNav(actual) {
  $nav.hidden = false;
  $nav.style.setProperty('--n', SECCIONES.length + (esAdmin() ? 1 : 0));
  const n = estado.viaje.lugares.length;
  $nav.innerHTML = '<a class="marca" href="#/inicio" aria-label="Inicio"><img src="/marca/logo-blanco.png" alt="Terra Campers"></a>' +
    [...SECCIONES, ...(esAdmin() ? [['admin', 'Admin', ico.admin]] : [])].map(([id, nombre, icono]) => `<a href="#/${id}" ${actual === id ? 'aria-current="page"' : ''}>${icono}<span>${id === 'viaje' && n ? `${nombre} (${n})` : nombre}</span></a>`).join('');
}

// ---------- tarjetas reutilizables ----------
function tarjeta(L, d) {
  const dentro = enViaje(L.codigo);
  return `<article class="tarjeta">
    <a class="foto" href="#/lugar/${L.codigo}">${foto(L.fotos[0], L.titulo)}</a>
    <div class="cuerpo">
      <a href="#/lugar/${L.codigo}" class="enlace-titulo"><h3>${esc(L.titulo)}</h3></a>
      <span class="ubic">${esc(L.ubicacion)}${d === undefined ? '' : ` · a ${km(d)}`}</span>
      <div class="pie">${estadoPernocte(L)}
        <button class="btn btn-chico ${dentro ? 'btn-ok' : ''}" data-alternar="${L.codigo}" aria-pressed="${dentro}">${textoAlternar(dentro)}</button>
      </div>
    </div>
  </article>`;
}
const textoAlternar = (dentro) => (dentro ? `${ico.listo} En mi viaje` : `${ico.mas} Mi viaje`);
function estadoPernocte(L) {
  const p = L.iconos.find(([t]) => t === 'pernocte');
  if (!p) return '<span></span>';
  const [, est] = p;
  const texto = { ok: 'Se puede dormir', aviso: 'Dormir: ver detalle', no: 'No se puede dormir' }[est] || '';
  return `<span class="estado ${est === 'ok' ? 'ok' : est === 'aviso' ? 'aviso' : ''}">${texto}</span>`;
}

// Botones para sumar un lugar al viaje, en cualquier pantalla.
$app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-alternar]');
  if (!b) return;
  e.preventDefault();
  const codigo = b.dataset.alternar;
  const dentro = alternarEnViaje(codigo);
  $app.querySelectorAll(`[data-alternar="${codigo}"]`).forEach((x) => {
    x.setAttribute('aria-pressed', dentro);
    x.classList.toggle('btn-ok', dentro);
    x.innerHTML = textoAlternar(dentro);
  });
  avisar(dentro ? `Sumaste ${estado.porCodigo[codigo].titulo} a tu viaje` : 'Lo sacamos de tu viaje');
  pintarNav(leerRuta().partes[0]);
});

// ---------- instalar en el teléfono ----------
let pedidoInstalar = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedidoInstalar = e; });
const esInstalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const esInstagram = () => /Instagram|FBAN|FBAV|FB_IAB/.test(navigator.userAgent);

function bloqueInstalar() {
  if (esInstalada()) return '';
  if (esInstagram()) {
    return `<div class="instalar">${ico.compartir}<div><b>Estás dentro de Instagram.</b> Para guardarla en el teléfono, tocá los tres puntos (···) de arriba y elegí <b>Abrir en el navegador</b>.</div></div>`;
  }
  if (esIOS()) {
    return `<div class="instalar">${ico.compartir}<div><b>Instalala en el iPhone:</b> en Safari tocá <b>Compartir</b> y después <b>Agregar a inicio</b>.</div></div>`;
  }
  return `<div class="instalar" data-instalar hidden>${ico.bajar}<div><b>Instalala en el teléfono.</b> También abre sin señal.</div><button class="btn btn-chico btn-borde" data-accion="instalar">Instalar</button></div>`;
}
function activarInstalar() {
  const caja = $app.querySelector('[data-instalar]');
  if (!caja) return;
  const mostrar = () => { caja.hidden = !pedidoInstalar; };
  mostrar();
  window.addEventListener('beforeinstallprompt', mostrar, { once: true });
  caja.querySelector('[data-accion=instalar]')?.addEventListener('click', async () => {
    if (!pedidoInstalar) return;
    pedidoInstalar.prompt();
    await pedidoInstalar.userChoice.catch(() => {});
    pedidoInstalar = null;
    caja.hidden = true;
  });
}

// ---------- inicio ----------
const MUESTRA = ['AUS-06', 'NOR-13', 'LIT-04', 'CUY-04', 'AND-09', 'COR-14', 'AUS-14', 'NOR-19'];

async function vistaInicio() {
  const g = estado.guia;
  const muestra = MUESTRA.map((c) => estado.porCodigo[c]).filter(Boolean);
  $app.innerHTML = `<div class="pantalla">
    <section class="frente">${foto('portada', 'La camper estacionada en la ruta, con el Fitz Roy de fondo', false, 'eager')}
      <div class="info"><h1>Alquilá la camper y salí a la ruta</h1>
        <p id="precio">Mirá las fechas libres y pedí la tuya. No hace falta crear una cuenta.</p>
        <a class="btn btn-cta" href="#/reservar">Ver fechas</a></div></section>
    <section class="seccion"><div class="cabecera"><h2>Lugares para ir</h2><a href="#/lugares">Ver los ${g.lugares.length}</a></div>
      <div class="fila-scroll carrusel">${muestra.map((L) => `<a class="postal" href="#/lugar/${L.codigo}">${foto(L.fotos[0], '')}<b>${esc(L.titulo)}</b><span class="ubic">${esc(L.ubicacion)}</span></a>`).join('')}</div></section>
    <section class="seccion"><h2>Por zona</h2>
      <div class="zonas">${g.regiones.map((R) => `<a href="#/lugares?zona=${R.id}">${foto(R.img, '')}<b>${esc(R.nombre)}</b><span>${g.lugares.filter((L) => L.region === R.id).length} lugares</span></a>`).join('')}</div></section>
    <section class="seccion"><h2>Cómo se alquila</h2>
      <ol class="pasos-alquiler"><li><b>Pedís las fechas.</b> Con tu nombre, WhatsApp y mail alcanza.</li>
        <li><b>Te confirmamos.</b> Ahí completás los datos de quienes manejan, para el contrato y el seguro.</li>
        <li><b>La pasás a buscar.</b> Firmamos el contrato y te mostramos cómo funciona todo.</li></ol>
      <a class="btn" href="#/reservar">Ver fechas y precio</a></section>
    <a class="renglon" href="#/viaje"><span><b>${estado.viaje.lugares.length ? 'Seguir con mi viaje' : 'Armar un recorrido'}</b><span class="chico">${estado.viaje.lugares.length ? plural(estado.viaje.lugares.length, 'parada elegida', 'paradas elegidas') : 'Marcá de dónde salís y el mapa te muestra qué hay cerca.'}</span></span>${ico.flecha}</a>
    <a class="renglon" href="#/guia" id="renglon-guia" hidden><span><b>La guía en PDF</b><span class="chico">Los ${g.lugares.length} lugares en un archivo, gratis.</span></span>${ico.flecha}</a>
    ${bloqueInstalar()}
  </div>`;
  activarInstalar();
  // El precio y el PDF se suman cuando responde el servidor; sin señal la pantalla sirve igual.
  api('/pedidos/disponibilidad').then((d) => {
    const $p = $app.querySelector('#precio');
    if ($p && d.abiertas && d.precio_dia) $p.textContent = `${alquileres.plata(d.precio_dia, d.moneda)} por día. Mirá las fechas libres y pedí la tuya, sin crear una cuenta.`;
  }).catch(() => {});
  api('/guia').then((x) => { const $g = $app.querySelector('#renglon-guia'); if ($g) $g.hidden = !x.pdf; }).catch(() => {});
}

// ---------- la guía en PDF: página para el link de Instagram, solo pide el mail ----------
async function vistaGuia(params) {
  const origen = params.get('origen') || params.get('utm_source') || (esInstagram() ? 'instagram' : '');
  const n = estado.guia.lugares.length;
  let pdf = false;
  try { ({ pdf } = await api('/guia')); } catch { /* sin señal */ }
  $app.innerHTML = `<div class="pantalla angosta">
    <section class="frente frente-bajo">${foto('portada', '', false, 'eager')}<div class="info"><h1>${n} lugares para recorrer Argentina en camper</h1></div></section>
    ${pdf ? `<form class="form" id="pedir-guia" novalidate>
      <p class="bajada">Dónde dormir, cómo está el camino y dónde cargar nafta. Dejá tu mail y la bajás ahora.</p>
      <label class="campo"><span>Tu mail</span><input name="email" type="email" inputmode="email" autocomplete="email" required maxlength="190"></label>
      <label class="check"><input type="checkbox" name="acepta_promos"><span>Avisame cuando haya fechas libres o descuentos para alquilar la camper.</span></label>
      <p class="error" id="error" hidden></p>
      <button class="btn btn-cta ancho" type="submit">Bajar la guía</button></form>`
    : '<p class="bajada">La guía completa está acá en la web: buscá por zona o por nombre.</p>'}
    <a class="renglon" href="#/lugares"><span><b>Ver los lugares en la web</b><span class="chico">Con fotos y mapa, sin dejar ningún dato.</span></span>${ico.flecha}</a>
    <a class="renglon" href="#/reservar"><span><b>Alquilar la camper</b><span class="chico">Fechas libres y precio.</span></span>${ico.flecha}</a>
  </div>`;
  const form = $app.querySelector('#pedir-guia');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const $err = form.querySelector('#error');
    $err.hidden = true;
    if (!EMAIL.test(d.email.trim())) return mostrarError($err, 'Revisá el mail, parece que falta algo.');
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const x = await api('/guia', { metodo: 'POST', cuerpo: { email: d.email, acepta_promos: !!d.acepta_promos, origen } });
      form.innerHTML = `<h2>Ya la podés bajar</h2><a class="btn btn-cta ancho" href="/api/guia/guia-terra-campers.pdf" target="_blank" rel="noopener">${ico.bajar} Abrir el PDF</a>
        ${x.mail ? `<p class="chico">También te mandamos el link a ${esc(d.email.trim())}.</p>` : ''}`;
    } catch (er) { mostrarError($err, er.message); btn.disabled = false; }
  });
}

// ---------- cuenta: opcional ----------
function vistaCuenta(params) {
  if (estado.usuario) return vistaPerfil(params);
  const crear = params.get('crear') === '1';
  const vencido = params.get('link') === 'vencido';
  $app.innerHTML = `<div class="pantalla angosta">
    <div class="titulo"><h1>${crear ? 'Crear una cuenta' : 'Entrar'}</h1>
      <p class="bajada">${vencido ? 'Ese link ya se usó o venció. Entrá con tu contraseña o pedí otro.' : 'Es opcional. Sirve para ver tus viajes y reservas en otro teléfono.'}</p></div>
    <form class="form" id="cuenta" novalidate>
      <label class="campo"><span>Mail</span><input name="email" type="email" inputmode="email" autocomplete="${crear ? 'email' : 'username'}" required maxlength="190"></label>
      <label class="campo"><span>Contraseña${crear ? ' (8 caracteres o más)' : ''}</span><input name="clave" type="password" autocomplete="${crear ? 'new-password' : 'current-password'}" required maxlength="200"></label>
      <p class="error" id="error" hidden></p>
      <button class="btn btn-cta ancho" type="submit">${crear ? 'Crear cuenta' : 'Entrar'}</button>
      ${crear ? '' : '<button class="btn btn-plano" type="button" id="olvide">Olvidé mi contraseña</button>'}
      <a class="btn btn-plano" href="#/cuenta${crear ? '' : '?crear=1'}">${crear ? 'Ya tengo cuenta' : 'Crear una cuenta'}</a>
    </form>
    ${bloqueInstalar()}
  </div>`;
  activarInstalar();
  const form = $app.querySelector('#cuenta');
  const $err = form.querySelector('#error');
  const mail = () => new FormData(form).get('email').trim();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    $err.hidden = true;
    const clave = new FormData(form).get('clave');
    if (!EMAIL.test(mail())) return mostrarError($err, 'Revisá el mail, parece que falta algo.');
    if (crear ? clave.length < 8 : !clave) return mostrarError($err, crear ? 'La contraseña tiene que tener 8 caracteres o más.' : 'Escribí tu contraseña.');
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      await api(crear ? '/auth/registro' : '/auth/ingresar', { metodo: 'POST', cuerpo: { email: mail(), clave } });
      await cargarUsuario();
      await recuperarViaje();
      ir(esAdmin() ? '/admin' : '/cuenta');
    } catch (er) { mostrarError($err, er.message); btn.disabled = false; }
  });
  form.querySelector('#olvide')?.addEventListener('click', async () => {
    try {
      if (!(await api('/auth/opciones')).mail) return mostrarError($err, 'Escribinos por Instagram (@terracampers) y te ayudamos a entrar.');
      if (!EMAIL.test(mail())) return mostrarError($err, 'Escribí tu mail arriba y volvé a tocar.');
      await api('/auth/recuperar', { metodo: 'POST', cuerpo: { email: mail() } });
      form.innerHTML = `<h2>Revisá tu mail</h2><p>Si hay una cuenta con ${esc(mail())}, te llega un link para entrar y elegir otra contraseña. Dura 48 horas. Si no aparece, fijate en Spam.</p>`;
    } catch (er) { mostrarError($err, er.message); }
  });
}

// ---------- lugares ----------
const filtros = { region: '', texto: '', pernocte: false, mapa: false };
let mapaLugares = null;

function vistaLugares(params) {
  const g = estado.guia;
  if (params.has('zona')) filtros.region = estado.regiones[params.get('zona')] ? params.get('zona') : '';
  $app.innerHTML = `<div class="pantalla">
    <div class="titulo"><h1>Lugares</h1></div>
    <label class="campo buscador"><span class="sr">Buscar</span>${ico.buscar}<input type="search" id="buscar" placeholder="Pueblo, provincia o parque" value="${esc(filtros.texto)}" enterkeyhint="search"></label>
    <div class="fila-scroll" role="group" aria-label="Filtros">
      <button class="chip" data-pernocte aria-pressed="${filtros.pernocte}">Se puede dormir</button>
      <button class="chip" data-region="" aria-pressed="${!filtros.region}">Todas las zonas</button>
      ${g.regiones.map((R) => `<button class="chip" data-region="${R.id}" aria-pressed="${filtros.region === R.id}">${esc(R.nombre)}</button>`).join('')}
    </div>
    <div class="cabecera"><span class="chico" id="cuantos"></span><button class="btn btn-chico" id="ver-mapa" aria-pressed="${filtros.mapa}"></button></div>
    <div id="caja-mapa" hidden><div class="mapa" id="mapa"></div><div id="elegido"></div></div>
    <div class="grilla" id="grilla"></div>
  </div>`;
  const $ = (q) => $app.querySelector(q);
  let mapa = null;
  let pidiendo = false;
  const filtrar = () => {
    const t = sinTildes(filtros.texto.trim());
    return g.lugares.filter((L) =>
      (!filtros.region || L.region === filtros.region) &&
      (!filtros.pernocte || L.iconos.some(([a, b]) => a === 'pernocte' && b === 'ok')) &&
      (!t || sinTildes(`${L.titulo} ${L.ubicacion} ${L.bajada}`).includes(t)));
  };
  const pintar = async () => {
    const lista = filtrar();
    $('#cuantos').textContent = lista.length ? plural(lista.length, 'lugar', 'lugares') : 'No hay lugares con ese filtro.';
    $('#ver-mapa').innerHTML = filtros.mapa ? 'Ver lista' : `${ico.viaje} Ver mapa`;
    $('#caja-mapa').hidden = !filtros.mapa;
    $('#grilla').hidden = filtros.mapa;
    if (!filtros.mapa) { $('#grilla').innerHTML = lista.map((L) => tarjeta(L)).join(''); return; }
    $('#elegido').innerHTML = '';
    if (!mapa) {
      if (pidiendo) return;
      pidiendo = true;
      try {
        mapa = await crearMapa($('#mapa'), { alTocarLugar(codigo) {
          mapa.pintar({ paradas: [], elegido: codigo, cerca: filtrar().map((L) => L.codigo), lista: filtrar() });
          $('#elegido').innerHTML = tarjeta(estado.porCodigo[codigo]);
        } });
        mapaLugares = mapa;
      } catch (e) { avisar(e.message); }
      pidiendo = false;
      if (!mapa) return;
    }
    const ahora = filtrar();
    mapa.pintar({ lista: ahora, cerca: ahora.map((L) => L.codigo) });
    mapa.encuadrar(filtros.region || filtros.texto ? ahora.map((L) => L.coord).filter(Boolean) : []);
  };
  pintar();
  $('#buscar').addEventListener('input', (e) => { filtros.texto = e.target.value; pintar(); });
  $('#ver-mapa').addEventListener('click', (e) => { filtros.mapa = !filtros.mapa; e.currentTarget.setAttribute('aria-pressed', filtros.mapa); pintar(); });
  $app.querySelectorAll('[data-region]').forEach((b) => b.addEventListener('click', () => {
    filtros.region = b.dataset.region;
    history.replaceState(null, '', '#/lugares');
    $app.querySelectorAll('[data-region]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    pintar();
  }));
  $('[data-pernocte]').addEventListener('click', (e) => {
    filtros.pernocte = !filtros.pernocte;
    e.currentTarget.setAttribute('aria-pressed', filtros.pernocte);
    pintar();
  });
}

// ---------- ficha de un lugar ----------
async function vistaLugar(codigo) {
  const L = estado.porCodigo[codigo];
  if (!L) return vistaNoEncontrada();
  const dentro = enViaje(codigo);
  const creditos = L.fotos.map((slot) => estado.guia.creditos[slot]).filter(Boolean);
  const cerca = L.coord ? cercanos(L.coord, [codigo]).slice(0, 6) : [];
  $app.innerHTML = `<div class="pantalla">
    <header class="ficha-hero">${foto(L.fotos[0], L.titulo, false, 'eager')}</header>
    <div class="titulo"><h1>${esc(L.titulo)}</h1><span class="ubic">${esc(L.ubicacion)}</span><p class="bajada">${esc(L.bajada)}</p></div>
    <div class="acciones-ficha">
      <a class="btn btn-cta" href="#/reservar">Reservar la camper</a>
      <button class="btn ${dentro ? 'btn-ok' : ''}" data-alternar="${L.codigo}" aria-pressed="${dentro}">${textoAlternar(dentro)}</button>
    </div>
    <div class="ficha">
      <div class="principal">
        <div class="iconos">${L.iconos.map(([t, est, txt]) => `<div class="icono ${est}">${icoDato(t, est)}<span>${esc(txt)}</span></div>`).join('')}</div>
        ${L.bloques.map(([tit, txt]) => `<section class="bloque"><h2>${esc(tit)}</h2><p>${esc(txt)}</p></section>`).join('')}
        <figure class="galeria-grande">${foto(L.destacada.img, L.destacada.titulo, false)}
          <figcaption><b>${esc(L.destacada.titulo)}</b> <span>${esc(L.destacada.sub || '')}</span></figcaption></figure>
        <section class="cierre"><h2>${esc(L.fila.titulo)}</h2>
          <div class="galeria">${L.fila.items.map((it) => `<figure><div class="img">${foto(it.img, it.nombre)}</div><figcaption><b>${esc(it.nombre)}</b><span>${esc(it.texto)}</span></figcaption></figure>`).join('')}</div>
        </section>
        ${L.cierre.map(([tit, txt]) => `<section class="cierre"><h2>${esc(tit)}</h2><p>${esc(txt)}</p></section>`).join('')}
        ${creditos.length ? `<p class="credito">Fotos: ${creditos.map((c) => c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.autor)}</a> (${esc(c.licencia)})` : `${esc(c.autor)} (${esc(c.licencia)})`).join(' · ')}</p>` : ''}
      </div>
      <aside>
        <h2>Para llegar</h2>
        <dl class="datos">${L.datos.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        ${L.coord ? `<a class="btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${L.titulo}, ${L.ubicacion.replace(/ · /g, ', ')}, Argentina`)}" target="_blank" rel="noopener">Abrir en Google Maps</a>` : ''}
        <button class="btn" data-accion="guardar">${ico.bajar} <span id="txt-guardar">Guardar para ver sin señal</span></button>
      </aside>
    </div>
    ${cerca.length ? `<section class="seccion"><h2>Cerca de acá</h2><div class="fila-scroll carrusel">${cerca.map(({ L: x, d }) => `<a class="postal" href="#/lugar/${x.codigo}">${foto(x.fotos[0], '')}<b>${esc(x.titulo)}</b><span class="ubic">A ${km(d)} en línea recta</span></a>`).join('')}</div></section>` : ''}
  </div>`;
  window.scrollTo(0, 0);
  const $a = acciones(`<button class="btn btn-icono" data-accion="volver" aria-label="Volver">${ico.volver}</button><button class="btn btn-icono" data-accion="compartir" aria-label="Compartir">${ico.compartir}</button>`);
  $a.querySelector('[data-accion=volver]').addEventListener('click', () => (history.length > 1 ? history.back() : ir('/lugares')));
  $a.querySelector('[data-accion=compartir]').addEventListener('click', () => compartir(L.titulo, `${L.titulo}, ${L.ubicacion}`, `${location.origin}/#/lugar/${L.codigo}`));
  const $txt = $app.querySelector('#txt-guardar');
  $app.querySelector('[data-accion=guardar]').addEventListener('click', async () => {
    try {
      const r = await offline.descargar([L], (p) => { $txt.textContent = `Guardando ${Math.round(p * 100)}%`; });
      $txt.textContent = r.fallidas ? 'Faltaron fotos, probá de nuevo' : 'Guardado en el teléfono';
    } catch (e) { $txt.textContent = 'Guardar para ver sin señal'; avisar(e.message); }
  });
  if (await offline.guardado(L)) $txt.textContent = 'Guardado en el teléfono';
}

async function compartir(titulo, texto, url) {
  if (navigator.share) {
    try { await navigator.share({ title: titulo, text: texto, url }); } catch { /* cancelado */ }
    return;
  }
  try { await navigator.clipboard.writeText(`${texto}\n${url}`); avisar('Copiado para compartir'); } catch { avisar('No se pudo copiar'); }
}

// ---------- perfil ----------
async function vistaPerfil(params = new URLSearchParams()) {
  const u = estado.usuario;
  let viajes = [];
  try { viajes = (await api('/itinerarios')).itinerarios; } catch { /* sin señal */ }
  const nueva = params.get('clave') === 'nueva';
  $app.innerHTML = `<div class="pantalla angosta">
    <div class="titulo"><h1>${esc(`${u.nombre} ${u.apellido}`.trim() || 'Tu cuenta')}</h1><span class="chico">${esc(u.email)}</span></div>
    ${esAdmin() ? `<a class="renglon" href="#/admin"><b>Administración</b>${ico.flecha}</a>` : ''}
    <section class="panel"><h2>Viajes guardados</h2>
      ${viajes.length ? viajes.map((it) => `<button class="renglon" data-viaje="${it.id}"><span><b>${esc(it.nombre)}</b><span class="chico">${plural(it.lugares.length, 'parada', 'paradas')}${estado.viaje.id === it.id ? ', abierto ahora' : ''}</span></span>${ico.flecha}</button>`).join('')
      : '<p class="chico">No tenés viajes guardados.</p>'}
    </section>
    <form class="panel" id="cambiar-clave"><h2>${nueva ? 'Elegí una contraseña nueva' : 'Cambiar contraseña'}</h2>
      ${nueva ? '' : '<label class="campo"><span>Contraseña actual</span><input name="actual" type="password" autocomplete="current-password"></label>'}
      <label class="campo"><span>Contraseña nueva (8 caracteres o más)</span><input name="nueva" type="password" autocomplete="new-password" minlength="8"></label>
      <p class="error" id="error-clave" hidden></p><button class="btn">Guardar contraseña</button></form>
    ${bloqueInstalar()}
    <button class="btn" data-accion="borrar-offline">Borrar lo guardado sin señal</button>
    <button class="btn" data-accion="salir">Cerrar sesión</button>
  </div>`;
  activarInstalar();
  $app.querySelector('#cambiar-clave').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/auth/clave', { metodo: 'PUT', cuerpo: Object.fromEntries(new FormData(e.target)) });
      avisar('Contraseña guardada');
      if (nueva) ir('/cuenta'); else e.target.reset();
    } catch (er) { mostrarError($app.querySelector('#error-clave'), er.message); }
  });
  $app.querySelectorAll('[data-viaje]').forEach((b) => b.addEventListener('click', () => {
    usarViaje(viajes.find((x) => String(x.id) === b.dataset.viaje));
    ir('/viaje');
  }));
  $app.querySelector('[data-accion=borrar-offline]').addEventListener('click', async () => {
    if (!confirm('¿Borrar las fotos guardadas para ver sin señal?')) return;
    await caches.delete('tc-offline');
    avisar('Listo, se borraron');
  });
  $app.querySelector('[data-accion=salir]').addEventListener('click', async () => {
    try { await api('/auth/salir', { metodo: 'POST' }); } catch { /* igual se cierra acá */ }
    salirLocal();
    usarViaje({ nombre: 'Mi viaje', lugares: [] }); // queda guardado en la cuenta
    ir('/inicio');
  });
}

// ---------- administración ----------
async function vistaAdmin(params) {
  if (estado.usuario.rol !== 'admin') return vistaNoEncontrada();
  const q = params.get('q') || '';
  const pagina = Number(params.get('pagina')) || 1;
  $app.innerHTML = '<div class="pantalla"><p class="chico">Cargando…</p></div>';
  let r, lista;
  try {
    [r, lista] = await Promise.all([api('/admin/resumen'), api(`/admin/usuarios?q=${encodeURIComponent(q)}&pagina=${pagina}`)]);
  } catch (e) { $app.innerHTML = `<div class="pantalla"><p class="error">${esc(e.message)}</p></div>`; return; }
  const fecha = (f) => (f ? new Date(f).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
  // Última conexión: la más reciente entre el inicio de sesión y el último uso de la app.
  const ultima = (x) => [x.ultimo_login, x.ultima_actividad].filter(Boolean).map((f) => new Date(f)).sort((a, b) => b - a)[0];
  const hace = (d) => {
    if (!d) return 'Nunca';
    const min = Math.round((Date.now() - d) / 60e3);
    if (min < 10) return 'Ahora';
    if (min < 60) return `Hace ${min} min`;
    if (min < 1440) return `Hace ${Math.round(min / 60)} h`;
    const dias = Math.round(min / 1440);
    return dias < 60 ? `Hace ${plural(dias, 'día', 'días')}` : `Hace ${Math.round(dias / 30)} meses`;
  };
  const ROLES = ['viajero', 'operador', 'admin'];
  const formEditar = (x) => `<form class="panel" data-editar="${x.id}">
      <h2>Datos de la cuenta</h2>
      <div class="form-dos">
        <label class="campo"><span>Nombre</span><input name="nombre" value="${esc(x.nombre)}" required maxlength="80"></label>
        <label class="campo"><span>Apellido</span><input name="apellido" value="${esc(x.apellido)}" maxlength="80"></label>
        <label class="campo"><span>Mail</span><input name="email" type="email" value="${esc(x.email)}" required maxlength="190"></label>
        <label class="campo"><span>Rol</span><select name="rol">${ROLES.map((rol) => `<option ${x.rol === rol ? 'selected' : ''}>${rol}</option>`).join('')}</select></label>
      </div>
      <label class="check"><input type="checkbox" name="email_confirmado" ${x.email_confirmado ? 'checked' : ''}><span>Mail confirmado</span></label>
      <label class="check"><input type="checkbox" name="acepta_promos" ${x.acepta_promos ? 'checked' : ''}><span>Acepta promos</span></label>
      <p class="error" hidden></p>
      <button class="btn">Guardar datos</button>
    </form>
    <form class="panel" data-clave="${x.id}">
      <h2>Contraseña</h2>
      <p class="chico">${x.tiene_clave ? 'Tiene contraseña.' : 'Todavía no tiene contraseña: no puede entrar hasta que le pongas una.'}
        Al cambiarla se cierran sus sesiones abiertas${x.id === estado.usuario.id ? ' (la tuya actual sigue abierta)' : ''}.</p>
      <label class="campo"><span>Contraseña nueva (mínimo 8 caracteres)</span><input name="clave" type="text" autocomplete="off" minlength="8" maxlength="200" required></label>
      <p class="error" hidden></p>
      <button class="btn">Poner contraseña</button>
    </form>
    ${x.id === estado.usuario.id ? '' : `<div class="panel"><h2>Sesiones y cuenta</h2>
      <p class="chico">${plural(Number(x.sesiones), 'sesión abierta', 'sesiones abiertas')} · alta ${fecha(x.creado_en)} · zona ${esc(x.region_interes || '—')} · origen ${esc(x.origen || '—')}</p>
      <div class="fila-acciones">
        <button class="btn btn-chico btn-borde" data-cerrar="${x.id}" ${Number(x.sesiones) ? '' : 'disabled'}>Cerrar sus sesiones</button>
        <button class="btn btn-chico btn-borde" data-borrar="${x.id}">Borrar cuenta</button>
      </div></div>`}`;
  $app.innerHTML = `<div class="pantalla">
    <div class="titulo"><h1>Usuarios</h1></div>${alquileres.solapas('usuarios')}
    <div class="resumen resumen-5">
      <div><b>${r.total}</b><span>registrados</span></div><div><b>${r.confirmados}</b><span>confirmados</span></div>
      <div><b>${r.promos}</b><span>aceptan promos</span></div><div><b>${r.ultimos7}</b><span>nuevos (7 días)</span></div>
      <div><b>${r.activos7}</b><span>activos (7 días)</span></div></div>
    <form class="cabecera" id="buscar-admin"><label class="campo" style="flex:1"><span>Buscar por mail o nombre</span><input name="q" value="${esc(q)}"></label>
      <a class="btn btn-chico btn-borde" href="/api/admin/usuarios.csv" download>Exportar CSV</a></form>
    <div class="tabla-caja"><table class="tabla"><thead><tr><th>Nombre</th><th>Mail</th><th>Rol</th><th>Última conexión</th><th>Confirmó</th><th>Contraseña</th><th>Alta</th><th></th></tr></thead>
      <tbody>${lista.usuarios.map((x) => `<tr><td>${esc(x.nombre)} ${esc(x.apellido)}${x.id === estado.usuario.id ? ' <span class="estado">vos</span>' : ''}</td><td>${esc(x.email)}</td>
        <td>${esc(x.rol)}</td>
        <td title="${fecha(ultima(x))}">${hace(ultima(x))}<br><span class="chico">${fecha(ultima(x))}</span></td>
        <td>${x.email_confirmado ? '<span class="estado ok">Sí</span>' : '<span class="estado aviso">No</span>'}</td>
        <td>${x.tiene_clave ? 'Sí' : '<span class="estado aviso">Sin clave</span>'}</td>
        <td>${fecha(x.creado_en)}</td>
        <td><button class="btn btn-chico btn-borde" data-abrir="${x.id}">Administrar</button></td></tr>
        <tr data-detalle="${x.id}" hidden><td colspan="8">${formEditar(x)}</td></tr>`).join('')}</tbody></table></div>
    <div class="cabecera">${pagina > 1 ? `<a class="btn btn-chico" href="#/admin/usuarios?q=${encodeURIComponent(q)}&pagina=${pagina - 1}">Anterior</a>` : '<span></span>'}
      ${lista.usuarios.length === 50 ? `<a class="btn btn-chico" href="#/admin/usuarios?q=${encodeURIComponent(q)}&pagina=${pagina + 1}">Siguiente</a>` : ''}</div>
  </div>`;
  const recargar = () => vistaAdmin(params);
  $app.querySelector('#buscar-admin').addEventListener('submit', (e) => {
    e.preventDefault();
    ir(`/admin/usuarios?q=${encodeURIComponent(new FormData(e.target).get('q'))}`);
  });
  $app.querySelectorAll('[data-abrir]').forEach((b) => b.addEventListener('click', () => {
    const fila = $app.querySelector(`[data-detalle="${b.dataset.abrir}"]`);
    fila.hidden = !fila.hidden;
    b.textContent = fila.hidden ? 'Administrar' : 'Cerrar';
  }));
  $app.querySelectorAll('[data-editar]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    d.email_confirmado = !!d.email_confirmado;
    d.acepta_promos = !!d.acepta_promos;
    try {
      await api(`/admin/usuarios/${f.dataset.editar}`, { metodo: 'PUT', cuerpo: d });
      avisar('Datos guardados');
      if (Number(f.dataset.editar) === estado.usuario.id) await cargarUsuario();
      recargar();
    } catch (er) { mostrarError(f.querySelector('.error'), er.message); }
  }));
  $app.querySelectorAll('[data-clave]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api(`/admin/usuarios/${f.dataset.clave}/clave`, { metodo: 'PUT', cuerpo: { clave: new FormData(f).get('clave') } });
      avisar('Contraseña guardada');
      recargar();
    } catch (er) { mostrarError(f.querySelector('.error'), er.message); }
  }));
  $app.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('¿Cerrar todas las sesiones de esta cuenta? Va a tener que volver a entrar.')) return;
    try { await api(`/admin/usuarios/${b.dataset.cerrar}/sesiones`, { metodo: 'DELETE' }); avisar('Sesiones cerradas'); recargar(); } catch (er) { avisar(er.message); }
  }));
  $app.querySelectorAll('[data-borrar]').forEach((b) => b.addEventListener('click', async () => {
    const x = lista.usuarios.find((u) => String(u.id) === b.dataset.borrar);
    if (!confirm(`¿Borrar la cuenta de ${x.email}? Se borran sus viajes guardados. Las reservas quedan. No se puede deshacer.`)) return;
    try { await api(`/admin/usuarios/${x.id}`, { metodo: 'DELETE' }); avisar('Cuenta borrada'); recargar(); } catch (er) { avisar(er.message); }
  }));
}

function vistaNoEncontrada() {
  $app.innerHTML = '<div class="pantalla"><div class="titulo"><h1>Esa página no existe</h1></div><a class="btn btn-cta" href="#/inicio">Ir al inicio</a></div>';
}

function vistaSinConexion() {
  $app.innerHTML = `<div class="pantalla"><div class="titulo"><h1>No hay conexión</h1>
    <p class="bajada">Los lugares y viajes que guardaste en el teléfono se ven sin señal. Todavía no guardaste ninguno.</p></div>
    <button class="btn btn-cta" data-accion="reintentar">Probar de nuevo</button></div>`;
  $app.querySelector('[data-accion=reintentar]').addEventListener('click', () => location.reload());
}

// ---------- router ----------
// Direcciones de la versión anterior (links en mails e íconos ya instalados).
const ANTES = { '': 'inicio', bienvenida: 'inicio', explorar: 'lugares', ruta: 'viaje', camper: 'reservar', perfil: 'cuenta', ingresar: 'cuenta', 'revisa-tu-mail': 'cuenta' };

async function enrutar() {
  const { partes, params } = leerRuta();
  const [primera = '', arg] = partes;
  const seccion = ANTES[primera] ?? primera;
  acciones();
  viaje.cerrar();
  mapaLugares?.quitar(); mapaLugares = null;

  // El link para completar los datos de la reserva va sin menú.
  if (seccion === 'mis-datos') { $nav.hidden = true; return alquileres.vistaMisDatos(arg); }
  pintarNav(seccion === 'lugar' ? 'lugares' : seccion);
  if (seccion === 'reservar') return alquileres.vistaReservar();
  if (seccion === 'cuenta') return vistaCuenta(params);
  if (seccion === 'admin') {
    if (!esAdmin()) return estado.usuario ? vistaNoEncontrada() : vistaCuenta(params);
    return arg === 'usuarios' ? vistaAdmin(params) : (await alquileres.vistaPanel(partes)) || vistaNoEncontrada();
  }
  try { await cargarGuia(); } catch { return vistaSinConexion(); }
  switch (seccion) {
    case 'inicio': return vistaInicio();
    case 'guia': return vistaGuia(params);
    case 'lugares': return vistaLugares(params);
    case 'lugar': return vistaLugar(arg);
    case 'viaje': return viaje.vistaViaje();
    default: return vistaNoEncontrada();
  }
}

let ultimaSeccion = null;
window.addEventListener('hashchange', () => {
  const s = leerRuta().partes[0];
  enrutar().then(() => { if (s !== ultimaSeccion && s !== 'lugar') window.scrollTo(0, 0); ultimaSeccion = s; });
});

// Con cuenta y sin viaje en este teléfono, trae el último guardado; si hay uno en el teléfono, lo sube.
async function recuperarViaje() {
  if (!estado.usuario) return;
  if (estado.viaje.lugares.length) return sincronizarViaje();
  try {
    const { itinerarios } = await api('/itinerarios');
    if (itinerarios[0]) usarViaje(itinerarios[0]);
  } catch { /* sin señal */ }
}

async function iniciar() {
  await cargarUsuario();
  await recuperarViaje();
  await enrutar();
  ultimaSeccion = leerRuta().partes[0];
}
iniciar();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
