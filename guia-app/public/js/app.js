// Terra Campers. Router por hash y pantallas.
import { alCambiarDePantalla, mantenerAlDia } from './version.js';
import { api } from './api.js';
import { ico } from './iconos.js';
import {
  estado, cargarUsuario, cargarGuia, salirLocal, sincronizarViaje,
  enViaje, alternarEnViaje, usarViaje, esFavorito, marcar, guardados, visitados, sincronizarMarcas,
} from './estado.js';
import * as alquileres from './alquileres.js';
import * as viaje from './viaje.js';
import * as lugar from './lugar.js';
import { crearMapa, cerrarChicos, mapaChico } from './mapa.js';
import { vistaGuia } from './guias.js';
import { vistaRecomendar } from './recomendar.js';
import * as cuenta from './cuenta.js';
import { limpiarDireccion, llegarPor, medir, verPantalla } from './medir.js';
import { vistaEstadisticas } from './estadisticas.js';
import { quizasRecorrido, recorrido } from './recorrido.js';
import { avisoInstalar, renglonInstalar } from './instalar.js';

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
  const partes = location.pathname.split('/').filter(Boolean);
  return { partes, params: new URLSearchParams(location.search) };
}
let ultimaSeccion = null;
// Rutas de verdad, sin #. Volver a dibujar la pantalla sin recargar la página.
function rutear() {
  if (alCambiarDePantalla()) return;
  limpiarDireccion();
  const s = leerRuta().partes[0];
  return enrutar().then(() => { if (s !== ultimaSeccion && s !== 'lugar') window.scrollTo(0, 0); ultimaSeccion = s; });
}
function navegar(ruta) {
  if (location.pathname + location.search !== ruta) history.pushState(null, '', ruta);
  return rutear();
}
const ir = navegar;

const mostrarError = ($el, texto) => { $el.textContent = texto; $el.hidden = false; };
const sinTildes = (t) => t.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
// Botones de la barra de arriba, propios de cada pantalla.
export const acciones = (html = '') => { $acciones.innerHTML = html; return $acciones; };

alquileres.preparar({ $app, esc, avisar, ir, estado });
viaje.preparar({ $app, esc, avisar, ir, estado, foto, plural, compartir, acciones, pintarNav });
lugar.preparar({ $app, esc, avisar, ir, foto, compartir, acciones, corazon: (c) => corazon(c), favorito: (c) => favorito(c, true), textoAlternar: (d, l) => textoAlternar(d, l) });
cuenta.preparar({ alEntrar: async () => { await cargarUsuario(); await Promise.all([recuperarViaje(), sincronizarMarcas()]); pintarNav(leerRuta().partes[0]); } });

// ---------- barra de navegación ----------
const SECCIONES = [
  ['explorar', 'Explorar', ico.buscar],
  ['viaje', 'Mi viaje', ico.viaje],
  ['reservar', 'Reservar', ico.camper],
  ['perfil', 'Perfil', ico.perfil],
];
const esAdmin = () => ['admin', 'operador'].includes(estado.usuario?.rol);
function pintarNav(actual) {
  $nav.hidden = false;
  $nav.style.setProperty('--n', SECCIONES.length + (esAdmin() ? 1 : 0));
  const n = estado.viaje.lugares.length;
  $nav.innerHTML = [...SECCIONES, ...(esAdmin() ? [['admin', 'Admin', ico.admin]] : [])].map(([id, nombre, icono]) => `<a href="/${id}" ${actual === id ? 'aria-current="page"' : ''}>${icono}<span>${id === 'viaje' && n ? `${nombre} (${n})` : nombre}</span></a>`).join('');
}

// ---------- tarjetas reutilizables ----------
const corazon = (codigo) => `<button class="corazon" data-corazon="${codigo}" aria-pressed="${esFavorito(codigo)}" aria-label="Agregar ${esc(estado.porCodigo[codigo].titulo)} a favoritos">${ico.corazon}</button>`;
// El mismo botón, con el texto a la vista: "Favorito" en las tarjetas y completo en la ficha.
const textoFavorito = (si, largo) => (si ? 'En favoritos' : largo ? 'Agregar a favoritos' : 'Favorito');
const favorito = (codigo, largo) => { const si = esFavorito(codigo); return `<button class="${largo ? 'btn' : 'corazon con-texto'}" data-corazon="${codigo}" ${largo ? 'data-largo' : ''} aria-pressed="${si}" aria-label="Agregar ${esc(estado.porCodigo[codigo].titulo)} a favoritos">${ico.corazon}<span>${textoFavorito(si, largo)}</span></button>`; };
function tarjeta(L) {
  const dentro = enViaje(L.codigo);
  return `<article class="tarjeta">${favorito(L.codigo)}
    <a class="foto" href="/lugar/${L.codigo}">${foto(L.fotos[0], L.titulo)}</a>
    <div class="cuerpo">
      <div class="linea"><a href="/lugar/${L.codigo}" class="enlace-titulo"><h3>${esc(L.titulo)}</h3></a></div>
      <span class="ubic">${esc(L.ubicacion.replaceAll(' · ', ', '))}</span>
      <div class="pie">${estadoPernocte(L)}
        <button class="btn btn-chico ${dentro ? 'btn-ok' : ''}" data-alternar="${L.codigo}" aria-pressed="${dentro}">${textoAlternar(dentro)}</button>
      </div>
    </div>
  </article>`;
}
const textoAlternar = (dentro, largo) => (dentro ? `${ico.listo} En mi viaje` : `${ico.mas} ${largo ? 'Agregar al viaje' : 'Sumar'}`);
function estadoPernocte(L) {
  const est = L.iconos.find(([t]) => t === 'pernocte')?.[1];
  return est === 'ok' ? `<span class="estado ok">${ico.camper} Se puede dormir en casa rodante</span>` : '<span></span>';
}

// Botones para sumar un lugar al viaje, en cualquier pantalla.
$app.addEventListener('click', (e) => { if (e.target.closest('[data-recorrido]')) recorrido(ir); });
$app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-alternar]');
  if (!b) return;
  e.preventDefault();
  const codigo = b.dataset.alternar;
  const dentro = alternarEnViaje(codigo);
  $app.querySelectorAll(`[data-alternar="${codigo}"]`).forEach((x) => {
    x.setAttribute('aria-pressed', dentro);
    x.classList.toggle('btn-ok', dentro);
    if (x.classList.contains('btn-grande')) x.classList.toggle('btn-suma', !dentro);
    x.innerHTML = textoAlternar(dentro, x.classList.contains('btn-grande'));
  });
  if (dentro) medir('sumar', codigo);
  avisar(dentro ? `Sumaste ${estado.porCodigo[codigo].titulo} a tu viaje` : 'Lo sacamos de tu viaje');
  pintarNav(leerRuta().partes[0]);
});

// Corazones: piden registrarse la primera vez.
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-corazon]');
  if (!b) return;
  const codigo = b.dataset.corazon;
  cuenta.conCuenta('Registrate para agregarlo a favoritos', () => {
    const si = marcar(codigo, 'guardado');
    document.querySelectorAll(`[data-corazon="${codigo}"]`).forEach((x) => { x.setAttribute('aria-pressed', si); const t = x.querySelector('span'); if (t) t.textContent = textoFavorito(si, 'largo' in x.dataset); });
    if (si) medir('guardar', codigo);
    avisar(si ? 'Agregado a favoritos. Lo ves en Perfil' : 'Lo sacamos de favoritos');
  });
});

// ---------- cuenta: opcional ----------
function vistaCuenta(params) {
  if (estado.usuario) return vistaPerfil(params);
  const crear = params.get('crear') === '1';
  const vencido = params.get('link') === 'vencido';
  $app.innerHTML = `<div class="pantalla angosta">
    <div class="titulo"><h1>${crear ? 'Registrarte' : 'Entrar'}</h1>
      <p class="bajada">${vencido ? 'Ese link ya se usó o venció. Entrá con tu contraseña o pedí otro.' : 'Es gratis. Con tu cuenta guardás lugares, marcás a dónde fuiste y tenés tus viajes en cualquier teléfono.'}</p></div>
    <form class="form" id="cuenta" novalidate>${cuenta.camposCuenta(crear)}
      <button class="btn btn-cta ancho" type="submit">${crear ? 'Registrarme' : 'Entrar'}</button>
      ${crear ? '' : '<button class="btn btn-plano" type="button" id="olvide">Olvidé mi contraseña</button>'}
      <a class="btn btn-plano" href="/perfil${crear ? '' : '?crear=1'}">${crear ? 'Ya tengo cuenta' : 'Crear una cuenta'}</a>
    </form>
    <button class="renglon" data-recorrido><span><b>Cómo funciona</b><span class="chico">Un recorrido corto por la aplicación</span></span>${ico.flecha}</button>
    ${renglonInstalar()}
  </div>`;
  const form = $app.querySelector('#cuenta');
  const $err = form.querySelector('.error');
  const mail = () => new FormData(form).get('email').trim();
  form.addEventListener('submit', async (e) => { e.preventDefault(); if (await cuenta.enviarCuenta(form, crear)) ir(esAdmin() ? '/admin' : '/perfil'); });
  form.querySelector('#olvide')?.addEventListener('click', async () => {
    try {
      if (!(await api('/auth/opciones')).mail) return mostrarError($err, 'Escribinos por Instagram (@Terra_Campers) y te ayudamos a entrar.');
      if (!EMAIL.test(mail())) return mostrarError($err, 'Escribí tu mail arriba y volvé a tocar.');
      await api('/auth/recuperar', { metodo: 'POST', cuerpo: { email: mail() } });
      form.innerHTML = `<h2>Revisá tu mail</h2><p>Si hay una cuenta con ${esc(mail())}, te llega un link para entrar y elegir otra contraseña. Dura 48 horas. Si no aparece, fijate en Spam.</p>`;
    } catch (er) { mostrarError($err, er.message); }
  });
}

// ---------- explorar ----------
const CATEGORIAS = [
  ['', 'Todos', ico.explorar, () => true],
  ['pueblos', 'Pueblos', ico.casa, (L) => L.region === 'BSA-P'],
  ['patagonia', 'Patagonia', ico.montana, (L) => ['AND', 'AUS'].includes(L.region)],
  ['norte', 'Norte', ico.sol, (L) => L.region === 'NOR'],
  ['litoral', 'Litoral', ico.agua, (L) => L.region === 'LIT'],
  ['cuyo', 'Cuyo', ico.copa, (L) => L.region === 'CUY'],
  ['cordoba', 'Córdoba', ico.arbol, (L) => L.region === 'COR'],
  ['costa', 'Costa y sierras', ico.ola, (L) => L.region === 'BSA'],
];
const filtros = { zona: '', texto: '', pernocte: false, guardados: false, mapa: false };
let mapaLugares = null;

function vistaExplorar(params) {
  const g = estado.guia;
  if (params.has('zona')) filtros.zona = CATEGORIAS.some(([id]) => id === params.get('zona')) ? params.get('zona') : '';
  $app.innerHTML = `<div class="pantalla">
    <h1 class="sr">Explorar lugares</h1>
    <label class="campo buscador"><span class="sr">Buscar</span>${ico.buscar}<input type="search" id="buscar" placeholder="Pueblo, provincia o parque" value="${esc(filtros.texto)}" enterkeyhint="search"></label>
    <div class="categorias" role="group" aria-label="Zonas">${CATEGORIAS.map(([id, n, i]) => `<button data-zona="${id}" aria-pressed="${filtros.zona === id}">${i}${n}</button>`).join('')}</div>
    ${avisoInstalar()}
    <div class="cabecera filtros"><div class="fila-scroll"><button class="chip" data-filtro="pernocte" aria-pressed="${filtros.pernocte}">Se puede dormir en casa rodante</button>
      <button class="chip" data-filtro="guardados" aria-pressed="${filtros.guardados}">Favoritos</button></div>
      <button class="btn btn-chico" id="ver-mapa" aria-pressed="${filtros.mapa}"></button></div>
    <div class="no-se"><a class="renglon azar" href="/recomendar">${ico.ruta}<span><b>Recomendame a dónde ir</b><span class="chico">Según tus días y kilómetros</span></span>${ico.flecha}</a>
    <button class="renglon azar" id="azar">${ico.dado}<span><b>¿No sabés a dónde ir?</b><span class="chico">Te tiramos un lugar al azar</span></span>${ico.flecha}</button></div>
    <p class="chico" id="cuantos" role="status"></p>
    <div id="caja-mapa" hidden><div class="mapa" id="mapa"></div><div id="elegido"></div></div>
    <div class="grilla" id="grilla"></div>
  </div>`;
  const $ = (q) => $app.querySelector(q);
  let mapa = null;
  let pidiendo = false;
  const filtrar = () => {
    const t = sinTildes(filtros.texto.trim());
    return g.lugares.filter((L) =>
      CATEGORIAS.find(([id]) => id === filtros.zona)[3](L) &&
      (!filtros.guardados || esFavorito(L.codigo)) &&
      (!filtros.pernocte || L.iconos.some(([a, b]) => a === 'pernocte' && b === 'ok')) &&
      (!t || sinTildes(`${L.titulo} ${L.ubicacion} ${L.bajada}`).includes(t)));
  };
  const pintar = async () => {
    const lista = filtrar();
    $('#cuantos').textContent = lista.length ? plural(lista.length, 'lugar', 'lugares') : filtros.guardados ? 'Tocá Favorito en un lugar y aparece acá.' : 'No hay lugares con ese filtro.';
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
          mapa.pintar({ paradas: [], elegido: codigo, visitados: null, lista: filtrar() });
          $('#elegido').innerHTML = tarjeta(estado.porCodigo[codigo]);
        } });
        mapaLugares = mapa;
      } catch (e) { avisar(e.message); }
      pidiendo = false;
      if (!mapa) return;
    }
    const ahora = filtrar();
    mapa.pintar({ lista: ahora, visitados: null });
    mapa.encuadrar(filtros.zona || filtros.texto || filtros.guardados ? ahora.map((L) => L.coord).filter(Boolean) : []);
  };
  pintar();
  let anota = 0;
  $('#buscar').addEventListener('input', () => { clearTimeout(anota); anota = setTimeout(() => { const t = filtros.texto.trim(); if (t.length > 2) medir(filtrar().length ? 'buscar' : 'sin_resultado', t); }, 1600); });
  $('#azar').addEventListener('click', () => { medir('azar'); const l = filtrar(); const x = (l.length ? l : g.lugares); ir(`/lugar/${x[Math.floor(Math.random() * x.length)].codigo}`); });
  $('#buscar').addEventListener('input', (e) => { filtros.texto = e.target.value; pintar(); });
  $('#ver-mapa').addEventListener('click', (e) => { filtros.mapa = !filtros.mapa; e.currentTarget.setAttribute('aria-pressed', filtros.mapa); pintar(); });
  $app.querySelectorAll('[data-zona]').forEach((b) => b.addEventListener('click', () => {
    filtros.zona = b.dataset.zona;
    history.replaceState(null, '', '/explorar');
    $app.querySelectorAll('[data-zona]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    pintar();
  }));
  $app.querySelectorAll('[data-filtro]').forEach((b) => b.addEventListener('click', () => {
    const f = b.dataset.filtro;
    filtros[f] = !filtros[f];
    b.setAttribute('aria-pressed', filtros[f]);
    pintar();
  }));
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
  await cargarGuia().catch(() => {});
  const g = estado.guia;
  const fui = visitados().filter((c) => estado.porCodigo[c]);
  const fav = guardados().map((c) => estado.porCodigo[c]).filter(Boolean);
  const zonas = (g?.regiones || []).map((R) => [R.nombre, fui.filter((c) => estado.porCodigo[c].region === R.id).length, g.lugares.filter((L) => L.region === R.id).length]).filter(([, n]) => n).sort((a, b) => b[1] / b[2] - a[1] / a[2]);
  $app.innerHTML = `<div class="pantalla angosta perfil">
    <div class="titulo"><h1>${fui.length ? `Fuiste a ${plural(fui.length, 'lugar', 'lugares')}` : esc(`Hola${u.nombre ? `, ${u.nombre}` : ''}`)}</h1><p class="chico">${fui.length ? `Te quedan ${g.lugares.length - fui.length}.` : 'Cuando marques "Ya fui" en un lugar, aparece en este mapa.'}</p></div>
    ${esAdmin() ? `<a class="renglon" href="/admin"><span><b>Administración</b><span class="chico">Reservas, contratos y usuarios</span></span>${ico.flecha}</a>` : ''}
    <div class="perfil-mapa">${g ? '<div class="mapa mapa-perfil" data-mapa id="mi-mapa"></div>' : ''}
    ${zonas.length ? `<div class="zonas-fui">${zonas.map(([n, a, b]) => `<div><b>${esc(n)}</b><span>${a} de ${b}</span><i style="--p:${Math.round((a / b) * 100)}%"></i></div>`).join('')}</div>
      <button class="btn" data-accion="contar">${ico.compartir} Compartir mi mapa</button>` : ''}</div>
    <div class="perfil-datos"><section class="seccion"><h2>Mis favoritos</h2>${fav.length ? `<div class="fila-scroll carrusel">${fav.map((L) => `<a class="postal" href="/lugar/${L.codigo}">${foto(L.fotos[0], '')}<b>${esc(L.titulo)}</b></a>`).join('')}</div>` : '<p class="chico">Tocá Favorito en un lugar y aparece acá.</p>'}</section>
    <section class="seccion"><h2>Mis viajes</h2>
      ${viajes.length ? viajes.map((it) => `<button class="renglon" data-viaje="${it.id}"><span><b>${esc(it.nombre)}</b><span class="chico">${plural(it.lugares.length, 'parada', 'paradas')}${estado.viaje.id === it.id ? ', abierto ahora' : ''}</span></span>${ico.flecha}</button>`).join('')
      : '<p class="chico">Todavía no armaste ninguno. <a href="/viaje">Empezar</a></p>'}
    </section>
    <button class="renglon" data-recorrido><span><b>Cómo funciona</b><span class="chico">Un recorrido corto por la aplicación</span></span>${ico.flecha}</button>
    <form class="panel" id="cambiar-clave"><h2>${nueva ? 'Elegí una contraseña nueva' : 'Cambiar contraseña'}</h2>
      ${nueva ? '' : '<label class="campo"><span>Contraseña actual</span><input name="actual" type="password" autocomplete="current-password"></label>'}
      <label class="campo"><span>Contraseña nueva (8 caracteres o más)</span><input name="nueva" type="password" autocomplete="new-password" minlength="8"></label>
      <p class="error" id="error-clave" hidden></p><button class="btn">Guardar contraseña</button><p class="chico">Entraste como ${esc(u.email)}</p></form>
    ${renglonInstalar()}
    <button class="btn" data-accion="borrar-offline">Borrar lo guardado sin señal</button>
    <button class="btn" data-accion="salir">Cerrar sesión</button></div>
  </div>`;
  if (g) mapaChico($app.querySelector('#mi-mapa'), (m) => { m.pintar({ visitados: fui }); m.encuadrar([]); });
  $app.querySelector('[data-accion=contar]')?.addEventListener('click', () => compartir('Mi mapa', `Fui a ${fui.length} de ${g.lugares.length} lugares para recorrer Argentina.`, `${location.origin}/?o=c`));
  $app.querySelector('#cambiar-clave').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/auth/clave', { metodo: 'PUT', cuerpo: Object.fromEntries(new FormData(e.target)) });
      avisar('Contraseña guardada');
      if (nueva) ir('/perfil'); else e.target.reset();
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
    ir('/explorar');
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
    <div class="cabecera">${pagina > 1 ? `<a class="btn btn-chico" href="/admin/usuarios?q=${encodeURIComponent(q)}&pagina=${pagina - 1}">Anterior</a>` : '<span></span>'}
      ${lista.usuarios.length === 50 ? `<a class="btn btn-chico" href="/admin/usuarios?q=${encodeURIComponent(q)}&pagina=${pagina + 1}">Siguiente</a>` : ''}</div>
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
  $app.innerHTML = '<div class="pantalla"><div class="titulo"><h1>Esa página no existe</h1></div><a class="btn btn-cta" href="/explorar">Ver los lugares</a></div>';
}

function vistaSinConexion() {
  $app.innerHTML = `<div class="pantalla"><div class="titulo"><h1>No hay conexión</h1>
    <p class="bajada">Los lugares y viajes que guardaste en el teléfono se ven sin señal. Todavía no guardaste ninguno.</p></div>
    <button class="btn btn-cta" data-accion="reintentar">Probar de nuevo</button></div>`;
  $app.querySelector('[data-accion=reintentar]').addEventListener('click', () => location.reload());
}

// ---------- router ----------
// Direcciones de la versión anterior (links en mails e íconos ya instalados).
const ANTES = { '': 'explorar', inicio: 'explorar', bienvenida: 'explorar', lugares: 'explorar', ruta: 'viaje', camper: 'reservar', cuenta: 'perfil', ingresar: 'perfil', 'revisa-tu-mail': 'perfil' };

async function enrutar() {
  const { partes, params } = leerRuta();
  const [primera = '', arg] = partes;
  const seccion = ANTES[primera] ?? primera;
  acciones();
  document.body.classList.remove('en-ficha');
  viaje.cerrar(); cerrarChicos();
  mapaLugares?.quitar(); mapaLugares = null;

  if (seccion !== 'admin') verPantalla(seccion === 'mis-datos' ? 'datos' : seccion, ['lugar', 'guia'].includes(seccion) ? arg : '');

  // El link para completar los datos de la reserva va sin menú.
  if (seccion === 'mis-datos') { $nav.hidden = true; return alquileres.vistaMisDatos(arg); }
  pintarNav(['lugar', 'recomendar'].includes(seccion) ? 'explorar' : seccion);
  if (seccion === 'guia') $nav.hidden = true; // la landing va sin menú
  if (seccion === 'reservar') return alquileres.vistaReservar();
  if (seccion === 'perfil') return vistaCuenta(params);
  if (seccion === 'admin') {
    if (!esAdmin()) return estado.usuario ? vistaNoEncontrada() : vistaCuenta(params);
    if (arg === 'estadisticas') return estado.usuario.rol === 'admin' ? vistaEstadisticas({ $app, esc, solapas: alquileres.solapas, avisar }, params) : vistaNoEncontrada();
    return arg === 'usuarios' ? vistaAdmin(params) : (await alquileres.vistaPanel(partes)) || vistaNoEncontrada();
  }
  try { await cargarGuia(); } catch { return vistaSinConexion(); }
  switch (seccion) {
    case 'guia': return vistaGuia(arg, { $app, esc, foto, ico, params });
    case 'explorar': vistaExplorar(params); return quizasRecorrido(ir);
    case 'lugar': return estado.porCodigo[arg] ? (scrollTo(0, 0), lugar.vistaLugar(arg)) : vistaNoEncontrada();
    case 'recomendar': return vistaRecomendar({ $app, esc, foto, avisar, ir, pintarNav });
    case 'viaje': quizasRecorrido(ir); return viaje.vistaViaje();
    default: return vistaNoEncontrada();
  }
}

document.addEventListener('click', (e) => { if (e.target.closest('a[href*="instagram.com"]')) medir('instagram', leerRuta().partes[1] || ''); });

window.addEventListener('popstate', rutear);
// Compatibilidad: un link viejo con #/ abierto sobre la app ya cargada se pasa a la ruta y navega.
window.addEventListener('hashchange', () => {
  if (!location.hash.startsWith('#/')) return;
  const [ruta, hq = ''] = location.hash.slice(1).split('?');
  const q = new URLSearchParams(location.search);
  for (const [k, v] of new URLSearchParams(hq)) q.set(k, v);
  history.replaceState(null, '', (ruta || '/') + (q.toString() ? `?${q}` : ''));
  rutear();
});
// Un clic en un link interno (href que arranca con /) cambia de pantalla sin recargar.
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest('a[href]');
  if (!a) return;
  const href = a.getAttribute('href');
  if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/api/')) return;
  if ((a.target && a.target !== '_self') || a.hasAttribute('download')) return;
  e.preventDefault();
  if (href !== location.pathname + location.search) navegar(href);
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

// terracampers.com.ar/g/<codigo>: abre la pantalla de esa publicación y deja la dirección limpia.
async function entrarPorLink() {
  const codigo = location.pathname.match(/^\/g\/([a-z0-9]{4,12})\/?$/)?.[1];
  if (!codigo) { limpiarDireccion(); return; }
  const { destino = '/explorar', existe } = await api(`/enlaces/${codigo}/destino`).catch(() => ({}));
  if (existe) llegarPor(codigo);
  history.replaceState(null, '', destino);
}

async function iniciar() {
  // Links viejos con # (mails e íconos ya instalados): se pasan a la ruta sin recargar.
  if (location.hash.startsWith('#/')) {
    const [ruta, hq = ''] = location.hash.slice(1).split('?');
    const q = new URLSearchParams(location.search);
    for (const [k, v] of new URLSearchParams(hq)) q.set(k, v);
    history.replaceState(null, '', (ruta || '/') + (q.toString() ? `?${q}` : ''));
  }
  await entrarPorLink();
  await cargarUsuario();
  sincronizarMarcas();
  await recuperarViaje();
  await enrutar();
  ultimaSeccion = leerRuta().partes[0];
}
iniciar();

mantenerAlDia();
