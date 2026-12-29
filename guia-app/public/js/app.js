// Guía de Ruta · Terra Campers. Router por hash y pantallas.
import { api } from './api.js';
import { ico, icoDato } from './iconos.js';
import {
  estado, cargarUsuario, cargarGuia, salirLocal, sincronizarViaje,
  enViaje, alternarEnViaje, agregarVarios, moverEnViaje, renombrarViaje, usarViaje,
} from './estado.js';
import * as offline from './offline.js';
import * as alquileres from './alquileres.js';

const $app = document.getElementById('app');
const $nav = document.getElementById('nav');
const $aviso = document.getElementById('aviso');

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const img = (slot, chica = true) => `/img/${chica ? 't/' : ''}${encodeURIComponent(slot)}.webp`;
const foto = (slot, alt = '', chica = true, carga = 'lazy') => `<img src="${img(slot, chica)}" alt="${esc(alt)}" loading="${carga}" decoding="async">`;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const color = (regionId) => estado.regiones?.[regionId]?.color || '#F0702A';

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

alquileres.preparar({ $app, esc, avisar, ir, estado });

// ---------- barra de navegación ----------
const SECCIONES = [
  ['explorar', 'Explorar', ico.explorar],
  ['ruta', 'Rutas', ico.ruta],
  ['viaje', 'Mi viaje', ico.viaje],
  ['camper', 'Reservar', ico.camper],
  ['perfil', 'Perfil', ico.perfil],
];
const esAdmin = () => ['admin', 'operador'].includes(estado.usuario?.rol);
function pintarNav(actual) {
  if (!estado.usuario) { $nav.hidden = true; return; }
  $nav.hidden = false;
  $nav.style.setProperty('--n', SECCIONES.length + (esAdmin() ? 1 : 0));
  const n = estado.viaje.lugares.length;
  $nav.innerHTML = `<a class="marca" href="#/explorar" aria-label="Inicio"><img src="/marca/logo-blanco.png" alt="Terra Campers"></a>` +
    [...SECCIONES, ...(esAdmin() ? [['admin', 'Admin', ico.admin]] : [])].map(([id, nombre, icono]) => `<a href="#/${id}" ${actual === id ? 'aria-current="page"' : ''}>${icono}<span>${id === 'viaje' && n ? `${nombre} · ${n}` : nombre}</span></a>`).join('');
}

// ---------- tarjetas reutilizables ----------
function tarjeta(L) {
  const dentro = enViaje(L.codigo);
  return `<article class="tarjeta">
    <a class="foto" href="#/lugar/${L.codigo}">${foto(L.fotos[0], L.titulo)}
      <span class="etiqueta codigo vidrio"><span class="punto" style="background:${color(L.region)}"></span>${esc(L.codigo)}</span></a>
    <div class="cuerpo">
      <a href="#/lugar/${L.codigo}" class="enlace-titulo"><h3>${esc(L.titulo)}</h3></a>
      <span class="ubic">${esc(L.ubicacion)}</span>
      <div class="pie">${estadoPernocte(L)}
        <button class="btn btn-chico ${dentro ? 'btn-ok' : 'btn-borde'}" data-alternar="${L.codigo}" aria-pressed="${dentro}">${dentro ? ico.listo + ' En el viaje' : ico.mas + ' Agregar'}</button>
      </div>
    </div>
  </article>`;
}
function estadoPernocte(L) {
  const p = L.iconos.find(([t]) => t === 'pernocte');
  if (!p) return '<span></span>';
  const [, est] = p;
  const texto = { ok: 'Se puede dormir', aviso: 'Dormir con reparos', no: 'Sin pernocte' }[est] || '';
  return `<span class="estado ${est === 'ok' ? 'ok' : est === 'aviso' ? 'aviso' : ''}">${texto}</span>`;
}

// Botones "Agregar al viaje" en cualquier pantalla.
$app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-alternar]');
  if (!b) return;
  e.preventDefault();
  const codigo = b.dataset.alternar;
  const dentro = alternarEnViaje(codigo);
  b.setAttribute('aria-pressed', dentro);
  b.classList.toggle('btn-ok', dentro);
  b.classList.toggle('btn-borde', !dentro);
  b.innerHTML = b.classList.contains('btn-grande')
    ? (dentro ? `${ico.listo} En tu viaje` : `${ico.mas} Agregar al viaje`)
    : (dentro ? `${ico.listo} En el viaje` : `${ico.mas} Agregar`);
  avisar(dentro ? `${estado.porCodigo[codigo].titulo}: agregado a tu viaje` : 'Quitado de tu viaje');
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
    return `<div class="instalar vidrio">${ico.compartir}<div><b>Estás dentro de Instagram.</b> Para guardar la guía en tu teléfono, tocá los tres puntos (···) de arriba y elegí <b>Abrir en el navegador</b>.</div></div>`;
  }
  if (esIOS()) {
    return `<div class="instalar vidrio">${ico.compartir}<div><b>Tenela como app:</b> en Safari tocá <b>Compartir</b> y después <b>Agregar a inicio</b>.</div></div>`;
  }
  return `<div class="instalar vidrio" data-instalar hidden>${ico.bajar}<div><b>Tenela como app</b> en tu pantalla de inicio, funciona sin señal.</div><button class="btn btn-chico btn-borde" data-accion="instalar">Instalar</button></div>`;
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

// ---------- pantallas sin sesión ----------
function opcionesRegion() {
  const regiones = [['NOR', 'Norte argentino'], ['LIT', 'Litoral'], ['CUY', 'Cuyo'], ['COR', 'Córdoba'], ['AND', 'Patagonia Andina'], ['AUS', 'Patagonia Austral'], ['BSA', 'Buenos Aires'], ['BSA-P', 'Pueblitos de Buenos Aires']];
  return regiones.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('');
}

function vistaPortada(params) {
  const origen = params.get('origen') || params.get('utm_source') || (esInstagram() ? 'instagram' : '');
  $app.innerHTML = `<section class="portada" style="background-image:url(/img/portada.webp)">
    <div class="arriba"><img class="logo logo-grande" src="/marca/logo-blanco.png" alt="Terra Campers">
      <a class="btn btn-chico vidrio" href="#/ingresar">Ya tengo cuenta</a></div>
    <div class="contenido">
      <span class="eyebrow">Terra Campers · guía gratis</span>
      <h1>Argentina en camper</h1>
      <p class="sub">154 lugares del Norte a Tierra del Fuego: dónde dormir, cómo está el camino y qué no perderse. Armá tu viaje y guardalo para usarlo sin señal.</p>
      <form class="form vidrio form-portada" id="registro" novalidate>
        <div class="dos">
          <label class="campo"><span>Nombre</span><input name="nombre" autocomplete="given-name" required maxlength="80"></label>
          <label class="campo"><span>Apellido</span><input name="apellido" autocomplete="family-name" required maxlength="80"></label>
        </div>
        <label class="campo"><span>Mail</span><input name="email" type="email" inputmode="email" autocomplete="email" required maxlength="190"></label>
        <label class="campo"><span>Elegí una contraseña (mínimo 8 caracteres)</span><input name="clave" type="password" autocomplete="new-password" required minlength="8" maxlength="200"></label>
        <label class="campo"><span>¿Qué zona te interesa más? (opcional)</span><select name="region_interes"><option value="">Todavía no sé</option>${opcionesRegion()}</select></label>
        <label class="check"><input type="checkbox" name="acepta_promos"><span>Quiero recibir novedades y promos de Terra Campers (alquiler de campers).</span></label>
        <input type="hidden" name="origen" value="${esc(origen)}">
        <p class="error" id="error" hidden></p>
        <button class="btn btn-cta ancho" type="submit">Quiero la guía gratis</button>
        <p class="chico">Entrás en el momento, sin esperar ningún mail.</p>
      </form>
      ${bloqueInstalar()}
    </div>
  </section>`;
  activarInstalar();
  const form = $app.querySelector('#registro');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const $err = form.querySelector('#error');
    $err.hidden = true;
    if (!d.nombre.trim() || !d.apellido.trim()) return mostrarError($err, 'Completá tu nombre y apellido.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) return mostrarError($err, 'Revisá el mail: parece que le falta algo.');
    if (d.clave.length < 8) return mostrarError($err, 'La contraseña tiene que tener al menos 8 caracteres.');
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Creando tu cuenta…';
    try {
      await api('/auth/registro', { metodo: 'POST', cuerpo: { ...d, acepta_promos: !!d.acepta_promos } });
      await cargarUsuario();
      ir('/bienvenida');
    } catch (er) {
      mostrarError($err, er.message);
      btn.disabled = false; btn.textContent = 'Quiero la guía gratis';
    }
  });
}
function mostrarError($el, texto) { $el.textContent = texto; $el.hidden = false; }

function vistaIngresar(params) {
  const vencido = params.get('link') === 'vencido';
  $app.innerHTML = `<section class="portada" style="background-image:url(/img/portada.webp)">
    <div class="arriba"><a href="#/"><img class="logo logo-grande" src="/marca/logo-blanco.png" alt="Terra Campers"></a></div>
    <div class="contenido">
      <span class="eyebrow">Entrar</span>
      <h1>Hola de nuevo</h1>
      <p class="sub">${vencido ? 'Ese link ya se usó o venció. Entrá con tu contraseña o pedí otro.' : 'Entrá con tu mail y tu contraseña.'}</p>
      <form class="form vidrio form-portada" id="ingresar" novalidate>
        <label class="campo"><span>Mail</span><input name="email" type="email" inputmode="email" autocomplete="username" required></label>
        <label class="campo"><span>Contraseña</span><input name="clave" type="password" autocomplete="current-password" required></label>
        <p class="error" id="error" hidden></p>
        <button class="btn btn-cta ancho" type="submit">Entrar</button>
        <button class="btn btn-chico" type="button" id="olvide">Olvidé mi contraseña</button>
        <a class="chico" href="#/">¿Primera vez? Registrate gratis</a>
      </form>
    </div>
  </section>`;
  const form = $app.querySelector('#ingresar');
  const $err = form.querySelector('#error');
  const mail = () => new FormData(form).get('email').trim();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    $err.hidden = true;
    const clave = new FormData(form).get('clave');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail())) return mostrarError($err, 'Revisá el mail.');
    if (!clave) return mostrarError($err, 'Escribí tu contraseña.');
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true; btn.textContent = 'Entrando…';
    try {
      await api('/auth/ingresar', { metodo: 'POST', cuerpo: { email: mail(), clave } });
      await cargarUsuario();
      ir('/explorar');
    } catch (er) {
      mostrarError($err, er.message);
      btn.disabled = false; btn.textContent = 'Entrar';
    }
  });
  form.querySelector('#olvide').addEventListener('click', async () => {
    try {
      if (!(await api('/auth/opciones')).mail) return mostrarError($err, 'Escribinos por Instagram (@terracampers) y te ayudamos a recuperar la cuenta.');
      if (!mail()) return mostrarError($err, 'Escribí tu mail y volvé a tocar.');
      await api('/auth/recuperar', { metodo: 'POST', cuerpo: { email: mail() } });
      ir(`/revisa-tu-mail?email=${encodeURIComponent(mail())}`);
    } catch (er) { mostrarError($err, er.message); }
  });
}

function vistaRevisaMail(params) {
  const email = params.get('email') || 'tu mail';
  $app.innerHTML = `<section class="portada" style="background-image:url(/img/portada.webp)">
    <div class="arriba"><a href="#/"><img class="logo logo-grande" src="/marca/logo-blanco.png" alt="Terra Campers"></a></div>
    <div class="contenido">
      <span class="eyebrow">Recuperar la cuenta</span>
      <h1>Revisá tu mail</h1>
      <p class="sub">Te mandamos un link a <b>${esc(email)}</b>. Tocalo y entrás directo; ahí podés elegir una contraseña nueva.</p>
      <div class="panel vidrio">
        <p class="chico">¿No llega? Fijate en Spam o Promociones. El link dura 48 horas y sirve una sola vez.</p>
        <a class="btn btn-borde" href="#/ingresar">Mandar otro link</a>
      </div>
    </div>
  </section>`;
}

function vistaBienvenida() {
  const u = estado.usuario;
  $app.innerHTML = `<section class="portada" style="background-image:url(/img/portada.webp)">
    <div class="arriba"><img class="logo logo-grande" src="/marca/logo-blanco.png" alt="Terra Campers"></div>
    <div class="contenido">
      <span class="eyebrow">Cuenta lista</span>
      <h1>¡Listo, ${esc(u?.nombre || 'viajero')}!</h1>
      <p class="sub">Ya tenés la guía completa. Elegí lugares, sumalos a tu viaje y descargalo para usarlo donde no hay señal.</p>
      ${bloqueInstalar()}
      <a class="btn btn-cta ancho" href="#/explorar">Empezar a explorar</a>
    </div>
  </section>`;
  activarInstalar();
}

// ---------- explorar ----------
const filtros = { region: '', texto: '', pernocte: false };

function vistaExplorar() {
  const g = estado.guia;
  const destacadoL = estado.porCodigo['AUS-06'] || g.lugares[0];
  $app.innerHTML = `<div class="pantalla">
    <header class="cabecera"><img class="logo" src="/marca/logo-blanco.png" alt="Terra Campers">
      <span class="estado">${plural(g.lugares.length, 'lugar', 'lugares')}</span></header>
    <div class="titulo"><span class="eyebrow">Hola, ${esc(estado.usuario.nombre)}</span><h1>¿A dónde vamos?</h1></div>
    <a class="destacado" href="#/lugar/${destacadoL.codigo}">${foto(destacadoL.fotos[0], destacadoL.titulo, false, 'eager')}
      <div class="info"><span class="eyebrow">Destacado</span><h2>${esc(destacadoL.titulo)}</h2><span class="ubic">${esc(destacadoL.ubicacion)}</span></div></a>
    <a class="ruta-card" href="#/ruta"><span class="ico">${ico.ruta}</span>
      <span><b>Armá tu ruta</b><br><span class="chico">Elegí desde dónde y hasta dónde: te sugerimos dónde parar.</span></span>${ico.flecha}</a>
    <label class="campo buscador"><span>Buscar</span><input type="search" id="buscar" placeholder="Pueblo, provincia, parque…" value="${esc(filtros.texto)}" enterkeyhint="search"></label>
    <div class="fila-scroll" role="group" aria-label="Regiones">
      <button class="chip" data-region="" aria-pressed="${!filtros.region}">Todas</button>
      ${g.regiones.map((R) => `<button class="chip" data-region="${R.id}" aria-pressed="${filtros.region === R.id}"><span class="punto" style="background:${R.color}"></span>${esc(R.nombre)}</button>`).join('')}
      <button class="chip" data-pernocte aria-pressed="${filtros.pernocte}">${ico.camper} Se puede dormir</button>
    </div>
    <div id="intro-region"></div>
    <div class="grilla" id="grilla"></div>
  </div>`;
  const pintar = () => {
    const t = filtros.texto.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    const lista = g.lugares.filter((L) =>
      (!filtros.region || L.region === filtros.region) &&
      (!filtros.pernocte || L.iconos.some(([a, b]) => a === 'pernocte' && b === 'ok')) &&
      (!t || `${L.titulo} ${L.ubicacion} ${L.codigo} ${L.bajada}`.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').includes(t)));
    $app.querySelector('#grilla').innerHTML = lista.length
      ? lista.map(tarjeta).join('')
      : '<p class="chico">No encontramos lugares con ese filtro.</p>';
    const R = estado.regiones[filtros.region];
    $app.querySelector('#intro-region').innerHTML = R
      ? `<div class="panel vidrio"><span class="eyebrow"><span class="punto" style="background:${R.color};display:inline-block;margin-right:8px"></span>${esc(R.provincias || '')}</span><p class="bajada">${esc(R.intro || '')}</p>
         <button class="btn btn-chico btn-borde" data-agregar-region="${R.id}">${ico.mas} Agregar los ${lista.length} lugares al viaje</button></div>`
      : '';
  };
  pintar();
  $app.querySelector('#buscar').addEventListener('input', (e) => { filtros.texto = e.target.value; pintar(); });
  $app.querySelectorAll('[data-region]').forEach((b) => b.addEventListener('click', () => {
    filtros.region = b.dataset.region;
    $app.querySelectorAll('[data-region]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    pintar();
  }));
  $app.querySelector('[data-pernocte]').addEventListener('click', (e) => {
    filtros.pernocte = !filtros.pernocte;
    e.currentTarget.setAttribute('aria-pressed', filtros.pernocte);
    pintar();
  });
  $app.querySelector('#intro-region').addEventListener('click', (e) => {
    const b = e.target.closest('[data-agregar-region]');
    if (!b) return;
    const codigos = g.lugares.filter((L) => L.region === b.dataset.agregarRegion &&
      (!filtros.pernocte || L.iconos.some(([a, c]) => a === 'pernocte' && c === 'ok'))).map((L) => L.codigo);
    agregarVarios(codigos);
    avisar(`${plural(codigos.length, 'lugar agregado', 'lugares agregados')} a tu viaje`);
    pintar(); pintarNav('explorar');
  });
}

// ---------- ficha de un lugar ----------
async function vistaLugar(codigo) {
  const L = estado.porCodigo[codigo];
  if (!L) return vistaNoEncontrada();
  const R = estado.regiones[L.region];
  const vecinos = estado.guia.lugares.filter((x) => x.region === L.region);
  const i = vecinos.indexOf(L);
  const ant = vecinos[i - 1];
  const sig = vecinos[i + 1];
  const dentro = enViaje(codigo);
  const cred = (slot) => estado.guia.creditos[slot];
  const creditos = L.fotos.map(cred).filter(Boolean);
  $app.innerHTML = `<div class="pantalla con-hero">
    <header class="ficha-hero" style="background-image:url(${img(L.fotos[0], false)})">
      <div class="barra">
        <button class="btn btn-icono vidrio" data-accion="volver" aria-label="Volver">${ico.volver}</button>
        <div style="display:flex;gap:8px">
          <button class="btn btn-icono vidrio" data-accion="compartir" aria-label="Compartir">${ico.compartir}</button>
        </div>
      </div>
      <div class="info">
        <span class="etiqueta vidrio" style="align-self:flex-start"><span class="punto" style="background:${R?.color}"></span>${esc(L.codigo)} · ${esc(R?.nombre || '')}</span>
        <h1>${esc(L.titulo)}</h1>
        <span class="ubic">${esc(L.ubicacion)}</span>
      </div>
    </header>
    <p class="bajada">${esc(L.bajada)}</p>
    <div class="acciones-ficha">
      <button class="btn btn-grande ${dentro ? 'btn-ok' : 'btn-cta'}" data-alternar="${L.codigo}" aria-pressed="${dentro}">${dentro ? ico.listo + ' En tu viaje' : ico.mas + ' Agregar al viaje'}</button>
      <button class="btn" data-accion="guardar">${ico.bajar} <span id="txt-guardar">Guardar sin señal</span></button>
    </div>
    <div class="ficha">
      <div class="principal">
        <div class="iconos">${L.iconos.map(([t, est, txt]) => `<div class="icono ${est}">${icoDato(t, est)}<span>${esc(txt)}</span></div>`).join('')}</div>
        ${L.bloques.map(([tit, txt]) => `<section class="bloque"><h2>${esc(tit)}</h2><p>${esc(txt)}</p></section>`).join('')}
        <section class="destacada-ficha">
          <figure class="galeria-grande">${foto(L.destacada.img, L.destacada.titulo, false)}
            <figcaption><b>${esc(L.destacada.titulo)}</b> <span>${esc(L.destacada.sub || '')}</span></figcaption></figure>
        </section>
        <section class="cierre"><h3>${esc(L.fila.titulo)}</h3>
          <div class="galeria">${L.fila.items.map((it) => `<figure><div class="img">${foto(it.img, it.nombre)}</div><figcaption><b>${esc(it.nombre)}</b><span>${esc(it.texto)}</span></figcaption></figure>`).join('')}</div>
        </section>
        ${L.cierre.map(([tit, txt]) => `<section class="cierre"><h3>${esc(tit)}</h3><p>${esc(txt)}</p></section>`).join('')}
        ${creditos.length ? `<p class="credito">Fotos: ${creditos.map((c) => c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.autor)}</a> (${esc(c.licencia)})` : `${esc(c.autor)} (${esc(c.licencia)})`).join(' · ')}</p>` : ''}
      </div>
      <aside class="vidrio">
        <span class="eyebrow">Datos de ruta</span>
        <dl class="datos">${L.datos.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        <div class="vecinos">
          ${ant ? `<a class="btn btn-chico" href="#/lugar/${ant.codigo}">${ico.volver} ${esc(ant.titulo)}</a>` : ''}
          ${sig ? `<a class="btn btn-chico" href="#/lugar/${sig.codigo}">${esc(sig.titulo)} ${ico.flecha}</a>` : ''}
        </div>
      </aside>
    </div>
  </div>`;
  window.scrollTo(0, 0);
  const $txt = $app.querySelector('#txt-guardar');
  if (await offline.guardado(L)) $txt.textContent = 'Guardado sin señal';
  $app.querySelector('[data-accion=volver]').addEventListener('click', () => (history.length > 1 ? history.back() : ir('/explorar')));
  $app.querySelector('[data-accion=compartir]').addEventListener('click', () => compartir(L.titulo, `${L.titulo} · ${L.ubicacion}. Lo vi en la Guía de Ruta de Terra Campers.`, `${location.origin}/`));
  $app.querySelector('[data-accion=guardar]').addEventListener('click', async () => {
    $txt.textContent = 'Guardando…';
    try {
      await offline.descargar([L], (p) => { $txt.textContent = `Guardando… ${Math.round(p * 100)}%`; });
      $txt.textContent = 'Guardado sin señal';
      avisar('Listo: este lugar queda disponible sin señal');
    } catch (e) { $txt.textContent = 'Guardar sin señal'; avisar(e.message); }
  });
}

async function compartir(titulo, texto, url) {
  if (navigator.share) {
    try { await navigator.share({ title: titulo, text: texto, url }); } catch { /* cancelado */ }
    return;
  }
  try { await navigator.clipboard.writeText(`${texto}\n${url}`); avisar('Copiado para compartir'); } catch { avisar('No se pudo copiar'); }
}

// ---------- armá tu ruta ----------
function vistaRuta(params) {
  const g = estado.guia;
  const grupo = (sel) => g.regiones.map((R) => `<optgroup label="${esc(R.nombre)}">${g.lugares.filter((L) => L.region === R.id)
    .map((L) => `<option value="${L.codigo}" ${sel === L.codigo ? 'selected' : ''}>${esc(L.titulo)}</option>`).join('')}</optgroup>`).join('');
  const desde = params.get('desde') || '';
  const hasta = params.get('hasta') || '';
  $app.innerHTML = `<div class="pantalla">
    <header class="cabecera"><img class="logo" src="/marca/logo-blanco.png" alt="Terra Campers"></header>
    <div class="titulo"><span class="eyebrow">Armá tu ruta</span><h1>De acá hasta allá</h1>
      <p class="bajada">Elegí el primer y el último lugar. Te mostramos las paradas que quedan en el camino, en el orden de la guía.</p></div>
    <form class="form panel vidrio" id="ruta">
      <label class="campo"><span>Salgo desde</span><select name="desde" required><option value="">Elegí un lugar</option>${grupo(desde)}</select></label>
      <label class="campo"><span>Llego hasta</span><select name="hasta" required><option value="">Elegí un lugar</option>${grupo(hasta)}</select></label>
      <label class="check"><input type="checkbox" name="dormir"><span>Mostrar solo lugares donde se puede dormir en la camper</span></label>
    </form>
    <div id="sugerencias" class="lista-viaje"></div>
  </div>`;
  const form = $app.querySelector('#ruta');
  const pintar = () => {
    const d = Object.fromEntries(new FormData(form));
    const $s = $app.querySelector('#sugerencias');
    if (!d.desde || !d.hasta) { $s.innerHTML = ''; return; }
    history.replaceState(null, '', `#/ruta?desde=${d.desde}&hasta=${d.hasta}`);
    const a = estado.porCodigo[d.desde].orden;
    const b = estado.porCodigo[d.hasta].orden;
    let tramo = g.lugares.filter((L) => L.orden >= Math.min(a, b) && L.orden <= Math.max(a, b));
    if (a > b) tramo = tramo.reverse();
    const extremos = new Set([d.desde, d.hasta]);
    if (d.dormir) tramo = tramo.filter((L) => extremos.has(L.codigo) || L.iconos.some(([t, e]) => t === 'pernocte' && e === 'ok'));
    const regiones = new Set(tramo.map((L) => L.region));
    $s.innerHTML = `<div class="cabecera"><b>${plural(tramo.length, 'parada', 'paradas')}</b>
        <button class="btn btn-chico btn-cta" data-accion="todas">${ico.mas} Agregar todas al viaje</button></div>
      ${regiones.size > 1 ? '<p class="chico">La ruta cruza regiones: revisá el orden en Mi viaje, entre regiones puede haber muchos kilómetros.</p>' : ''}
      ${tramo.map((L, i) => `<div class="parada"><span class="n">${i + 1}</span><a class="img" href="#/lugar/${L.codigo}">${foto(L.fotos[0], '')}</a>
        <a href="#/lugar/${L.codigo}"><b>${esc(L.titulo)}</b><span class="chico">${esc(L.ubicacion)}</span></a>
        <div class="acciones"><button class="btn btn-chico ${enViaje(L.codigo) ? 'btn-ok' : 'btn-borde'}" data-alternar="${L.codigo}" aria-pressed="${enViaje(L.codigo)}">${enViaje(L.codigo) ? ico.listo + ' En el viaje' : ico.mas + ' Agregar'}</button></div></div>`).join('')}`;
    $s.querySelector('[data-accion=todas]').addEventListener('click', () => {
      agregarVarios(tramo.map((L) => L.codigo));
      avisar(`${plural(tramo.length, 'parada agregada', 'paradas agregadas')} a tu viaje`);
      pintarNav('ruta');
      ir('/viaje');
    });
  };
  form.addEventListener('change', pintar);
  pintar();
}

// ---------- mi viaje ----------
const diasDe = (L) => {
  const t = (L.datos.find(([k]) => /tiempo/i.test(k))?.[1] || '').toLowerCase();
  if (/medio d|horas?|\bh\b/.test(t) && !/d[ií]as/.test(t)) return 0.5;
  const m = t.match(/(\d+)(?:\s*(?:a|-|–)\s*(\d+))?\s*d[ií]a/);
  return m ? Number(m[1]) : 1;
};

async function vistaViaje() {
  const v = estado.viaje;
  const lugares = v.lugares.map((c) => estado.porCodigo[c]).filter(Boolean);
  const dias = Math.ceil(lugares.reduce((s, L) => s + diasDe(L), 0));
  const guardados = await offline.cuantosGuardados(lugares);
  $app.innerHTML = `<div class="pantalla">
    <header class="cabecera"><img class="logo" src="/marca/logo-blanco.png" alt="Terra Campers">
      ${lugares.length ? `<button class="btn btn-icono vidrio" data-accion="compartir" aria-label="Compartir el viaje">${ico.compartir}</button>` : ''}</header>
    <div class="titulo"><span class="eyebrow">Mi viaje</span>
      <label class="campo campo-titulo"><span>Nombre del viaje</span><input id="nombre" value="${esc(v.nombre)}" maxlength="120"></label></div>
    ${lugares.length ? `
    <div class="resumen"><div><b>${lugares.length}</b><span>paradas</span></div><div><b>~${dias}</b><span>días de visita</span></div><div><b>${guardados}/${lugares.length}</b><span>sin señal</span></div></div>
    <div class="panel vidrio">
      <div class="cabecera"><span><b>Descargar este viaje</b><br><span class="chico">Fotos y textos de tus ${lugares.length} paradas, unos ${offline.pesoEstimado(lugares.length)} MB. Hacelo con wifi antes de salir.</span></span></div>
      <div class="progreso" id="progreso" hidden><i style="width:0%"></i></div>
      <button class="btn ${guardados === lugares.length ? 'btn-ok' : 'btn-cta'} ancho" data-accion="descargar">${ico.bajar} ${guardados === lugares.length ? 'Viaje guardado · actualizar' : 'Descargar para usar sin señal'}</button>
    </div>
    <ol class="lista-viaje" id="paradas">${lugares.map((L, i) => `<li class="parada">
      <span class="n">${i + 1}</span><a class="img" href="#/lugar/${L.codigo}">${foto(L.fotos[0], '')}</a>
      <a href="#/lugar/${L.codigo}"><b>${esc(L.titulo)}</b><span class="chico">${esc(L.ubicacion)}</span></a>
      <div class="acciones">
        <button data-mover="-1" data-codigo="${L.codigo}" aria-label="Subir" ${i === 0 ? 'disabled' : ''}>${ico.arriba}</button>
        <button data-mover="1" data-codigo="${L.codigo}" aria-label="Bajar" ${i === lugares.length - 1 ? 'disabled' : ''}>${ico.abajo}</button>
        <button data-quitar="${L.codigo}" aria-label="Quitar">${ico.cruz}</button>
      </div></li>`).join('')}</ol>
    <div class="cabecera"><a class="btn btn-borde btn-chico" href="#/ruta">${ico.ruta} Sumar un tramo</a>
      <button class="btn btn-chico" data-accion="vaciar">Empezar otro viaje</button></div>`
    : `<div class="panel vidrio"><p class="bajada">Tu viaje está vacío. Agregá lugares desde Explorar o armá una ruta de un punto a otro.</p>
      <a class="btn btn-cta" href="#/ruta">${ico.ruta} Armá tu ruta</a><a class="btn" href="#/explorar">${ico.explorar} Explorar lugares</a></div>`}
  </div>`;
  $app.querySelector('#nombre').addEventListener('change', (e) => renombrarViaje(e.target.value));
  $app.querySelector('#paradas')?.addEventListener('click', (e) => {
    const m = e.target.closest('[data-mover]');
    const q = e.target.closest('[data-quitar]');
    if (m) moverEnViaje(m.dataset.codigo, Number(m.dataset.mover));
    else if (q) { alternarEnViaje(q.dataset.quitar); avisar('Quitado de tu viaje'); }
    else return;
    pintarNav('viaje');
    vistaViaje();
  });
  $app.querySelector('[data-accion=descargar]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const $p = $app.querySelector('#progreso');
    btn.disabled = true; $p.hidden = false;
    try {
      const r = await offline.descargar(lugares, (p) => { $p.firstElementChild.style.width = `${Math.round(p * 100)}%`; btn.textContent = `Descargando… ${Math.round(p * 100)}%`; });
      avisar(r.fallidas ? `Guardado, faltaron ${r.fallidas} fotos. Probá de nuevo con mejor señal.` : 'Viaje guardado: lo podés usar sin señal');
    } catch (er) { avisar(er.message); }
    vistaViaje();
  });
  $app.querySelector('[data-accion=vaciar]')?.addEventListener('click', () => {
    if (!confirm('¿Empezar un viaje nuevo? El actual queda guardado en tu perfil.')) return;
    usarViaje({ nombre: 'Mi viaje', lugares: [] });
    pintarNav('viaje');
    vistaViaje();
  });
  $app.querySelector('[data-accion=compartir]')?.addEventListener('click', () => compartir(v.nombre,
    `${v.nombre}:\n${lugares.map((L, i) => `${i + 1}. ${L.titulo} (${L.ubicacion})`).join('\n')}\n\nArmado con la Guía de Ruta de Terra Campers`, `${location.origin}/`));
}

// ---------- perfil ----------
async function vistaPerfil(params = new URLSearchParams()) {
  const u = estado.usuario;
  let viajes = [];
  try { viajes = (await api('/itinerarios')).itinerarios; } catch { /* sin señal */ }
  let espacio = '';
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.usage) espacio = `${Math.round(est.usage / 1048576)} MB usados en este teléfono`;
  } catch { /* opcional */ }
  $app.innerHTML = `<div class="pantalla">
    <header class="cabecera"><img class="logo" src="/marca/logo-blanco.png" alt="Terra Campers"></header>
    <div class="titulo"><span class="eyebrow">Perfil</span><h1>${esc(u.nombre)} ${esc(u.apellido)}</h1><span class="chico">${esc(u.email)}</span></div>
    <div class="panel vidrio"><span class="eyebrow">Mis viajes</span>
      ${viajes.length ? `<div class="lista-viaje">${viajes.map((it) => `<button class="parada parada-boton" data-viaje="${it.id}">
        <span class="n">${it.lugares.length}</span><span></span><span><b>${esc(it.nombre)}</b><span class="chico">${plural(it.lugares.length, 'parada', 'paradas')}</span></span>
        <span class="estado ${estado.viaje.id === it.id ? 'ok' : ''}">${estado.viaje.id === it.id ? 'Abierto' : 'Abrir'}</span></button>`).join('')}</div>`
      : '<p class="chico">Todavía no guardaste viajes. Se guardan solos cuando agregás lugares.</p>'}
    </div>
    <a class="ruta-card" href="#/camper"><span class="ico">${ico.camper}</span><span><b>Alquilá una camper</b><br><span class="chico">Elegí tus fechas y reservá desde acá.</span></span>${ico.flecha}</a>
    ${esAdmin() ? `<a class="btn btn-borde" href="#/admin">Panel de administración</a>` : ''}
    ${bloqueInstalar()}
    <form class="panel vidrio" id="cambiar-clave"><span class="eyebrow">${params.get('clave') === 'nueva' ? 'Elegí una contraseña nueva' : 'Cambiar contraseña'}</span>
      ${params.get('clave') === 'nueva' ? '' : '<label class="campo"><span>Contraseña actual</span><input name="actual" type="password" autocomplete="current-password"></label>'}
      <label class="campo"><span>Contraseña nueva (mínimo 8 caracteres)</span><input name="nueva" type="password" autocomplete="new-password" minlength="8"></label>
      <p class="error" id="error-clave" hidden></p><button class="btn">Guardar contraseña</button></form>
    <div class="panel vidrio">
      ${espacio ? `<p class="chico">${espacio}</p>` : ''}
      <button class="btn" data-accion="borrar-offline">Borrar lo descargado</button>
      <button class="btn btn-borde" data-accion="salir">Cerrar sesión</button>
    </div>
  </div>`;
  activarInstalar();
  $app.querySelector('#cambiar-clave').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/auth/clave', { metodo: 'PUT', cuerpo: Object.fromEntries(new FormData(e.target)) });
      avisar('Contraseña guardada');
      if (params.get('clave')) ir('/explorar'); else e.target.reset();
    } catch (er) { mostrarError($app.querySelector('#error-clave'), er.message); }
  });
  $app.querySelectorAll('[data-viaje]').forEach((b) => b.addEventListener('click', () => {
    const it = viajes.find((x) => String(x.id) === b.dataset.viaje);
    usarViaje(it);
    ir('/viaje');
  }));
  $app.querySelector('[data-accion=borrar-offline]').addEventListener('click', async () => {
    if (!confirm('¿Borrar las fotos guardadas para usar sin señal?')) return;
    await caches.delete('tc-offline');
    avisar('Descargas borradas');
    vistaPerfil();
  });
  $app.querySelector('[data-accion=salir]').addEventListener('click', async () => {
    try { await api('/auth/salir', { metodo: 'POST' }); } catch { /* igual se cierra acá */ }
    salirLocal();
    estado.guia = null;
    await caches.delete('tc-datos').catch(() => {});
    const c = await caches.open('tc-offline').catch(() => null);
    await c?.delete('/data/guia.json');
    ir('/');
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
  const formEditar = (x) => `<form class="panel vidrio" data-editar="${x.id}">
      <span class="eyebrow">Datos de la cuenta</span>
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
    <form class="panel vidrio" data-clave="${x.id}">
      <span class="eyebrow">Contraseña</span>
      <p class="chico">${x.tiene_clave ? 'Tiene contraseña.' : 'Todavía no tiene contraseña: no puede entrar hasta que le pongas una.'}
        Al cambiarla se cierran sus sesiones abiertas${x.id === estado.usuario.id ? ' (la tuya actual sigue abierta)' : ''}.</p>
      <label class="campo"><span>Contraseña nueva (mínimo 8 caracteres)</span><input name="clave" type="text" autocomplete="off" minlength="8" maxlength="200" required></label>
      <p class="error" hidden></p>
      <button class="btn">Poner contraseña</button>
    </form>
    ${x.id === estado.usuario.id ? '' : `<div class="panel vidrio"><span class="eyebrow">Sesiones y cuenta</span>
      <p class="chico">${plural(Number(x.sesiones), 'sesión abierta', 'sesiones abiertas')} · alta ${fecha(x.creado_en)} · zona ${esc(x.region_interes || '—')} · origen ${esc(x.origen || '—')}</p>
      <div class="fila-acciones">
        <button class="btn btn-chico btn-borde" data-cerrar="${x.id}" ${Number(x.sesiones) ? '' : 'disabled'}>Cerrar sus sesiones</button>
        <button class="btn btn-chico btn-borde" data-borrar="${x.id}">Borrar cuenta</button>
      </div></div>`}`;
  $app.innerHTML = `<div class="pantalla">
    <div class="titulo"><span class="eyebrow">Administración</span><h1>Usuarios</h1></div>${alquileres.solapas('usuarios')}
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
  $app.innerHTML = `<div class="pantalla"><div class="titulo"><span class="eyebrow">Ups</span><h1>No encontramos esa página</h1></div>
    <a class="btn btn-cta" href="#/explorar">Volver a la guía</a></div>`;
}

function vistaSinConexion() {
  $app.innerHTML = `<section class="portada" style="background-image:url(/img/portada.webp)"><div class="contenido">
    <span class="eyebrow">Sin señal</span><h1>No pudimos abrir la guía</h1>
    <p class="sub">Para usarla sin señal, descargá tu viaje la próxima vez que tengas conexión.</p>
    <button class="btn btn-cta" data-accion="reintentar">Reintentar</button></div></section>`;
  $app.querySelector('[data-accion=reintentar]').addEventListener('click', () => location.reload());
}

// ---------- router ----------
const PUBLICAS = new Set(['', 'ingresar', 'revisa-tu-mail']);

async function enrutar() {
  const { partes, params } = leerRuta();
  const [seccion = '', arg] = partes;
  const u = estado.usuario;

  // El link para completar los datos de la reserva funciona sin cuenta.
  if (seccion === 'mis-datos') { $nav.hidden = true; return alquileres.vistaMisDatos(arg); }

  if (!u) {
    pintarNav(null);
    if (seccion === 'ingresar') return vistaIngresar(params);
    if (seccion === 'revisa-tu-mail') return vistaRevisaMail(params);
    if (seccion && !PUBLICAS.has(seccion)) { history.replaceState(null, '', '#/'); }
    return vistaPortada(params);
  }
  if (PUBLICAS.has(seccion) && seccion !== 'ingresar') return ir('/explorar');

  try {
    if (!(await cargarGuia())) return ir('/');
  } catch {
    return vistaSinConexion();
  }
  if (seccion === 'bienvenida') { $nav.hidden = true; return vistaBienvenida(); }
  pintarNav(seccion === 'lugar' ? 'explorar' : seccion);
  switch (seccion) {
    case 'explorar': return vistaExplorar();
    case 'lugar': return vistaLugar(arg);
    case 'ruta': return vistaRuta(params);
    case 'viaje': return vistaViaje();
    case 'perfil': return vistaPerfil(params);
    case 'camper': return alquileres.vistaCamper();
    case 'admin': return arg === 'usuarios' ? vistaAdmin(params) : (await alquileres.vistaPanel(partes)) || vistaNoEncontrada();
    case 'ingresar': return ir('/explorar');
    default: return vistaNoEncontrada();
  }
}

let ultimaSeccion = null;
window.addEventListener('hashchange', () => {
  const s = leerRuta().partes[0];
  enrutar().then(() => { if (s !== ultimaSeccion && s !== 'lugar') window.scrollTo(0, 0); ultimaSeccion = s; });
});

async function iniciar() {
  await cargarUsuario();
  // Al confirmar el mail se recupera el viaje guardado en el servidor si en este teléfono no hay ninguno.
  if (estado.usuario && !estado.viaje.lugares.length) {
    try {
      const { itinerarios } = await api('/itinerarios');
      if (itinerarios[0]) usarViaje(itinerarios[0]);
    } catch { /* sin señal */ }
  } else sincronizarViaje();
  await enrutar();
  ultimaSeccion = leerRuta().partes[0];
}
iniciar();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
