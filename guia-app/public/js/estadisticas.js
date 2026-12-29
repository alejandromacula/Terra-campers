// Panel: estadísticas de uso.
import { visitante } from './medir.js';
import { api } from './api.js';
import { estado, cargarGuia } from './estado.js';
import { ico } from './iconos.js';
import { GUIAS } from './guias.js';

const PANTALLA = { explorar: 'Explorar', lugar: 'Página de un lugar', viaje: 'Mi viaje', recomendar: 'Recomendame a dónde ir', reservar: 'Reservar', perfil: 'Perfil', guia: 'Landing de una guía', datos: 'Datos del contrato', '': 'Otra' };
const APARATO = { iphone: 'iPhone', android: 'Android', compu: 'Computadora', otro: 'Otro' };
const ACCION = { recomendar: 'Pidió una recomendación', instalar: 'Agregar al inicio', guardar: 'Agregó a favoritos', fui: 'Marcó que fue', sumar: 'Sumó al viaje', compartir: 'Compartió', comentar: 'Comentó', buscar: 'Buscó', sin_resultado: 'Buscó y no encontró', sin_senal: 'Guardó para ver sin señal', registro: 'Se registró', guia_mail: 'Dejó el mail por la guía', guia_pdf: 'Abrió el PDF', reserva: 'Pidió una reserva', recorrido: 'Recorrido guiado', azar: 'Pidió un lugar al azar', mapa_externo: 'Abrió Google Maps', instagram: 'Fue a Instagram' };
const n0 = (x) => Math.round(x).toLocaleString('es-AR');
const n1 = (x) => x.toLocaleString('es-AR', { maximumFractionDigits: 1 });
const tiempo = (s) => { const x = Math.round(s); return x < 60 ? `${x} s` : x < 3600 ? `${Math.floor(x / 60)} min${x % 60 && x < 600 ? ` ${x % 60} s` : ''}` : `${Math.floor(x / 3600)} h ${Math.round((x % 3600) / 60)} min`; };
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '0%');
const cuando = (d) => new Date(d).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' });
const diaCorto = (d) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DESTINOS = () => [...Object.entries(GUIAS).map(([id, g]) => [`/guia/${id}`, `Guía: ${g.nombre}`]), ['/explorar', 'Explorar'], ['/viaje', 'Mi viaje'], ['/reservar', 'Reservar'], ...(estado.guia?.lugares || []).map((L) => [`/lugar/${L.codigo}`, `Lugar: ${L.titulo}`])];
const mover = (tipo, f, n) => { const x = new Date(`${f}T00:00:00Z`); if (tipo === 'mes') return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + n, 1)).toISOString().slice(0, 10); return new Date(x.getTime() + n * (tipo === 'semana' ? 7 : 1) * 86400e3).toISOString().slice(0, 10); };

export async function vistaEstadisticas({ $app, esc, solapas, avisar }, params) {
  let tipo = ['dia', 'semana', 'mes', 'todo'].includes(params.get('periodo')) ? params.get('periodo') : 'mes';
  let fecha = params.get('fecha') || '';
  let origen = params.get('origen_filtro') || '';
  let mias = false; // incluir las visitas de quien administra
  let orden = 'vistas';
  await cargarGuia().catch(() => {});
  const lugar = (c) => estado.porCodigo[c]?.titulo || c;
  const guia = (c) => GUIAS[c]?.nombre || c;
  $app.innerHTML = `<div class="pantalla"><div class="titulo"><h1>Estadísticas</h1></div>${solapas('estadisticas')}
    <div class="filtros-est"><div class="segmentos" role="group" aria-label="Período">${[['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['todo', 'Histórico']].map(([d, t]) => `<button data-periodo="${d}" aria-pressed="${d === tipo}">${t}</button>`).join('')}</div>
      <div class="pasa-fecha"><button class="btn btn-chico" data-mueve="-1" aria-label="Período anterior">${ico.volver}</button><label><b id="que-fecha"></b><input type="date" id="fecha" aria-label="Elegir fecha"></label><button class="btn btn-chico" data-mueve="1" aria-label="Período siguiente">${ico.flecha}</button></div>
      <label class="campo"><span>Origen</span><select id="origen"><option value="">Todos</option></select></label>
      <label class="interruptor sin-mias"><span>Sin contar mis visitas</span><input type="checkbox" role="switch" id="sin-mias" checked></label></div>
    <div id="est" class="est"><p class="chico">Cargando…</p></div>
    <section class="panel" id="enlaces"></section></div>`;
  const $e = $app.querySelector('#est');
  let d = null;

  const deDonde = (c) => d.nombres[c] || { directo: 'Directo', compartido: 'Compartido por alguien', instagram: 'Instagram, sin link propio' }[c] || c;
  const caja = (t, sub, h, x = '') => `<section class="panel ${x}"><div><h2>${t}</h2>${sub ? `<p class="chico">${sub}</p>` : ''}</div>${h}</section>`;
  const vacio = '<p class="chico">Todavía no hay datos en este período.</p>';
  // Barras horizontales: nombre, valor y, abajo, un detalle opcional.
  const barras = (l, max = Math.max(1, ...l.map((x) => x.v))) => (l.length ? `<div class="barras">${l.map((x) => `<div><span>${x.link ? `<a href="${x.link}">${esc(x.t)}</a>` : esc(x.t)}</span><b>${x.r ?? n0(x.v)}</b><i style="--p:${(x.v / max) * 100}%"></i>${x.s ? `<small>${esc(x.s)}</small>` : ''}</div>`).join('')}</div>` : vacio);
  const tabla = (cab, filas) => (filas.length ? `<div class="tabla-caja"><table class="tabla"><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${filas.map((f) => `<tr>${f.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : vacio);

  const cambio = (a, b, muestra) => {
    if (!b || muestra < 10) return '<small>&nbsp;</small>';
    const x = Math.round(((a - b) / b) * 100);
    return `<small class="${x > 0 ? 'sube' : x < 0 ? 'baja' : ''}">${x > 0 ? '▲ ' : x < 0 ? '▼ ' : ''}${x ? `${Math.abs(x)}% ${x > 0 ? 'más' : 'menos'} que antes` : 'igual que antes'}</small>`;
  };
  const tarjetas = () => {
    const { ahora: a } = d; const b = d.antes || {};
    return `<div class="cifras-est">${[['Personas', n0(a.visitantes), a.visitantes, b.visitantes], ['Visitas', n0(a.visitas), a.visitas, b.visitas], ['Tiempo por visita', tiempo(a.segundos), a.segundos, b.segundos], ['Lugares por visita', n1(a.lugares), a.lugares, b.lugares],
      ['Se registraron', n0(a.registros), a.registros, b.registros], ['Mails por guías', n0(a.mails), a.mails, b.mails], ['Abrieron el PDF', n0(a.pdf), a.pdf, b.pdf], ['Pidieron reserva', n0(a.reservas), a.reservas, b.reservas]]
      .map(([t, v, x, y]) => `<div><span>${t}</span><b>${v}</b>${cambio(x, y, b.visitas || 0)}</div>`).join('')}</div>`;
  };

  // Columnas por hora, día, semana o mes, según lo largo del período.
  const columnas = () => {
    let s = d.serie.map((x) => ({ ...x, n: d.periodo.tipo === 'dia' ? `${Number(x.dia)} h` : diaCorto(x.dia) }));
    let sub = d.periodo.tipo === 'dia' ? 'Por hora' : 'Por día';
    if (s.length > 366) {
      const m = {}; s.forEach((x) => { const k = x.dia.slice(0, 7); (m[k] ||= { dia: k, n: `${MESES[Number(k.slice(5)) - 1].slice(0, 3)} ${k.slice(2, 4)}`, visitas: 0 }).visitas += x.visitas; }); s = Object.values(m); sub = 'Por mes';
    } else if (s.length > 62) {
      const w = []; for (let i = s.length; i > 0; i -= 7) { const g = s.slice(Math.max(0, i - 7), i); w.unshift({ dia: g[0].dia, n: g[0].n, largo: `${g[0].n} al ${g.at(-1).n}`, visitas: g.reduce((t, x) => t + x.visitas, 0) }); } s = w; sub = 'Por semana';
    }
    if (s.length < 2) return '';
    const tope = Math.max(1, ...s.map((x) => x.visitas));
    const paso = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 50000].find((x) => x * 4 >= tope) || tope / 4;
    const max = Math.max(paso * Math.ceil(tope / paso), 1);
    const marcas = Array.from({ length: Math.round(max / paso) + 1 }, (_, i) => i * paso);
    const cada = Math.ceil(s.length / 7);
    return caja('Visitas', sub, `<div class="cols"><div class="cols-eje" aria-hidden="true">${marcas.map((m) => `<span style="bottom:${(m / max) * 100}%">${n0(m)}</span>`).join('')}</div>
      <div class="cols-area"><div class="cols-barras">${marcas.map((m) => `<hr style="bottom:${(m / max) * 100}%">`).join('')}${s.map((x) => `<button type="button" aria-label="${x.largo || x.n}: ${n0(x.visitas)} visitas" data-globito="${n0(x.visitas)} ${x.visitas === 1 ? 'visita' : 'visitas'}|${x.largo || x.n}"><i style="height:${(x.visitas / max) * 100}%"></i></button>`).join('')}</div>
      <div class="cols-pie" aria-hidden="true">${s.map((x, i) => `<span>${(s.length - 1 - i) % cada === 0 ? x.n : ''}</span>`).join('')}</div></div></div>
      <details><summary>Ver en tabla</summary>${tabla(['Fecha', 'Visitas'], s.map((x) => [x.largo || x.n, n0(x.visitas)]))}</details>`, 'ancha');
  };

  const embudo = () => {
    const e = d.embudo;
    const l = [['Entraron', e.entraron], ['Abrieron un lugar', e.lugar], ['Leyeron más de la mitad', e.leyeron], ['Guardaron o sumaron algo', e.hicieron], ['Se registraron', e.registro], ['Miraron Reservar', e.reservar], ['Pidieron una reserva', e.pidieron]];
    return caja('Hasta dónde llegan', 'Personas que hicieron cada cosa, sobre el total que entró', barras(l.map(([t, v]) => ({ t, v, r: `${n0(v)}`, s: v === e.entraron ? '' : `${pct(v, e.entraron)} de las personas` })), Math.max(1, e.entraron)));
  };

  const calor = () => {
    const m = {}; d.horas.forEach((x) => { const k = `${x.dia}-${Math.floor(x.hora / 3)}`; m[k] = (m[k] || 0) + x.n; });
    const max = Math.max(1, ...Object.values(m));
    const D = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    return caja('Cuándo entran', 'Visitas por día y hora de Argentina. Más oscuro, más visitas', `<div class="calor"><span></span>${[0, 3, 6, 9, 12, 15, 18, 21].map((h) => `<span>${h} h</span>`).join('')}
      ${D.map((t, i) => `<span>${t.slice(0, 3)}</span>${Array.from({ length: 8 }, (_, h) => { const v = m[`${i}-${h}`] || 0; return `<button type="button" aria-label="${t} de ${h * 3} a ${h * 3 + 3}: ${v} visitas" data-globito="${v} ${v === 1 ? 'visita' : 'visitas'}|${t}, ${h * 3} a ${h * 3 + 3} h" style="--o:${v ? 0.12 + 0.88 * (v / max) : 0}"></button>`; }).join('')}`).join('')}</div>`);
  };

  const COL = [['vistas', 'Vistas', n0], ['visitantes', 'Personas', n0], ['segundos', 'Tiempo', tiempo], ['scroll', 'Bajaron hasta', (x) => `${Math.round(x)}%`], ['guardados', 'Favoritos', n0], ['sumados', 'Al viaje', n0], ['fueron', 'Ya fueron', n0]];
  const lugares = (todos) => {
    const l = [...d.lugares].sort((a, b) => (b[orden] || 0) - (a[orden] || 0));
    const q = todos ? l : l.slice(0, 12);
    return l.length ? `<div class="tabla-caja"><table class="tabla"><thead><tr><th>Lugar</th>${COL.map(([k, t]) => `<th aria-sort="${orden === k ? 'descending' : 'none'}"><button data-orden="${k}">${t}${orden === k ? ' ▾' : ''}</button></th>`).join('')}</tr></thead>
      <tbody>${q.map((x) => `<tr><td><a href="#/lugar/${esc(x.clave)}">${esc(lugar(x.clave))}</a></td>${COL.map(([k, , f]) => `<td>${f(x[k] || 0)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${!todos && l.length > 12 ? `<button class="btn btn-chico" data-todos>Ver los ${l.length}</button>` : ''}` : vacio;
  };

  // Frases con lo que conviene mirar. Solo cuando hay datos suficientes como para que signifiquen algo.
  const ideas = () => {
    const o = []; const { ahora: a, embudo: e } = d;
    if (a.visitas < 30) return caja('Para tener en cuenta', '', `<p>Hay ${a.visitas === 1 ? 'una visita' : `${n0(a.visitas)} visitas`} en este período. Con menos de 30 los porcentajes cambian mucho por una sola persona: usalos como referencia y no para decidir.</p>`, 'ancha');
    const conVistas = d.lugares.filter((x) => x.vistas >= 10);
    const lee = [...conVistas].sort((x, y) => y.segundos - x.segundos)[0];
    if (lee) o.push(`<b>${esc(lugar(lee.clave))}</b> es donde más se quedan: ${tiempo(lee.segundos)} en promedio. Es buen tema para una publicación.`);
    const quiere = [...conVistas].filter((x) => x.guardados + x.sumados > 2).sort((x, y) => (y.guardados + y.sumados) / y.vistas - (x.guardados + x.sumados) / x.vistas)[0];
    if (quiere && quiere !== lee) o.push(`<b>${esc(lugar(quiere.clave))}</b> es el que más ganas da: lo guardaron o sumaron ${n0(quiere.guardados + quiere.sumados)} veces en ${n0(quiere.vistas)} vistas.`);
    const corta = [...conVistas].filter((x) => x.scroll < 35).sort((x, y) => y.vistas - x.vistas)[0];
    if (corta) o.push(`En <b>${esc(lugar(corta.clave))}</b> casi no bajan (${Math.round(corta.scroll)}% de la página). Revisá la foto y el primer texto.`);
    if (d.vacias[0]?.n >= 2) o.push(`Buscan <b>“${esc(d.vacias[0].clave)}”</b> y no hay nada. Puede ser un lugar para sumar.`);
    const g = [...d.guias].filter((x) => x.vieron >= 10).sort((x, y) => y.mails / y.vieron - x.mails / x.vieron)[0];
    if (g) o.push(`La guía que mejor funciona es <b>${esc(guia(g.clave))}</b>: dejaron el mail ${pct(g.mails, g.vieron)} de quienes la vieron.`);
    if (e.reservar >= 10 && e.pidieron / e.reservar < 0.1) o.push(`${n0(e.reservar)} personas miraron Reservar y ${e.pidieron === 1 ? 'pidió una' : `pidieron ${n0(e.pidieron)}`}. Mirá si el precio, las fechas o el formulario las frenan.`);
    const r = d.origenes.filter((x) => x.visitas >= 10).sort((x, y) => y.segundos - x.segundos)[0];
    if (r && d.origenes.length > 1) o.push(`Quienes llegan desde <b>${esc(deDonde(r.clave))}</b> son los que más tiempo se quedan (${tiempo(r.segundos)}).`);
    return o.length ? caja('Para tener en cuenta', '', `<ul class="ideas">${o.slice(0, 5).map((x) => `<li>${x}</li>`).join('')}</ul>`, 'ancha') : '';
  };

  // Quién dejó el mail por una guía y si abrió el que le mandamos.
  // Tabla de quiénes descargaron guías. Los datos se piden por página.
  const tb = { buscar: '', guia: '', orden: 'ultima', sentido: 'desc', pagina: 1 };
  const COLP = [['nombre', 'Nombre'], ['apellido', 'Apellido'], ['email', 'Mail'], ['cuantas', 'Guías que descargó'], ['ultima', 'Fecha y hora']];
  const descargas = () => caja('Quiénes descargaron las guías', 'Nombre y apellido aparecen si se registraron en la aplicación', `<div class="filtros-tabla"><label class="campo"><span>Buscar</span><input type="search" id="tb-buscar" placeholder="Nombre, apellido o mail" value="${esc(tb.buscar)}"></label>
      <label class="campo"><span>Guía</span><select id="tb-guia"></select></label></div><div id="tb" aria-live="polite"></div>`, 'ancha');
  let pedido = 0;
  const pedirTabla = async (foco) => {
    const $t = $e.querySelector('#tb'); if (!$t) return;
    const este = ++pedido;
    $t.classList.add('espera');
    try {
      const x = await api(`/estadisticas/descargas?${new URLSearchParams({ ...consulta(), ...tb })}`);
      if (este !== pedido || !$t.isConnected) return; // ya se pidió otra cosa
      tb.pagina = x.pagina;
      const $s = $e.querySelector('#tb-guia');
      $s.replaceChildren(new Option('Todas', ''), new Option('Se llevaron más de una', '+'), ...x.por_guia.map((g) => new Option(`${guia(g.guia)} (${g.n})`, g.guia)));
      if (tb.guia && ![...$s.options].some((o) => o.value === tb.guia)) $s.append(new Option(guia(tb.guia), tb.guia));
      $s.value = tb.guia;
      const flecha = (k) => (x.orden === k ? (x.sentido === 'asc' ? ' ▴' : ' ▾') : '');
      const desde = (x.pagina - 1) * 20;
      $t.innerHTML = x.total ? `<div class="tabla-caja"><table class="tabla tabla-personas"><thead><tr>${COLP.map(([k, t]) => `<th aria-sort="${x.orden === k ? (x.sentido === 'asc' ? 'ascending' : 'descending') : 'none'}"><button data-tb-orden="${k}">${t}${flecha(k)}</button></th>`).join('')}</tr></thead>
        <tbody>${x.personas.map((q) => `<tr class="${q.nombre || q.apellido ? '' : 'solo-mail'}"><td>${esc(q.nombre) || '<span class="chico">Sin dato</span>'}</td><td>${esc(q.apellido) || '<span class="chico">Sin dato</span>'}</td><td>${esc(q.email)}</td><td><div class="chapas">${q.guias.map((g) => `<span class="${g.bajo ? '' : 'sin'}">${esc(guia(g.guia))}${g.bajo ? '' : ', no la bajó'}</span>`).join('')}</div></td><td>${new Date(q.ultima).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' })}</td></tr>`).join('')}</tbody></table></div>
        <div class="paginas"><span class="chico">${n0(desde + 1)} a ${n0(desde + x.personas.length)} de ${n0(x.total)}</span>${x.paginas > 1 ? `<span><button class="btn btn-chico" data-pagina="-1" ${x.pagina === 1 ? 'disabled' : ''}>Anterior</button> <span class="chico">Página ${x.pagina} de ${x.paginas}</span> <button class="btn btn-chico" data-pagina="1" ${x.pagina === x.paginas ? 'disabled' : ''}>Siguiente</button></span>` : ''}</div>`
        : `<p class="chico">${tb.buscar || tb.guia ? 'No hay nadie con ese filtro en este período.' : 'Todavía nadie pidió una guía en este período.'}</p>`;
      if (foco) $t.querySelector(foco)?.focus();
    } catch (er) { if (este === pedido && $t.isConnected) $t.innerHTML = `<p class="error">${esc(er.message)}</p>`; }
    $t.classList.remove('espera');
  };
  const mails = () => {
    const c = d.confirmacion;
    if (!c.pedidos) return caja('Mails de las guías', '', vacio, 'ancha');
    const estadoDe = (x) => (x.confirmado_en ? `<span class="estado ok">Confirmó en ${tiempo(x.tardo)}</span>` : x.mail_enviado ? '<span class="estado aviso">Todavía no lo abrió</span>' : '<span class="estado">No se le mandó</span>');
    return caja('Mails de las guías', 'Confirma quien toca el link del mail que le mandamos', `${barras([{ t: 'Dejaron el mail', v: c.pedidos }, { t: 'Se les mandó', v: c.enviados }, { t: 'Confirmaron', v: c.confirmados, s: c.enviados ? `${pct(c.confirmados, c.enviados)} de los enviados${c.mitad === null ? '' : `. La mitad tardó ${tiempo(c.mitad)} o menos`}` : '' }], c.pedidos)}
      ${c.enviados ? '' : '<p class="faltan-mail">Para mandar el mail y saber quién confirma, conectá Gmail en la solapa <a href="#/admin/mail">Mail</a>.</p>'}
      <details><summary>Ver los últimos ${d.mails.length}</summary>${tabla(['Mail', 'Guía', 'Cuándo', 'Origen', 'Estado'], d.mails.map((x) => [esc(x.email), esc(guia(x.guia)), new Date(x.pedido_en).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' }), esc(deDonde(x.origen)), estadoDe(x)]))}</details>`, 'ancha');
  };

  const PASOS = 8;
  const recorrido = () => {
    const m = Object.fromEntries(d.recorrido.map((x) => [x.clave, x.n])); const base = m['paso 1'] || 0;
    return caja('Recorrido guiado', 'Cuántas personas vieron cada paso', base ? barras([...Array.from({ length: PASOS }, (_, i) => ({ t: `Paso ${i + 1}`, v: m[`paso ${i + 1}`] || 0 })), { t: 'Lo terminaron', v: m.termino || 0 }], base) : vacio);
  };

  const pintar = () => {
    const p = d.pantallas.filter((x) => x.clave);
    $e.innerHTML = `${tarjetas()}${ideas()}${columnas()}
      <div class="est-dos">${embudo()}
      ${caja('De dónde vienen', 'Creá un link para cada publicación, al final de esta página', tabla(['Origen', 'Visitas', 'Tiempo', 'Mails', 'Registros', 'Reservas'], d.origenes.map((x) => [esc(deDonde(x.clave)), n0(x.visitas), tiempo(x.segundos), n0(x.mails), n0(x.registros), n0(x.reservas)])))}</div>
      ${descargas()}
      ${mails()}
      ${caja('Lugares', 'Tocá el título de una columna para ordenar', `<div id="t-lugares">${lugares(false)}</div>`, 'ancha')}
      <div class="est-dos">
      ${caja('De un lugar a otro', 'Lo que miran después, en la misma visita', barras(d.seguidos.map((x) => { const [a, b] = x.clave.split('>'); return { t: `${lugar(a)} → ${lugar(b)}`, v: x.n }; })))}
      ${caja('Guías', 'De quienes vieron la landing, cuántos dejaron el mail', tabla(['Guía', 'La vieron', 'Mails', 'Abrieron el PDF'], d.guias.map((x) => [esc(guia(x.clave)), n0(x.vieron), `${n0(x.mails)} <span class="chico">${pct(x.mails, x.vieron)}</span>`, n0(x.pdf)])))}
      ${caja('Pantallas', 'Tiempo y hasta dónde bajan', tabla(['Pantalla', 'Vistas', 'Tiempo', 'Bajaron hasta'], p.map((x) => [PANTALLA[x.clave] || esc(x.clave), n0(x.vistas), tiempo(x.segundos || 0), `${Math.round(x.scroll || 0)}%`])))}
      ${caja('Dónde se van', 'La última pantalla de cada visita', barras(d.salidas.map((x) => ({ t: PANTALLA[x.clave] || x.clave, v: x.n }))))}
      ${calor()}
      ${caja('Personas', '', `${barras([{ t: 'Es su primera vez', v: d.gente.nuevos }, { t: 'Ya habían venido', v: d.gente.total - d.gente.nuevos }, { t: 'Volvieron en este período', v: d.gente.vuelven }], Math.max(1, d.gente.total))}
        <h3>Con qué entran</h3>${barras(d.aparatos.map((x) => ({ t: APARATO[x.clave], v: x.n, s: x.instaladas ? `${n0(x.instaladas)} con la app instalada` : '' })))}`)}
      ${caja('Qué buscan', '', `${barras(d.busquedas.map((x) => ({ t: x.clave, v: x.n })))}${d.vacias.length ? `<h3>Buscaron y no encontraron</h3>${barras(d.vacias.map((x) => ({ t: x.clave, v: x.n })))}` : ''}`)}
      ${recorrido()}</div>
      ${caja('Últimas visitas', 'Con nombre o mail si alguna vez entraron con su cuenta o confirmaron el mail de una guía. Tocá una para ver qué hizo', d.visitas.length ? `<div id="ultimas">${d.visitas.map((x, i) => `<button class="renglon" ${i > 14 ? 'hidden' : ''} data-visita="${esc(x.id)}" aria-expanded="false"><span><b>${esc(x.nombre || x.email || 'Sin cuenta')}</b><span class="chico">${x.nombre && x.email ? `${esc(x.email)}<br>` : ''}${cuando(x.inicio)}, ${APARATO[x.dispositivo]}, desde ${esc(deDonde(x.origen))}${x.numero > 1 ? `, visita n.º ${x.numero}` : ''}</span></span>
        <span class="chico der">${tiempo(x.segundos)}<br>${n0(x.lugares)} ${x.lugares === 1 ? 'lugar' : 'lugares'}</span></button><div class="pasos-visita" hidden></div>`).join('')}</div>${d.visitas.length > 15 ? '<button class="btn btn-chico" data-mas-visitas>Ver más</button>' : ''}` : vacio, 'ancha')}
      <p class="chico">Una visita termina después de media hora sin uso. Quien entra con su cuenta es una sola persona en todos sus aparatos; sin cuenta, cada navegador se cuenta aparte. Se mide sin la dirección IP ni servicios de terceros. No cuenta ningún teléfono o computadora donde hayas entrado con tu cuenta de administrador, ni siquiera sin la sesión abierta. Los datos se borran a los 24 meses.</p>`;
  };

  const nombrePeriodo = () => {
    const { tipo: t, primero: a, ultimo: b, hoy } = d.periodo; const m = (f) => MESES[Number(f.slice(5, 7)) - 1];
    if (t === 'dia') return a === hoy ? 'Hoy' : `${Number(a.slice(8))} de ${m(a)}`;
    if (t === 'semana') return `${Number(a.slice(8))}${m(a) === m(b) ? '' : ` de ${m(a)}`} al ${Number(b.slice(8))} de ${m(b)}`;
    if (t === 'mes') return `${m(a)} ${a.slice(0, 4)}`;
    return `Desde el ${diaCorto(a)}/${a.slice(0, 4)}`;
  };
  const consulta = () => ({ periodo: tipo, ...(fecha ? { fecha } : {}), ...(origen ? { origen } : {}), ...(mias ? { mias: 1 } : {}) });
  const cargar = async () => {
    $e.classList.add('espera');
    const q = new URLSearchParams({ ...consulta(), yo: visitante });
    try {
      const x = await api(`/estadisticas?${q}`);
      if (!$e.isConnected) return;
      d = x; fecha = d.periodo.fecha;
      const t = d.periodo.tipo === 'todo';
      $app.querySelector('#que-fecha').textContent = nombrePeriodo();
      const $f = $app.querySelector('#fecha'); $f.value = fecha; $f.max = d.periodo.hoy; $f.disabled = t;
      $app.querySelector('[data-mueve="-1"]').disabled = t; $app.querySelector('[data-mueve="1"]').disabled = t || d.periodo.en_curso;
      const claves = [...new Set([...d.todos_origenes.map((o) => o.clave), ...(origen ? [origen] : [])])];
      const $o = $app.querySelector('#origen');
      $o.replaceChildren(new Option('Todos', ''), ...claves.map((c) => new Option(deDonde(c), c))); $o.value = origen;
      history.replaceState(null, '', `#/admin/estadisticas?periodo=${tipo}${t ? '' : `&fecha=${fecha}`}${origen ? `&origen_filtro=${encodeURIComponent(origen)}` : ''}`);
      pintar();
      tb.pagina = 1; pedirTabla();
    } catch (e) { $e.innerHTML = `<p class="error">${esc(e.message)}</p>`; }
    $e.classList.remove('espera');
  };
  $app.querySelectorAll('[data-periodo]').forEach((b) => b.addEventListener('click', () => {
    tipo = b.dataset.periodo;
    $app.querySelectorAll('[data-periodo]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    cargar();
  }));
  $app.querySelectorAll('[data-mueve]').forEach((b) => b.addEventListener('click', () => { fecha = mover(tipo, fecha, Number(b.dataset.mueve)); cargar(); }));
  $app.querySelector('#fecha').addEventListener('change', (ev) => { if (ev.target.value) { fecha = ev.target.value; cargar(); } });
  $app.querySelector('#origen').addEventListener('change', (ev) => { origen = ev.target.value; cargar(); });

  $e.addEventListener('change', (ev) => { if (ev.target.id === 'tb-guia') { tb.guia = ev.target.value; tb.pagina = 1; pedirTabla(); } });
  let tecla = 0;
  $e.addEventListener('input', (ev) => { if (ev.target.id === 'tb-buscar') { clearTimeout(tecla); tecla = setTimeout(() => { tb.buscar = ev.target.value.trim(); tb.pagina = 1; pedirTabla(); }, 300); } });
  $app.querySelector('#sin-mias').addEventListener('change', (ev) => { mias = !ev.target.checked; cargar(); });

  // ---- links para publicaciones
  const $l = $app.querySelector('#enlaces');
  const pintarEnlaces = async () => {
    const { base, enlaces } = await api('/enlaces');
    const destinos = DESTINOS(); const nombre = Object.fromEntries(destinos);
    $l.innerHTML = `<div><h2>Links para publicaciones</h2><p class="chico">Uno por cada reel, historia o carrusel. Quien lo abre ve una dirección corta; el nombre lo ves solo vos.</p></div>
      <form class="form-link" novalidate><label class="campo"><span>Nombre</span><input name="nombre" maxlength="80" placeholder="Reel de los lagos" required></label>
        <label class="campo"><span>Lleva a</span><select name="destino">${destinos.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select></label>
        <button class="btn btn-cta">Crear link</button></form><p class="error" role="alert" hidden></p>
      ${enlaces.map((x) => `<div class="fila"><span><b>${esc(x.nombre)}</b><span class="chico">${esc(base.replace(/^https?:\/\//, ''))}${esc(x.codigo)}</span><span class="chico">${esc(nombre[x.destino] || x.destino)}, ${n0(Number(x.visitas))} ${Number(x.visitas) === 1 ? 'visita' : 'visitas'} de ${n0(Number(x.personas))} ${Number(x.personas) === 1 ? 'persona' : 'personas'}</span></span>
        <button class="btn btn-chico" data-copiar="${esc(base + x.codigo)}">Copiar</button></div>`).join('')}`;
    $l.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const $err = $l.querySelector('.error');
      try { await api('/enlaces', { metodo: 'POST', cuerpo: Object.fromEntries(new FormData(ev.target)) }); await pintarEnlaces(); avisar('Link creado'); } catch (e) { $err.textContent = e.message; $err.hidden = false; }
    });
  };
  $l.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-copiar]'); if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copiar); avisar('Link copiado'); } catch { avisar(b.dataset.copiar); }
  });
  $e.addEventListener('click', async (ev) => {
    const o = ev.target.closest('[data-orden]'); const v = ev.target.closest('[data-visita]');
    if (o) { orden = o.dataset.orden; $e.querySelector('#t-lugares').innerHTML = lugares(false); $e.querySelector(`[data-orden="${orden}"]`).focus(); }
    const cp = ev.target.closest('[data-tb-orden]'); const pg = ev.target.closest('[data-pagina]');
    if (cp) {
      const k = cp.dataset.tbOrden;
      // Los textos arrancan de la A a la Z; cantidad y fecha, de mayor a menor.
      if (tb.orden === k) tb.sentido = tb.sentido === 'asc' ? 'desc' : 'asc'; else { tb.orden = k; tb.sentido = ['cuantas', 'ultima'].includes(k) ? 'desc' : 'asc'; }
      tb.pagina = 1; pedirTabla(`[data-tb-orden="${k}"]`);
    }
    if (pg) { tb.pagina += Number(pg.dataset.pagina); pedirTabla(`[data-pagina="${pg.dataset.pagina}"]`); }
    if (ev.target.closest('[data-todos]')) $e.querySelector('#t-lugares').innerHTML = lugares(true);
    const mas = ev.target.closest('[data-mas-visitas]');
    if (mas) { $e.querySelectorAll('#ultimas .renglon[hidden]').forEach((x) => { x.hidden = false; }); mas.remove(); }
    if (v) {
      const $p = v.nextElementSibling; $p.hidden = !$p.hidden; v.setAttribute('aria-expanded', !$p.hidden);
      if ($p.hidden || $p.childElementCount) return;
      try {
        const { eventos, otras } = await api(`/estadisticas/visita/${v.dataset.visita}`);
        const que = (x) => (['pantalla', 'sigue'].includes(x.tipo)
          ? `<b>${x.pantalla === 'lugar' ? esc(lugar(x.detalle)) : `${PANTALLA[x.pantalla]}${x.pantalla === 'guia' ? `: ${esc(guia(x.detalle))}` : ''}`}</b> ${tiempo(x.segundos)}, bajó ${x.scroll}%`
          : `${ACCION[x.tipo] || esc(x.tipo)}${x.detalle ? `: ${esc(estado.porCodigo[x.detalle]?.titulo || GUIAS[x.detalle]?.nombre || x.detalle)}` : ''}`);
        $p.innerHTML = `<ol>${eventos.map((x) => `<li>${que(x)}</li>`).join('')}</ol>${otras.length ? `<p><b>Sus otras visitas</b></p><ul>${otras.map((x) => `<li>${cuando(x.inicio)}, ${APARATO[x.dispositivo]}, desde ${esc(deDonde(x.origen))}: ${tiempo(x.segundos)}, ${n0(x.lugares)} ${x.lugares === 1 ? 'lugar' : 'lugares'}</li>`).join('')}</ul>` : ''}`;
      } catch (e) { avisar(e.message); }
    }
  });
  // Globito con el valor al pasar por encima, tocar o llegar con el teclado.
  const $g = document.createElement('div'); $g.className = 'globito'; $g.hidden = true; $e.after($g);
  const mostrar = (ev) => {
    const m = ev.target.closest?.('[data-globito]'); $g.hidden = !m; if (!m) return;
    const [a, b] = m.dataset.globito.split('|'); $g.replaceChildren(Object.assign(document.createElement('b'), { textContent: a }), Object.assign(document.createElement('span'), { textContent: b }));
    const c = m.getBoundingClientRect(); const w = $g.offsetWidth;
    $g.style.left = `${Math.min(innerWidth - w - 8, Math.max(8, c.left + c.width / 2 - w / 2))}px`; $g.style.top = `${Math.max(8, c.top - $g.offsetHeight - 6)}px`;
  };
  ['pointermove', 'focusin', 'click'].forEach((t) => $e.addEventListener(t, mostrar));
  ['pointerleave', 'focusout'].forEach((t) => $e.addEventListener(t, () => { $g.hidden = true; }));
  addEventListener('scroll', () => { $g.hidden = true; }, { passive: true });
  await Promise.all([cargar(), pintarEnlaces().catch((e) => { $l.innerHTML = `<p class="error">${esc(e.message)}</p>`; })]);
}
