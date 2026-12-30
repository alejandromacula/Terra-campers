// Ficha de un lugar: foto que se funde con la página, la historia primero y carruseles para deslizar.
import { estado, enViaje, esVisitado, marcar } from './estado.js';
import { ico, icoDato } from './iconos.js';
import * as offline from './offline.js';
import { cargarRed, cercanos, corto, km, leerLinea, lugarA, mapaChico } from './mapa.js';
import { api } from './api.js';
import { conCuenta } from './cuenta.js';
import { medir } from './medir.js';
import { MAXIMO, preparar as prepararFoto, subir } from './fotos.js';

let $app, esc, avisar, ir, foto, compartir, acciones, corazon, favorito, textoAlternar;
export function preparar(x) { ({ $app, esc, avisar, ir, foto, compartir, acciones, corazon, favorito, textoAlternar } = x); }

// Los textos del libro usan ~ y puntos medios para ahorrar lugar; en la app se leen mejor sin eso.
const claro = (t) => String(t || '').replace(/~\s?/g, '').replace(/ · /g, ', ');
// Cuánto de un texto ya está dicho en otro (0 a 1), por palabras largas.
const palabras = (t) => new Set((t || '').toLowerCase().match(/[a-záéíóúñü0-9]{5,}/g) || []);
const repetido = (t, otro) => { const a = palabras(t); const b = palabras(otro); return a.size ? [...a].filter((x) => b.has(x)).length / a.size : 1; };
const parrafo = (t) => esc(claro(t)).replace(/([\w.+-]+@[\w-]+\.[\w.-]*\w)/g, '<a href="mailto:$1">$1</a>');
// Carrusel nativo: se desliza con el dedo; en compu, con las flechas.
export const carrusel = (nombre, tarjetas, clase = '') => `<div class="carru ${clase}" role="region" aria-label="${esc(nombre)}"><div class="carru-pista" tabindex="0">${tarjetas.join('')}</div>
  ${tarjetas.length > 1 ? `<div class="carru-pie"><button type="button" data-paso="-1" aria-label="Anterior" disabled>${ico.volver}</button><span class="carru-puntos" aria-hidden="true">${tarjetas.length > 10 ? '' : tarjetas.map((_, i) => `<i class="${i ? '' : 'si'}"></i>`).join('')}</span><button type="button" data-paso="1" aria-label="Siguiente">${ico.flecha}</button></div>` : ''}</div>`;
export function activarCarruseles($c) {
  $c.querySelectorAll('.carru').forEach((c) => {
    const p = c.querySelector('.carru-pista'); const t = [...p.children]; const b = [...c.querySelectorAll('[data-paso]')];
    if (t.length < 2) return;
    const actual = () => { if (p.scrollLeft + p.clientWidth >= p.scrollWidth - 4) return t.length - 1; const x = p.scrollLeft; return t.reduce((m, e, i) => (Math.abs(e.offsetLeft - t[0].offsetLeft - x) < Math.abs(t[m].offsetLeft - t[0].offsetLeft - x) ? i : m), 0); };
    const pintar = () => { const n = actual(); c.querySelectorAll('.carru-puntos i').forEach((x, i) => x.classList.toggle('si', i === n)); b[0].disabled = p.scrollLeft < 4; b[1].disabled = n === t.length - 1; };
    p.addEventListener('scroll', () => requestAnimationFrame(pintar), { passive: true });
    b.forEach((x) => x.addEventListener('click', () => { const n = Math.min(t.length - 1, Math.max(0, actual() + Number(x.dataset.paso))); p.scrollTo({ left: t[n].offsetLeft - t[0].offsetLeft, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); }));
    pintar();
  });
}

let extra = null;
async function cargarExtra() {
  extra ||= Promise.all(['lugares', 'senderos', 'planos', 'ver'].map((n) => fetch(`/extra/${n}.json`).then((r) => (r.ok ? r.json() : {})))).catch(() => { extra = null; return [{}, {}, {}, {}]; });
  return extra;
}
const CAMPER = ['pernocte', 'combustible', 'camino'];
const ICONO = [[/paisaje|selva|bosque|flora/i, 'montana'], [/vino|bodeg/i, 'copa'], [/ave|pajar|fauna/i, 'pata'], [/río|laguna|agua|glaciar|lago/i, 'agua'], [/museo|iglesia|capilla|obra|casco|nombre/i, 'historia'], [/sender|camin|subida/i, 'bota']];
const iconoDe = (t) => ico[ICONO.find(([r]) => r.test(t))?.[1] || 'pin'];
const seccion = (t, h, x = '') => `<section class="seccion" ${x}><h2>${esc(t)}</h2>${h}</section>`;

// Junta lo que el libro muestra con foto y lo que cuenta el texto largo, sin repetir. Devuelve { t, x, img, i }: i es el lugar en la lista original, para el plano.
const COMUN = /^(museo|parque|casa|municipal|historico|pulperia|iglesia|capilla|estacion|almacen|laguna|lago|teatro|plaza|bodega|balneario|club|cerro|provincial)$/;
const claves = (t) => (t.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').match(/[a-z0-9]{4,}/g) || []);
function paraVer(delTexto, conFoto) {
  const l = delTexto.map((h, i) => ({ ...h, i })).filter((h) => !/turismo\b|^informaci/i.test(h.t));
  for (const f of conFoto) {
    const a = claves(f.nombre);
    const puntos = (h) => { const b = new Set(claves(h.t)); const c = a.filter((x) => b.has(x)); return c.length && (c.length === a.length || c.some((x) => !COMUN.test(x))) ? c.length : 0; };
    const igual = l.filter((h) => !h.img).sort((x, y) => puntos(y) - puntos(x))[0];
    if (igual && puntos(igual)) { igual.img = f.img; if ((igual.x || '').length < f.texto.length) igual.x = f.texto; } else l.push({ t: f.nombre, x: f.texto, img: f.img, i: -1 });
  }
  return l.filter((h) => h.x).sort((a, b) => !!b.img - !!a.img);
}

export async function vistaLugar(codigo) {
  const L = estado.porCodigo[codigo];
  const [ext, senderos, planos, masVer] = await cargarExtra();
  const E = ext[codigo] || {};
  const S = senderos[codigo] || [];
  const R = estado.regiones[L.region];
  const usados = new Set(['Historia', 'Cómo llegar', 'Fauna', 'Flora', 'Qué hacer', 'Dónde comer', 'Imperdible', 'Antes de ir', 'Consejo fotográfico', 'Cielo nocturno', 'Senderos', 'Fiesta', 'Fiesta / evento', 'Si tenés un día más']);
  const bloque = (n) => L.bloques.find(([t]) => t === n)?.[1] || '';
  const cierre = (n) => L.cierre.find(([t]) => t === n)?.[1] || '';
  const txt = (n) => E[n]?.texto || '';

  // Lo que hace distinto al lugar, bien arriba. Si no hay sección de historia, va la primera del libro.
  const historia = txt('Historia') || bloque('Historia');
  const primera = historia ? 'La historia' : L.bloques[0][0];
  const curiosos = Object.entries(E).filter(([t, v]) => v.texto && !usados.has(t.split(':')[0]) && !/^(paisaje|por qué ir)/i.test(t)).map(([t, v]) => [t, v.texto]);
  const delLibro = L.bloques.filter(([t], i) => t !== 'Historia' && !(i === 0 && !historia) && !/sender|^el sendero|^por qué ir|^paisaje|^flora|^fauna/i.test(t) && !(S.length && /subida|camin/i.test(t)) && !curiosos.some(([x]) => x === t));
  const conocer = txt('Por qué ir') || Object.entries(E).find(([t]) => /^paisaje/i.test(t))?.[1].texto || bloque('Paisaje');

  const consejos = [
    ['camara', 'Para la foto', txt('Consejo fotográfico') || cierre('Consejo fotográfico')],
    ['corazon', 'No te lo pierdas', Object.entries(E).filter(([t]) => t.startsWith('Imperdible')).map(([, v]) => [v.texto, ...(v.items || []).map((i) => (i.x ? `${i.t}: ${i.x.charAt(0).toLowerCase()}${i.x.slice(1)}` : i.t))].filter(Boolean).join(' ')).join(' ')],
    ['reloj', 'Antes de ir', txt('Antes de ir') || cierre('Antes de ir')],
    ['fiesta', 'Fiesta', txt('Fiesta') || txt('Fiesta / evento')],
    ['luna', 'De noche', txt('Cielo nocturno') || cierre('Cielo nocturno')],
    ['comer', 'Dónde comer', [txt('Dónde comer'), ...(E['Dónde comer']?.items || []).map((i) => `${i.t}. ${i.x}`)].filter(Boolean).join(' ') || cierre('Dónde comer')],
    ['sol', 'Si tenés un día más', Object.entries(E).filter(([t]) => t.startsWith('Si tenés un día más')).map(([, v]) => [v.texto, ...(v.items || []).map((i) => `${i.t}. ${i.x}`)].filter(Boolean).join(' ')).join(' ') || cierre('Si tenés un día más')],
    ['pata', 'Para ver aves', cierre('Para pajarear')],
  ].filter(([, , t]) => t);
  // Del libro va solo lo que no está dicho en los textos largos.
  const dicho = [historia, conocer, ...curiosos.map(([, t]) => t), ...consejos.map(([, , t]) => t)].join(' ');
  const datos = [...curiosos, ...delLibro.filter(([, t]) => repetido(t, dicho) < 0.5)];
  const hacer = paraVer([...(E['Qué hacer']?.items || []), ...(masVer[codigo] || [])], /flora|fauna|aves/i.test(L.fila.titulo) ? [] : L.fila.items);
  const plano = (planos[codigo] || []).map(([i, la, lo]) => [hacer.findIndex((h) => h.i === i), la, lo]).filter(([i]) => i >= 0);
  const tituloVer = E['Qué hacer'] || masVer[codigo] ? 'Qué hacer' : L.fila.titulo;
  const fauna = [...(E.Fauna?.items || []), ...(E.Flora?.items || [])];
  const vida = fauna.length ? fauna : (/flora|fauna|aves/i.test(L.fila.titulo) ? L.fila.items.map((i) => ({ t: i.nombre, x: i.texto })) : []);
  const camper = L.iconos.filter(([t]) => CAMPER.includes(t));
  const otros = L.iconos.filter(([t]) => !CAMPER.includes(t));
  const creditos = L.fotos.map((f) => estado.guia.creditos[f]).filter(Boolean);
  const dentro = enViaje(codigo);
  const fui = esVisitado(codigo);

  $app.innerHTML = `<div class="pantalla ficha-lugar">
    <header class="ficha-hero">${foto(L.fotos[0], '', false, 'eager')}
      <div class="ficha-titulo"><span class="zona">${esc(R?.nombre || '')}</span><h1>${esc(L.titulo)}</h1><span class="ubic">${esc(L.ubicacion.replaceAll(' · ', ', '))}</span></div></header>
    <div class="ficha-intro">
    <p class="bajada">${esc(claro(L.bajada))}</p>
    <div class="acciones-ficha">
      <button class="btn btn-grande ${dentro ? 'btn-ok' : 'btn-suma'}" data-alternar="${codigo}" aria-pressed="${dentro}">${textoAlternar(dentro, true)}</button>
      ${favorito(codigo)}
      <button class="btn ${fui ? 'btn-ok' : ''}" data-accion="fui" aria-pressed="${fui}">${ico.listo} <span>${fui ? 'Ya fui' : 'Marcar que fui'}</span></button>
      <button class="btn" data-accion="guardar">${ico.bajar} <span id="txt-guardar">Ver sin señal</span></button>
    </div>
    <section class="historia" id="historia"><h2>${esc(primera)}</h2><p>${parrafo(historia || L.bloques[0][1])}</p></section>
    </div>
    ${datos.length ? carrusel('Datos del lugar', datos.map(([t, x]) => `<article class="tarj tarj-dato">${iconoDe(t)}<h3>${esc(t)}</h3><p>${parrafo(x)}</p></article>`)) : ''}
    ${conocer ? seccion('Cómo es', `<p class="texto">${parrafo(conocer)}</p>`) : ''}
    <figure class="galeria-grande">${foto(L.destacada.img, L.destacada.titulo, false)}<figcaption><b>${esc(L.destacada.titulo)}.</b> ${esc(claro(L.destacada.sub))}</figcaption></figure>
    ${hacer.length ? seccion(tituloVer, `${plano.length > 1 ? '<div class="mapa mapa-chico" data-mapa id="plano"></div>' : ''}${carrusel(tituloVer, hacer.map((h, i) => `<article class="tarj ${h.img ? 'tarj-foto' : ''}">${h.img ? foto(h.img, h.t) : ''}${plano.length > 1 ? `<span class="n">${i + 1}</span>` : ''}<h3>${esc(h.t)}</h3><p>${parrafo(h.x)}</p></article>`))}`) : ''}
    ${S.length ? seccion(S.length > 1 ? 'Senderos' : 'Sendero', `${S.some((s) => s.linea) ? carrusel('Senderos', S.map((s, i) => (!s.linea ? '' : `<article class="tarj tarj-sendero"><div class="mapa mapa-chico" data-mapa data-sendero="${i}"></div>
      <h3>${esc(s.nombre)}</h3><p>${esc(s.texto)}</p>${s.subida ? `<p class="subida">${ico.montana}<span>${esc(s.subida)}</span></p>` : ''}
      ${s.datos.length ? `<dl class="cifras">${s.datos.map(([v, k]) => `<div><dd>${esc(v)}</dd><dt>${esc(k)}</dt></div>`).join('')}</dl>` : ''}</article>`)).filter(Boolean)) + '<p class="chico">El recorrido y los kilómetros salen del mapa y son aproximados. Antes de salir, preguntá en el lugar cómo está el sendero.</p>' : ''}
      ${S.some((s) => !s.linea) ? `<div class="otras-caminatas">${S.some((s) => s.linea) ? '<h3>Otras caminatas</h3>' : ''}${S.filter((s) => !s.linea).map((s) => `<div>${ico.bota}<p><b>${esc(s.nombre)}</b>${esc(s.texto)}${s.datos.length ? `<span>${s.datos.map(([v, k]) => esc(`${v} ${k}`.trim())).join(', ')}</span>` : ''}</p></div>`).join('')}</div>` : ''}`) : ''}
    ${consejos.length ? seccion('Consejos', carrusel('Consejos', consejos.map(([i, t, x]) => `<article class="tarj ${i === 'camara' ? 'tarj-verde' : ''}">${ico[i]}<h3>${t}</h3><p>${parrafo(x)}</p></article>`))) : ''}
    ${vida.length ? `<section class="caja-vida"><h2>${E.Fauna?.items?.length || !/flora/i.test(L.fila.titulo) ? 'Flora y fauna' : esc(L.fila.titulo)}</h2>${vida.slice(0, 5).map((v) => `<div><span>${/árbol|bosque|flor|arbust|pino|lenga|ñire|aliso|cact|pasto|helecho|palm|quebracho/i.test(`${v.t} ${v.x}`) && !/ciervo|zorro|cóndor|ave|pato|carpintero/i.test(v.t) ? ico.arbol : ico.pata}</span><p><b>${esc(v.t)}</b>${esc(claro(v.x))}</p></div>`).join('')}</section>` : ''}
    <section class="casa-rodante" id="casa-rodante"><h2>${ico.camper} Si vas en casa rodante</h2>
      <div class="iconos">${camper.map(([t, est, x]) => `<div class="icono ${est}">${icoDato(t, est)}<span>${esc(claro(x))}</span></div>`).join('')}</div>
      <p>${parrafo(cierre('En la camper'))}</p><p class="chico">Si vas en auto, lo de dormir en el vehículo no te hace falta. El camino y la nafta sí.</p></section>
    <section class="seccion"><h2>Para llegar</h2>${txt('Cómo llegar') ? `<p class="texto">${parrafo(txt('Cómo llegar'))}</p>` : ''}
      <dl class="datos">${L.datos.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(claro(v))}</dd></div>`).join('')}${otros.filter(([t]) => !L.datos.some(([k]) => k.toLowerCase().startsWith(t))).map(([t, , x]) => `<div><dt>${t === 'altura' ? 'Altura' : esc(t)}</dt><dd>${esc(claro(x))}</dd></div>`).join('')}</dl>
      <a class="btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${L.titulo}, ${L.ubicacion.replaceAll(' · ', ', ')}, Argentina`)}" target="_blank" rel="noopener">Abrir en Google Maps</a></section>
    <section class="seccion" id="comentarios"><h2>¿Fuiste? Sumá lo que sabés</h2>
      <p class="texto">Un consejo, algo que cambió o un dato que falta. Lo leemos y lo publicamos acá.</p>
      <form novalidate><label class="campo"><span>Tu comentario</span><textarea name="texto" rows="3" maxlength="1000" required></textarea></label>
        <div class="fotos-elegidas"></div><label class="btn elegir-fotos">${ico.camara} <span>Agregar fotos</span><input type="file" accept="image/*" multiple></label>
        <p class="chico" id="aviso-fotos" hidden>Usá fotos tuyas. Al enviarlas nos dejás publicarlas en la web y en nuestro Instagram, con tu nombre.</p><p class="error" role="alert" hidden></p><button class="btn">Enviar comentario</button></form>
      <div id="lista-comentarios"></div></section>
    <section class="seccion" id="cerca-lugar"><h2>Cerca de acá</h2><div class="mapa mapa-chico" data-mapa id="mapa-cerca"></div><div id="lista-cerca"></div></section>
    ${creditos.length ? `<p class="credito">Fotos: ${creditos.map((c) => c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.autor)}</a> (${esc(c.licencia)})` : `${esc(c.autor)} (${esc(c.licencia)})`).join(', ')}</p>` : ''}
  </div>`;
  document.body.classList.add('en-ficha');
  activarCarruseles($app);
  const $ = (q) => $app.querySelector(q);

  const $a = acciones(`<button class="btn-redondo" data-accion="volver" aria-label="Volver">${ico.volver}</button><button class="btn-redondo" data-accion="compartir" aria-label="Compartir">${ico.compartir}</button>${corazon(codigo)}`);
  $a.querySelector('[data-accion=volver]').addEventListener('click', () => (history.length > 1 ? history.back() : ir('/explorar')));
  $a.querySelector('[data-accion=compartir]').addEventListener('click', () => { medir('compartir', codigo); compartir(L.titulo, `${L.titulo}, ${L.ubicacion.replaceAll(' · ', ', ')}`, `${location.origin}/lugar/${codigo}?o=c`); });
  $('[data-accion=fui]').addEventListener('click', (e) => {
    const b = e.currentTarget;
    conCuenta('Registrate para marcar los lugares a los que fuiste', () => {
      const si = marcar(codigo, 'visitado');
      b.setAttribute('aria-pressed', si); b.classList.toggle('btn-ok', si); b.querySelector('span').textContent = si ? 'Ya fui' : 'Marcar que fui';
      if (si) { avisar('Sumado a tu mapa. Lo ves en Perfil'); medir('fui', codigo); }
    });
  });
  const $txt = $('#txt-guardar');
  $('[data-accion=guardar]').addEventListener('click', () => conCuenta('Registrate para guardarlo en el teléfono', async () => {
    try {
      const r = await offline.descargar([L], (p) => { $txt.textContent = `Guardando ${Math.round(p * 100)}%`; });
      $txt.textContent = r.fallidas ? 'Faltaron fotos' : 'Guardado';
      medir('sin_senal', codigo);
      avisar(r.fallidas ? 'Faltaron algunas fotos. Probá de nuevo con mejor señal' : 'Listo, este lugar se ve sin señal');
    } catch (e) { $txt.textContent = 'Ver sin señal'; avisar(e.message); }
  }));
  offline.guardado(L).then((g) => { if (g && $txt.isConnected) $txt.textContent = 'Guardado'; });

  $('a[href*="google.com/maps"]').addEventListener('click', () => medir('mapa_externo', codigo));

  // ---- comentarios
  const $c = $('#comentarios');
  let elegidas = [];
  const $e = $c.querySelector('.fotos-elegidas');
  const pintarFotos = () => {
    $e.innerHTML = elegidas.map((x, i) => `<div><img src="${x.url}" alt="Foto ${i + 1}"><button type="button" data-sacar="${i}" aria-label="Sacar la foto ${i + 1}">×</button></div>`).join('');
    $c.querySelector('#aviso-fotos').hidden = !elegidas.length;
    $c.querySelector('.elegir-fotos').hidden = elegidas.length >= MAXIMO;
  };
  $c.querySelector('input[type=file]').addEventListener('change', async (e) => {
    const $err = $c.querySelector('form .error'); $err.hidden = true;
    const l = [...e.target.files]; e.target.value = '';
    if (elegidas.length + l.length > MAXIMO) avisar(`Hasta ${MAXIMO} fotos por comentario`);
    for (const a of l.slice(0, MAXIMO - elegidas.length)) {
      try { const blob = await prepararFoto(a); elegidas.push({ blob, url: URL.createObjectURL(blob) }); pintarFotos(); } catch (er) { $err.textContent = er.message; $err.hidden = false; }
    }
  });
  $e.addEventListener('click', (e) => { const b = e.target.closest('[data-sacar]'); if (!b) return; const [x] = elegidas.splice(Number(b.dataset.sacar), 1); URL.revokeObjectURL(x.url); pintarFotos(); });
  const verComentarios = async () => {
    const { comentarios, fotos_visibles: conGaleria } = await api(`/comentarios/${codigo}`).catch(() => ({ comentarios: [] }));
    if (!$c.isConnected) return;
    // La galería queda apagada hasta que se habilite desde el panel.
    const publicas = conGaleria ? comentarios.filter((c) => c.estado === 'publicado').flatMap((c) => c.fotos.map((f) => [f, c.nombre])) : [];
    $app.querySelector('#fotos-gente')?.remove();
    if (publicas.length) {
      $c.insertAdjacentHTML('beforebegin', `<section class="seccion" id="fotos-gente"><h2>Fotos de quienes fueron</h2>${carrusel('Fotos de quienes fueron', publicas.map(([f, n]) => `<figure class="foto-gente"><img src="/api/comentarios/foto/${f}.jpg" alt="Foto de ${esc(n)}" loading="lazy"><figcaption>${esc(n)}</figcaption></figure>`))}</section>`);
      activarCarruseles($app.querySelector('#fotos-gente'));
    }
    $c.querySelector('#lista-comentarios').innerHTML = comentarios.map((c) => `<article class="comentario"><b>${esc(c.nombre)}</b> <span class="chico">${new Date(c.creado_en).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })}${c.estado === 'pendiente' ? ', lo estamos leyendo' : ''}</span><p>${esc(c.texto)}</p>${c.fotos.length ? `<div class="fotos-elegidas">${c.fotos.map((f) => `<div><img src="/api/comentarios/foto/${f}.jpg" alt="Foto de ${esc(c.nombre)}" loading="lazy"></div>`).join('')}</div>` : ''}${c.mio ? `<button class="btn-texto" data-borrar="${c.id}">Borrar</button>` : ''}</article>`).join('');
  };
  $c.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target; const $err = f.querySelector('.error'); const texto = f.texto.value.trim();
    $err.hidden = true;
    if (texto.length < 5) { $err.textContent = 'Escribí un poco más.'; $err.hidden = false; return; }
    conCuenta('Registrate para enviar tu comentario', async () => {
      const b = f.querySelector('button'); b.disabled = true;
      try {
        const { id } = await api(`/comentarios/${codigo}`, { metodo: 'POST', cuerpo: { texto } });
        let fallaron = 0;
        for (const [i, x] of elegidas.entries()) { b.textContent = `Subiendo foto ${i + 1} de ${elegidas.length}`; try { await subir(id, x.blob); } catch { fallaron++; } }
        medir('comentar', codigo); f.reset(); elegidas.forEach((x) => URL.revokeObjectURL(x.url)); elegidas = []; pintarFotos();
        avisar(fallaron ? `Recibimos tu comentario, pero ${fallaron === 1 ? 'una foto no se subió' : `${fallaron} fotos no se subieron`}` : 'Gracias. Lo leemos y lo publicamos'); await verComentarios();
      } catch (er) { $err.textContent = er.message; $err.hidden = false; }
      b.disabled = false; b.textContent = 'Enviar comentario';
    });
  });
  $c.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-borrar]');
    if (!b || !confirm('¿Borrar tu comentario?')) return;
    try { await api(`/comentarios/${b.dataset.borrar}`, { metodo: 'DELETE' }); await verComentarios(); } catch (er) { avisar(er.message); }
  });
  verComentarios();

  // ---- mapas
  if (plano.length > 1) {
    mapaChico($('#plano'), (m) => {
      plano.forEach(([i, la, lo]) => m.punto([la, lo], i + 1, 'pin-numero'));
      m.encuadrar(plano.map(([, la, lo]) => [la, lo]), 16, 34);
    });
  }
  $app.querySelectorAll('[data-sendero]').forEach((c) => mapaChico(c, (m) => {
    const s = S[c.dataset.sendero]; const l = leerLinea(s.linea);
    m.linea(l); m.punto(l[0], '', 'pin-salida'); m.punto(l.at(-1), '', 'pin-inicio');
    m.encuadrar(l, 15, 34); m.carteles([{ punto: l[0], texto: s.desde, lado: 'left' }, { punto: l.at(-1), texto: s.hasta }].filter((x) => x.texto));
  }));
  if (!L.coord) { $('#cerca-lugar').remove(); return; }
  try { await cargarRed(); } catch { $('#cerca-lugar')?.remove(); return; }
  if (!$('#lista-cerca')) return;
  // Hasta tres lugares; no se repiten los que están en el mismo punto.
  const cerca = cercanos(lugarA(L), [codigo]).slice(0, 4);
  $('#lista-cerca').innerHTML = cerca.map(({ L: x, d }) => `<a class="renglon" href="/lugar/${x.codigo}">${foto(x.fotos[0], '')}<span><b>${esc(x.titulo)}</b><span class="chico">${d < 3 && corto(x) === corto(L) ? 'También sale de acá' : `A unos ${km(d)}`}</span></span>${ico.flecha}</a>`).join('');
  mapaChico($('#mapa-cerca'), (m) => {
    m.pintar({ lista: [L, ...cerca.map((x) => x.L)], visitados: [codigo] });
    m.encuadrar([L.coord, ...cerca.map((x) => x.L.coord)], 11, 44);
    m.carteles([L, ...cerca.map((x) => x.L)].map((x) => ({ punto: x.coord, texto: corto(x), lado: x.coord[1] < L.coord[1] ? 'left' : 'right' })));
  }, { sinCiudades: true });
}
