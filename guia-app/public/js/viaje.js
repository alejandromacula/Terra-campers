// Mi viaje: se marca la salida en el mapa y se van sumando los lugares que quedan cerca.
import { ico } from './iconos.js';
import { alternarEnViaje, moverEnViaje, renombrarViaje, salirDesde, sincronizarViaje, usarViaje } from './estado.js';
import * as offline from './offline.js';
import { cargarRed, cercanos, crearMapa, distancia, km, lugarA, ruta } from './mapa.js';
import { conCuenta } from './cuenta.js';
import { medir } from './medir.js';

let $app, esc, avisar, estado, foto, plural, compartir, acciones, pintarNav;
export function preparar(x) { ({ $app, esc, avisar, estado, foto, plural, compartir, acciones, pintarNav } = x); }

const SUGERIDAS = ['Buenos Aires', 'Rosario', 'Córdoba', 'Mendoza', 'Neuquén', 'Bariloche', 'Salta'];
const CERCA = 8;
let mapa = null;
let hayRed = false; // sin la red de rutas las distancias no se muestran
let ciudades = null;

// Al salir de la pantalla se desarma el mapa.
export function cerrar() { mapa?.quitar(); mapa = null; }

export const diasDe = (L) => {
  const t = (L.datos.find(([k]) => /tiempo/i.test(k))?.[1] || '').toLowerCase();
  if (/medio d|½ d|horas?|\bh\b|min\b/.test(t) && !/d[ií]as/.test(t)) return 0.5;
  const m = t.match(/(\d+)(?:\s*(?:a|-|–)\s*(\d+))?\s*d[ií]a/);
  return m ? Number(m[1]) : 1;
};
const punto = (i) => [i.lat, i.lng];
const lugaresDe = (v) => v.lugares.map((c) => estado.porCodigo[c]).filter(Boolean);

export async function vistaViaje() {
  cerrar();
  hayRed = await cargarRed().then(() => true, () => false);
  $app.innerHTML = `<div class="pantalla viaje">
    <div class="titulo" id="cabeza"></div>
    <div class="viaje-cuerpo"><div class="viaje-mapa"><div class="mapa" id="mapa"><p class="chico">Abriendo el mapa…</p></div></div>
    <div class="viaje-lado"><div id="cerca"></div><div id="paradas"></div></div></div>
  </div>`;
  const $ = (q) => $app.querySelector(q);
  let elegido = '';
  let abriendoSalida = false;

  // Lo cercano se mide desde la última parada; si no hay, desde la salida.
  const desde = () => {
    const ult = lugaresDe(estado.viaje).filter((L) => L.coord).at(-1);
    if (ult) return { nombre: ult.titulo, ...lugarA(ult) };
    const i = estado.viaje.inicio;
    return i ? { nombre: i.nombre, punto: punto(i) } : null;
  };
  const listaCerca = () => { const d = desde(); return d && hayRed ? cercanos(d, estado.viaje.lugares).slice(0, CERCA) : []; };
  const eligiendoSalida = () => abriendoSalida || (!estado.viaje.inicio && !estado.viaje.lugares.length);

  const pintarMapa = (encuadrar) => {
    if (!mapa) return;
    const v = estado.viaje;
    const salida = eligiendoSalida();
    const cerca = salida ? [] : listaCerca();
    mapa.pintar({ inicio: v.inicio, paradas: v.lugares, cerca: Object.fromEntries(cerca.map((x) => [x.L.codigo, km(x.d)])), elegido });
    if (!encuadrar) return;
    if (salida) return mapa.encuadrar([]);
    mapa.encuadrar([desde().punto, ...cerca.slice(0, 6).map((x) => x.L.coord)]);
  };

  const pintarCabeza = () => {
    const v = estado.viaje;
    if (eligiendoSalida()) {
      $('#cabeza').innerHTML = '<h1>¿De dónde salís?</h1><p class="bajada">Elegí una ciudad o tocá un punto del mapa.</p>';
      acciones();
      return;
    }
    $('#cabeza').innerHTML = `<input class="nombre-viaje" id="nombre" value="${esc(v.nombre)}" maxlength="120" aria-label="Nombre del viaje">
      <button class="btn btn-plano" id="cambiar-salida">${v.inicio ? `Salida: ${esc(v.inicio.nombre)}. Cambiar` : 'Marcar de dónde salgo'}</button>`;
    $('#nombre').addEventListener('change', (e) => { renombrarViaje(e.target.value); e.target.value = estado.viaje.nombre; });
    $('#cambiar-salida').addEventListener('click', () => { abriendoSalida = true; elegido = ''; pintar(true); window.scrollTo(0, 0); });
    const $a = acciones(v.lugares.length ? `<button class="btn btn-icono" aria-label="Compartir el viaje">${ico.compartir}</button>` : '');
    $a.querySelector('button')?.addEventListener('click', () => { medir('compartir', 'viaje'); compartir(v.nombre,
      `${v.nombre}\n${v.inicio ? `Salida: ${v.inicio.nombre}\n` : ''}${lugaresDe(v).map((L, i) => `${i + 1}. ${L.titulo} (${L.ubicacion})`).join('\n')}`, `${location.origin}/?origen=compartido`); });
  };

  const marcarSalida = (i) => {
    salirDesde({ nombre: i.nombre, lat: Math.round(i.lat * 1e4) / 1e4, lng: Math.round(i.lng * 1e4) / 1e4 });
    abriendoSalida = false; elegido = '';
    pintar(true);
    window.scrollTo(0, 0);
  };

  const pintarSalida = async () => {
    ciudades ||= await fetch('/mapa/ciudades.json').then((r) => r.json()).catch(() => null);
    if (!$('#cerca') || !eligiendoSalida()) return;
    const l = ciudades || [];
    $('#cerca').innerHTML = `<label class="campo"><span>Ciudad</span><select id="ciudad"><option value="">Elegí una ciudad</option>${l.map(([n], i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select></label>
      <div class="chips">${SUGERIDAS.map((n) => `<button class="chip" data-ciudad="${l.findIndex((x) => x[0] === n)}">${n}</button>`).join('')}
      ${navigator.geolocation ? '<button class="chip" id="aca">Donde estoy ahora</button>' : ''}</div>
      ${abriendoSalida ? '<button class="btn btn-plano" id="dejar">Dejar como estaba</button>' : ''}`;
    const usar = (n) => { const c = l[n]; if (c) marcarSalida({ nombre: c[0], lat: c[1], lng: c[2] }); };
    $('#ciudad').addEventListener('change', (e) => { if (e.target.value !== '') usar(Number(e.target.value)); });
    $app.querySelectorAll('[data-ciudad]').forEach((b) => b.addEventListener('click', () => usar(Number(b.dataset.ciudad))));
    $('#dejar')?.addEventListener('click', () => { abriendoSalida = false; pintar(true); });
    $('#aca')?.addEventListener('click', () => navigator.geolocation.getCurrentPosition(
      (p) => { if ($('#aca')) marcarSalida({ nombre: 'Mi ubicación', lat: p.coords.latitude, lng: p.coords.longitude }); },
      () => avisar('No pudimos ver tu ubicación. Elegí una ciudad o tocá el mapa.'), { timeout: 10000 }));
  };

  const fichaElegida = () => {
    const L = estado.porCodigo[elegido];
    if (!L) return '';
    const dentro = estado.viaje.lugares.includes(elegido);
    const d = desde();
    return `<article class="elegido"><a class="img" href="#/lugar/${L.codigo}">${foto(L.fotos[0], '')}</a>
      <div><h3>${esc(L.titulo)}</h3><span class="ubic">${esc(L.ubicacion)}${!dentro && d && hayRed && L.coord ? `, a unos ${km(ruta(d, lugarA(L)).km)}` : ''}</span>
      <div class="fila-acciones"><button class="btn btn-chico ${dentro ? '' : 'btn-cta'}" data-sumar="${L.codigo}">${dentro ? 'Sacar' : 'Sumar al viaje'}</button><a class="btn btn-chico" href="#/lugar/${L.codigo}">Ver el lugar</a></div></div></article>`;
  };

  const pintarCerca = () => {
    if (eligiendoSalida()) { pintarSalida(); return; }
    const l = listaCerca();
    $('#cerca').innerHTML = `${fichaElegida()}<h2>Cerca de ${esc(desde()?.nombre || 'tu viaje')}</h2>
      <p class="chico">Kilómetros aproximados, por ruta.</p>
      <div class="fila-scroll carrusel">${l.map(({ L, d }) => `<article class="postal"><a href="#/lugar/${L.codigo}">${foto(L.fotos[0], '')}<b>${esc(L.titulo)}</b></a><span class="ubic">A unos ${km(d)}</span>
        <button class="btn btn-chico" data-sumar="${L.codigo}" aria-label="Sumar ${esc(L.titulo)}">${ico.mas} Sumar</button></article>`).join('')}</div>`;
  };

  const pintarParadas = async () => {
    const v = estado.viaje;
    const lugares = lugaresDe(v);
    if (eligiendoSalida() || !lugares.length) { $('#paradas').innerHTML = ''; return; }
    const guardados = await offline.cuantosGuardados(lugares);
    if (!$('#paradas') || v !== estado.viaje) return;
    const camino = [...(v.inicio ? [{ punto: punto(v.inicio) }] : []), ...lugares.filter((L) => L.coord).map(lugarA)];
    const tramos = hayRed ? camino.slice(1).map((p, i) => ruta(camino[i], p).km) : [];
    const total = tramos.reduce((s, n) => s + n, 0);
    const antes = (i) => tramos[v.inicio ? i : i - 1];
    const dias = Math.ceil(lugares.reduce((s, L) => s + diasDe(L), 0));
    const todo = guardados === lugares.length;
    $('#paradas').innerHTML = `<h2>${plural(lugares.length, 'parada', 'paradas')}</h2>
      <p class="chico">${total ? `Unos ${km(total)} por ruta. ` : ''}${plural(dias, 'día', 'días')} para conocer los lugares, sin contar el manejo.</p>
      <ol class="paradas">${lugares.map((L, i) => `<li><span class="n">${i + 1}</span>
        <a href="#/lugar/${L.codigo}"><b>${esc(L.titulo)}</b><span class="chico">${antes(i) ? `A unos ${km(antes(i))}` : esc(L.ubicacion)}</span></a>
        <span class="mover"><button data-mover="-1" data-codigo="${L.codigo}" aria-label="Subir ${esc(L.titulo)}" ${i === 0 ? 'disabled' : ''}>${ico.arriba}</button>
        <button data-mover="1" data-codigo="${L.codigo}" aria-label="Bajar ${esc(L.titulo)}" ${i === lugares.length - 1 ? 'disabled' : ''}>${ico.abajo}</button>
        <button data-sumar="${L.codigo}" aria-label="Sacar ${esc(L.titulo)}">${ico.cruz}</button></span></li>`).join('')}</ol>
      ${estado.usuario ? '' : '<button class="btn btn-cta ancho" id="registrar">Guardar este viaje</button>'}
      <button class="btn ancho" id="bajar">${ico.bajar} <span>${todo ? 'Se ve sin señal' : `Ver sin señal (${offline.pesoEstimado(lugares.length)} MB)`}</span></button>
      <a class="renglon" href="#/reservar">${ico.camper}<span><b>¿Lo querés hacer en casa rodante?</b><span class="chico">Podés alquilar nuestra camioneta</span></span>${ico.flecha}</a>
      <button class="btn btn-plano ancho" id="vaciar">Empezar otro viaje</button>`;
    $('#registrar')?.addEventListener('click', () => conCuenta('Registrate para guardar tu viaje', async () => { await sincronizarViaje(); avisar('Viaje guardado en tu cuenta'); pintarParadas(); }));
    $('#bajar').addEventListener('click', (e) => {
      const btn = e.currentTarget; const $t = btn.querySelector('span');
      conCuenta('Registrate para verlo sin señal', async () => {
        btn.disabled = true;
        try {
          const r = await offline.descargar(lugares, (p) => { $t.textContent = `Guardando ${Math.round(p * 100)}%`; });
          avisar(r.fallidas ? `Faltaron ${plural(r.fallidas, 'foto', 'fotos')}. Probá de nuevo con mejor señal` : 'Listo, el viaje se ve sin señal');
        } catch (er) { avisar(er.message); }
        if ($('#paradas')) pintarParadas();
      });
    });
    $('#vaciar').addEventListener('click', () => {
      if (!confirm(estado.usuario ? '¿Empezar otro viaje? Este queda guardado en tu cuenta.' : '¿Empezar otro viaje? Este se borra.')) return;
      usarViaje({ nombre: 'Mi viaje', lugares: [] });
      elegido = ''; pintarNav('viaje'); pintar(true); window.scrollTo(0, 0);
    });
  };

  const pintar = (encuadrar = false) => { pintarCabeza(); pintarCerca(); pintarParadas(); pintarMapa(encuadrar); };

  $('.viaje-lado').addEventListener('click', (e) => {
    const s = e.target.closest('[data-sumar]');
    const m = e.target.closest('[data-mover]');
    if (m) { moverEnViaje(m.dataset.codigo, Number(m.dataset.mover)); pintar(); return; }
    if (!s) return;
    const L = estado.porCodigo[s.dataset.sumar];
    const dentro = alternarEnViaje(L.codigo);
    elegido = '';
    if (dentro) medir('sumar', L.codigo);
    avisar(dentro ? `Sumaste ${L.titulo}` : `Sacaste ${L.titulo}`);
    pintarNav('viaje');
    pintar(true);
  });

  pintar();
  if (!$('#mapa')) return;
  try {
    const $m = $('#mapa');
    if (!$m) return;
    const nuevo = await crearMapa($m, {
      alTocarLugar(codigo) {
        const L = estado.porCodigo[codigo];
        if (eligiendoSalida()) { marcarSalida({ nombre: L.titulo, lat: L.coord[0], lng: L.coord[1] }); return; }
        elegido = codigo; pintarCerca(); pintarMapa();
      },
      alTocarMapa([lat, lng]) {
        if (eligiendoSalida()) {
          const c = (ciudades || []).map((x) => [x[0], distancia([lat, lng], [x[1], x[2]])]).sort((a, b) => a[1] - b[1])[0];
          marcarSalida({ nombre: c && c[1] < 25 ? c[0] : 'Punto en el mapa', lat, lng });
        } else if (elegido) { elegido = ''; pintarCerca(); pintarMapa(); }
      },
    });
    if (!nuevo) return;
    mapa = nuevo;
    pintarMapa(true);
  } catch (e) { const $m = $('#mapa'); if ($m) $m.innerHTML = `<p class="chico">${esc(e.message)}</p>`; }
}
