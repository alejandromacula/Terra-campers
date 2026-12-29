// "Recomendame a dónde ir": con de dónde se sale, cuántos kilómetros y cuántos días, arma una lista de lugares posibles.
import { ico } from './iconos.js';
import { alternarEnViaje, enViaje, estado, salirDesde } from './estado.js';
import { cargarRed, cercanos, distancia, km } from './mapa.js';
import { medir } from './medir.js';
import { SALIDAS } from './salidas.js';

const CLAVE = 'tc-recomendar';
const MARGEN = 1.4; // a quien pide 100 km también se le muestra lo que está a 130
const KMS = [50, 100, 200, 300, 500, 800, 1500];
const DIAS = [[1, '1 día'], [2, '2 días'], [3, '3 días'], [5, '4 o 5'], [7, 'Una semana'], [14, '2 semanas']];
const VELOCIDAD = 75; // km por hora, contando pueblos y algún mate
const DE_A = 20;
const llano = (t) => t.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

const leer = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch { return {}; } };
const guardar = (x) => { try { localStorage.setItem(CLAVE, JSON.stringify(x)); } catch { /* sin almacenamiento */ } };

const tiempo = (L) => L.datos.find(([k]) => /tiempo/i.test(k))?.[1]?.replace(/~/g, '') || '';
/* Lo mínimo que lleva conocer un lugar, en días. */
function minimo(L) {
  const t = tiempo(L).toLowerCase().replace(/un d[ií]a/g, '1 día').replace(/dos d[ií]as/g, '2 días');
  if (!t) return 0.5;
  if (/varios d[ií]as/.test(t)) return 3;
  if (/fin de semana/.test(t)) return 2;
  if (/medio d|½|\d\s*(h|min)\b|mediod[ií]a|una tarde|1 tarde/.test(t)) return 0.5;
  const m = t.match(/(\d+)(?:\s*(?:a|o|-|–)\s*\d+)?\s*(?:d[ií]a|noche)/);
  return m ? Number(m[1]) : 1;
}
const horas = (d) => d / VELOCIDAD;
const textoHoras = (h) => (h < 1 ? `${Math.max(10, Math.round(h * 6) * 10)} min` : `${(Math.round(h * 2) / 2).toLocaleString('es-AR')} h`);
/* Días que pide el viaje: los de visita más los que se van en la ruta cuando queda lejos. */
const necesita = (x) => x.min + Math.max(0, 2 * horas(x.d) - 4) / 8;

export async function vistaRecomendar({ $app, esc, foto, avisar, ir, pintarNav }) {
  const r = { salida: null, km: 200, dias: 2, ...leer() };
  $app.innerHTML = `<div class="pantalla recomendar">
    <div class="titulo"><h1>¿A dónde voy?</h1><p class="bajada">Decinos de dónde salís y cuánto tiempo tenés, y te mostramos a dónde podés ir.</p></div>
    <form class="form-recomendar" novalidate>
      <fieldset><legend>¿De dónde salís?</legend>
        <div class="busca-ciudad"><label class="campo"><span>Tu provincia o ciudad</span><input id="salida" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="sugeridas" value="${esc(r.salida?.nombre || '')}" placeholder="Escribí y elegí de la lista"></label>
          <ul id="sugeridas" role="listbox" hidden></ul></div>
        ${navigator.geolocation ? `<button type="button" class="btn btn-chico" id="aca">${ico.pin} Usar mi ubicación</button>` : ''}</fieldset>
      <fieldset><legend>¿Cuántos kilómetros querés manejar? <span>solo de ida</span></legend>
        <div class="chips">${KMS.map((n) => `<button type="button" class="chip" data-km="${n}">${n === 1500 ? 'Hasta 1.500' : n}</button>`).join('')}</div>
        <label class="campo corto"><span>O poné otro número</span><input id="kms" type="number" inputmode="numeric" min="1" max="5000" value="${Number(r.km)}"></label></fieldset>
      <fieldset><legend>¿Cuántos días tenés?</legend><div class="chips">${DIAS.map(([n, t]) => `<button type="button" class="chip" data-dias="${n}">${t}</button>`).join('')}</div></fieldset>
      <p class="error" role="alert" hidden></p><button class="btn btn-cta ancho">Recomendame</button>
    </form><section id="resultado" aria-live="polite"></section></div>`;
  const $ = (q) => $app.querySelector(q);
  const $err = $('.error'); const $s = $('#salida'); const $l = $('#sugeridas');
  const marcar = () => {
    $app.querySelectorAll('[data-km]').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.km) === Number(r.km)));
    $app.querySelectorAll('[data-dias]').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.dias) === Number(r.dias)));
  };
  marcar();
  $app.querySelectorAll('[data-km]').forEach((b) => b.addEventListener('click', () => { r.km = Number(b.dataset.km); $('#kms').value = r.km; marcar(); }));
  $app.querySelectorAll('[data-dias]').forEach((b) => b.addEventListener('click', () => { r.dias = Number(b.dataset.dias); marcar(); }));
  $('#kms').addEventListener('input', (e) => { r.km = Number(e.target.value); marcar(); });

  // ---- de dónde se sale
  let opciones = []; let activa = -1;
  const cerrar = () => { $l.hidden = true; $s.setAttribute('aria-expanded', 'false'); activa = -1; };
  const elegir = (x) => { r.salida = { nombre: x[0], lat: x[2], lng: x[3] }; $s.value = r.salida.nombre; $err.hidden = true; cerrar(); };
  const buscar = () => {
    // Primero lo que empieza así; después lo que lo tiene en el nombre o en otra palabra ("Lanús" lleva a la zona sur).
    const t = llano($s.value.trim()); const puntos = (x) => (llano(x[0]).startsWith(t) ? 0 : new RegExp(`(^|[ ,])${t.replace(/[^a-z0-9 ]/g, '.')}`).test(`${llano(x[0])} ${llano(x[1])} ${x[4]}`) ? 1 : 9);
    opciones = (r.salida || !t ? SALIDAS : SALIDAS.map((x) => [puntos(x), x]).filter(([p]) => p < 9).sort((a, b) => a[0] - b[0]).map(([, x]) => x)).slice(0, 8); activa = -1;
    $l.innerHTML = opciones.map((x, i) => `<li role="option" id="op-${i}" data-i="${i}">${esc(x[0])} <span class="chico">${esc(x[1])}</span></li>`).join('');
    $l.hidden = !opciones.length; $s.setAttribute('aria-expanded', String(!!opciones.length));
  };
  $s.addEventListener('input', () => { r.salida = null; buscar(); });
  $s.addEventListener('focus', () => { $s.select(); buscar(); });
  $s.addEventListener('blur', () => setTimeout(cerrar, 150));
  $s.addEventListener('keydown', (e) => {
    if ($l.hidden || !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Escape') { cerrar(); return; }
    if (e.key === 'Enter') { elegir(opciones[Math.max(0, activa)]); return; }
    activa = (activa + (e.key === 'ArrowDown' ? 1 : -1) + opciones.length) % opciones.length;
    [...$l.children].forEach((li, i) => li.setAttribute('aria-selected', i === activa)); $s.setAttribute('aria-activedescendant', `op-${activa}`);
  });
  $l.addEventListener('mousedown', (e) => { const li = e.target.closest('li'); if (li) { e.preventDefault(); elegir(opciones[li.dataset.i]); $s.blur(); } });
  $('#aca')?.addEventListener('click', (e) => {
    const b = e.currentTarget; b.disabled = true;
    navigator.geolocation.getCurrentPosition((p) => {
      if (!b.isConnected) return;
      const aca = [p.coords.latitude, p.coords.longitude];
      // Se muestra la zona más cercana para que se vea que la ubicación está bien; la cuenta usa el punto exacto.
      const c = SALIDAS.map((x) => [x, distancia(aca, [x[2], x[3]])]).sort((x, y) => x[1] - y[1])[0];
      r.salida = { nombre: c[1] < 60 ? c[0][0] : 'Mi ubicación', lat: aca[0], lng: aca[1] }; $s.value = r.salida.nombre; $err.hidden = true; b.disabled = false;
    }, () => { b.disabled = false; avisar('No pudimos ver tu ubicación. Elegí tu provincia.'); }, { timeout: 10000 });
  });

  // ---- resultado
  const fila = (x) => {
    const dentro = enViaje(x.L.codigo);
    return `<article class="recomendado"><a href="#/lugar/${x.L.codigo}">${foto(x.L.fotos[0], '')}</a><div><h3><a href="#/lugar/${x.L.codigo}">${esc(x.L.titulo)}</a></h3>
      <p class="chico">${esc(x.L.ubicacion.replaceAll(' · ', ', '))}</p>
      <p class="recomendado-datos"><b>${km(x.d)}</b><span>${textoHoras(horas(x.d))} de viaje</span>${tiempo(x.L) ? `<span>Para conocerlo: ${esc(tiempo(x.L).charAt(0).toLowerCase() + tiempo(x.L).slice(1))}</span>` : ''}</p>
      ${x.con ? `<p class="chico">Lo podés combinar con ${esc(x.con.L.titulo)}, a ${km(x.con.k)}.</p>` : ''}
      <button type="button" class="btn btn-chico ${dentro ? 'btn-ok' : ''}" data-suma="${x.L.codigo}" aria-pressed="${dentro}">${dentro ? `${ico.listo} En mi viaje` : `${ico.mas} Sumar al viaje`}</button></div></article>`;
  };
  const grupo = (id, t, sub, l) => (l.length ? `<section class="seccion" data-grupo="${id}"><h2>${t}</h2><p class="chico">${sub}</p><div class="recomendados">${l.slice(0, DE_A).map(fila).join('')}</div>${l.length > DE_A ? `<button type="button" class="btn" data-mas="${id}">Ver ${l.length - DE_A} más</button>` : ''}</section>` : '');
  let grupos = {};
  const recomendar = async (mover) => {
    await cargarRed();
    // En la llanura bonaerense hay rutas para todos lados: la red del mapa solo tiene las principales y de cerca daría de más.
    const aca = [r.salida.lat, r.salida.lng];
    const real = (x) => { const recta = distancia(aca, x.L.coord); return x.L.codigo.startsWith('BSA') && recta < 150 ? Math.min(x.d, recta * 1.28) : x.d; };
    const todos = cercanos({ punto: aca }).map((x) => ({ ...x, d: real(x), min: minimo(x.L) })).sort((x, y) => x.d - y.d);
    const cerca = todos.filter((x) => x.d <= r.km * MARGEN);
    const $r = $('#resultado'); if (!$r) return;
    if (!cerca.length) {
      grupos = { cerca: todos.slice(0, 6) };
      $r.innerHTML = `<div class="titulo"><h2>A ${km(r.km)} todavía no tenemos lugares</h2></div>${grupo('cerca', 'Lo más cerca que hay', `Desde ${esc(r.salida.nombre)}`, grupos.cerca)}`;
    } else {
      // Para combinar: el más cercano entre los que también entran.
      cerca.forEach((x) => { const o = cerca.filter((y) => y !== x).map((y) => ({ L: y.L, k: distancia(x.L.coord, y.L.coord) * 1.25 })).sort((a, b) => a.k - b.k)[0]; if (o && o.k < 45 && r.dias > x.min) x.con = o; });
      const alcanza = cerca.filter((x) => necesita(x) <= r.dias); const justo = cerca.filter((x) => necesita(x) > r.dias);
      grupos = { bien: alcanza.filter((x) => x.d <= r.km), margen: alcanza.filter((x) => x.d > r.km), justo };
      const dias = DIAS.find(([n]) => n === Number(r.dias))?.[1].toLowerCase() || `${r.dias} días`;
      $r.innerHTML = `<div class="titulo"><h2>${alcanza.length ? `${alcanza.length} ${alcanza.length === 1 ? 'lugar' : 'lugares'} para vos` : `En ${esc(dias)} no llegás cómodo a ninguno`}</h2><p class="chico">Desde ${esc(r.salida.nombre)}, del más cercano al más lejano. Kilómetros de ida, por ruta y aproximados.</p></div>
        ${grupo('bien', `Hasta ${km(r.km)}`, `Alcanzan para ${esc(dias)}`, grupos.bien)}
        ${grupo('margen', 'Un poco más lejos', 'Se pasan de los kilómetros que pusiste, pero por poco', grupos.margen)}
        ${grupo('justo', 'Con más días', 'Están a esa distancia, pero necesitan más tiempo o vas a pasar mucho rato manejando', justo)}`;
    }
    if (mover) $r.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  };
  $('#resultado').addEventListener('click', (e) => {
    const m = e.target.closest('[data-mas]'); const s = e.target.closest('[data-suma]');
    if (m) { m.previousElementSibling.insertAdjacentHTML('beforeend', grupos[m.dataset.mas].slice(DE_A).map(fila).join('')); m.remove(); }
    if (s) {
      const dentro = alternarEnViaje(s.dataset.suma);
      // El viaje arranca desde donde dijo que sale, si todavía no lo había marcado.
      if (dentro && !estado.viaje.inicio) salirDesde(r.salida);
      if (dentro) medir('sumar', s.dataset.suma);
      s.setAttribute('aria-pressed', dentro); s.classList.toggle('btn-ok', dentro); s.innerHTML = dentro ? `${ico.listo} En mi viaje` : `${ico.mas} Sumar al viaje`;
      avisar(dentro ? 'Sumado a Mi viaje' : 'Lo sacamos de tu viaje'); pintarNav('explorar');
    }
  });
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault(); $err.hidden = true;
    if (!r.salida && $s.value.trim()) { buscar(); if (opciones[0]) elegir(opciones[0]); cerrar(); }
    const falla = (t) => { $err.textContent = t; $err.hidden = false; };
    if (!r.salida) { falla($s.value.trim() ? 'No lo encontramos. Elegí tu provincia de la lista.' : 'Contanos de dónde salís.'); $s.focus(); return; }
    if (!(r.km > 0)) { falla('Poné cuántos kilómetros querés manejar.'); $('#kms').focus(); return; }
    guardar(r); medir('recomendar', `${r.km} km, ${r.dias} ${r.dias === 1 ? 'día' : 'días'}`);
    try { await recomendar(true); } catch { falla('No pudimos calcular las distancias. Probá de nuevo cuando tengas señal.'); }
  });
  // Al volver de una ficha, el resultado sigue ahí.
  if (r.salida && history.state?.recomendado) recomendar(false).catch(() => {});
  $('form').addEventListener('submit', () => history.replaceState({ recomendado: true }, ''));
}
