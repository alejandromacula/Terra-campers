// Alquileres: reservar, firmar el contrato y panel de administración.
import { api } from './api.js';
import { ico } from './iconos.js';
import { calendario, sumar, fechaAr } from './calendario.js';

let $app, esc, avisar, ir, estado, logo;
export function preparar(x) { ({ $app, esc, avisar, ir, estado } = x); logo = '<header class="cabecera"><img class="logo" src="/marca/logo-blanco.png" alt="Terra Campers"></header>'; }

const plata = (n, m = 'ARS') => (n === null || n === undefined || n === '' ? 'A confirmar' : `${m === 'USD' ? 'USD ' : '$'}${Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`);
const ESTADOS = {
  pedida: ['Pedida', 'aviso'], confirmada: ['Falta firmar', 'aviso'], firmada_inquilino: ['Falta tu firma', 'aviso'], firmada: ['Firmado', 'ok'], cancelada: ['Cancelada', ''],
};
const chapa = (e, t) => `<span class="estado ${ESTADOS[e][1]}">${t || ESTADOS[e][0]}</span>`;
const campo = (n, t, v = '', x = '') => `<label class="campo"><span>${t}</span><input name="${n}" value="${esc(v ?? '')}" ${x}></label>`;
const elegir = (n, t, v, ops) => `<label class="campo"><span>${t}</span><select name="${n}">${ops.map(([k, d]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${d}</option>`).join('')}</select></label>`;
const dos = (...x) => `<div class="form-dos">${x.join('')}</div>`;
const caja = (t, h, x = '') => `<section class="panel vidrio" ${x}>${t ? `<h2 class="eyebrow">${t}</h2>` : ''}${h}</section>`;
const cargando = () => { $app.innerHTML = '<div class="pantalla"><p class="chico">Cargando…</p></div>'; };
const fallo = (e) => { $app.innerHTML = `<div class="pantalla">${logo}<p class="error">${esc(e.message)}</p></div>`; };
const datosDe = (form) => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
// Deshabilita el botón mientras trabaja y muestra el error al lado.
async function trabajar(btn, f, $err) {
  const t = btn.textContent;
  btn.disabled = true; btn.textContent = 'Un momento…';
  if ($err) $err.hidden = true;
  try { await f(); } catch (e) {
    if ($err) { $err.textContent = e.message; $err.hidden = false; $err.scrollIntoView({ block: 'center' }); } else avisar(e.message);
  } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = t; } }
}
async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch { return false; }
}

// ---------- datos de quien alquila (se usa en la reserva, la firma y el panel) ----------
function camposInquilino(q = {}, exige = true) {
  const r = exige ? 'required' : '';
  return `${dos(campo('nombre', 'Nombre y apellido', q.nombre, `${r} autocomplete="name"`), campo('nacimiento', 'Fecha de nacimiento', q.nacimiento, `type="date" ${r}`))}
    ${dos(campo('dni', 'DNI o pasaporte', q.dni, r), campo('cuil', 'CUIL (para habilitarte en Mi Argentina)', q.cuil, 'inputmode="numeric"'))}
    ${dos(campo('telefono', 'WhatsApp', q.telefono, `type="tel" ${r} autocomplete="tel"`), campo('email', 'Mail', q.email, `type="email" ${r} autocomplete="email"`))}
    ${campo('domicilio', 'Domicilio (calle, número, localidad y provincia)', q.domicilio, r)}
    ${dos(campo('emergencia', 'Contacto de emergencia (nombre y teléfono)', q.emergencia, r), campo('cbu', 'CBU o alias para devolverte la garantía', q.cbu))}`;
}
const camposConductor = (i, d = {}, exige = true) => {
  const r = exige && i === 0 ? 'required' : '';
  return `<fieldset class="conductor"><legend>Conductor ${i + 1}${i ? ' (opcional)' : ''}</legend>
    ${dos(campo(`c${i}_nombre`, 'Nombre y apellido', d.nombre, r), campo(`c${i}_dni`, 'DNI o pasaporte', d.dni, r))}
    ${dos(campo(`c${i}_licencia`, 'N.º de licencia', d.licencia, r), campo(`c${i}_clase`, 'Clase (B1, C1…)', d.clase, r))}
    ${campo(`c${i}_vence`, 'Vencimiento de la licencia', d.vence, `type="date" ${r}`)}</fieldset>`;
};
const bloqueConductores = (q = {}, exige = true) => `<div data-conductores>${[0, 1, 2].map((i) => (i === 0 || q.conductores?.[i] ? camposConductor(i, q.conductores?.[i], exige) : '')).join('')}</div>
  <button type="button" class="btn btn-chico" data-mas-conductor ${q.conductores?.length >= 3 ? 'hidden' : ''}>Agregar otro conductor</button>`;
function activarConductores($c) {
  const btn = $c.querySelector('[data-mas-conductor]'); const $l = $c.querySelector('[data-conductores]');
  btn.addEventListener('click', () => { $l.insertAdjacentHTML('beforeend', camposConductor($l.children.length)); btn.hidden = $l.children.length >= 3; });
}
function leerInquilino(form) {
  const d = datosDe(form);
  const conductores = [0, 1, 2].filter((i) => `c${i}_nombre` in d).map((i) => Object.fromEntries(['nombre', 'dni', 'licencia', 'clase', 'vence'].map((k) => [k, d[`c${i}_${k}`]])));
  return { ...Object.fromEntries(['nombre', 'nacimiento', 'dni', 'cuil', 'telefono', 'email', 'domicilio', 'emergencia', 'cbu'].map((k) => [k, d[k]])), conductores };
}

// ---------- firma con el dedo ----------
const panelFirma = (id, t) => `<div class="firma"><span>${t}</span><canvas data-firma="${id}" aria-label="Espacio para firmar: ${esc(t)}"></canvas><button type="button" class="btn btn-chico" data-borrar="${id}">Borrar</button></div>`;
function activarFirmas() {
  const pads = {};
  $app.querySelectorAll('canvas[data-firma]').forEach((c) => {
    const esc2 = Math.max(2, devicePixelRatio || 1); const caja2 = c.getBoundingClientRect();
    c.width = Math.round(caja2.width * esc2); c.height = Math.round(caja2.height * esc2);
    const g = c.getContext('2d');
    g.scale(esc2, esc2); g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b1f5c';
    let largo = 0; let p = null; const lim = [1e9, 1e9, 0, 0];
    const punto = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const marca = ([x, y]) => { lim[0] = Math.min(lim[0], x); lim[1] = Math.min(lim[1], y); lim[2] = Math.max(lim[2], x); lim[3] = Math.max(lim[3], y); };
    c.addEventListener('pointerdown', (e) => { e.preventDefault(); c.setPointerCapture(e.pointerId); p = punto(e); marca(p); });
    c.addEventListener('pointermove', (e) => {
      if (!p) return;
      const q = punto(e); g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); largo += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; marca(q);
    });
    for (const ev of ['pointerup', 'pointercancel']) c.addEventListener(ev, () => { p = null; });
    $app.querySelector(`[data-borrar="${c.dataset.firma}"]`).addEventListener('click', () => { g.clearRect(0, 0, c.width, c.height); largo = 0; lim.splice(0, 4, 1e9, 1e9, 0, 0); });
    // Devuelve la firma recortada, o vacío si todavía no firmó.
    pads[c.dataset.firma] = () => {
      if (largo < 40) return '';
      const m = 6; const x = Math.max(0, lim[0] - m); const y = Math.max(0, lim[1] - m);
      const w = Math.min(caja2.width, lim[2] + m) - x; const h = Math.min(caja2.height, lim[3] + m) - y;
      const s = Math.min(esc2, 700 / w);
      const o = document.createElement('canvas'); o.width = Math.round(w * s); o.height = Math.max(1, Math.round(h * s));
      o.getContext('2d').drawImage(c, x * esc2, y * esc2, w * esc2, h * esc2, 0, 0, o.width, o.height);
      return o.toDataURL('image/png');
    };
  });
  return pads;
}

// ---------- reservar ----------
export async function vistaCamper() {
  cargando();
  let d, mias;
  try { [d, { reservas: mias }] = await Promise.all([api('/pedidos/disponibilidad'), api('/pedidos')]); } catch (e) { return fallo(e); }
  const TEXTO = { pedida: 'Esperando confirmación', confirmada: 'Lista para firmar', firmada_inquilino: 'Firmada, falta la nuestra', firmada: 'Contrato firmado', cancelada: 'Cancelada' };
  $app.innerHTML = `<div class="pantalla">${logo}
    <div class="titulo"><span class="eyebrow">Terra Campers</span><h1>Tu casa sobre ruedas</h1></div>
    ${mias.length ? caja('Mis reservas', `<div class="lista-viaje">${mias.map((x) => `<div class="fila"><span><b>${fechaAr(x.retiro_fecha)} al ${fechaAr(x.devolucion_fecha)}</b><span class="chico">${x.numero} · ${x.dias} días · ${plata(x.total, x.moneda)}</span></span>
      <span class="fila-acciones">${chapa(x.estado, TEXTO[x.estado])}${['confirmada', 'firmada_inquilino', 'firmada'].includes(x.estado) ? `<button class="btn btn-chico btn-borde" data-contrato="${x.id}">${x.estado === 'confirmada' ? 'Firmar contrato' : 'Ver contrato'}</button>` : ''}</span></div>`).join('')}</div>`) : ''}
    ${d.abiertas ? `<form id="reservar" class="form-ancho" novalidate>
      ${caja('1. Elegí las fechas', `<p class="chico">Tocá el día de retiro y después el de devolución. Mínimo ${d.minimo_dias} días.</p><div id="cal"></div><div class="datos" id="cuenta" hidden></div>`)}
      <div id="resto" hidden>${caja('2. Tus datos', `<p class="chico">Los usamos solo para el contrato, el seguro y para habilitarte a manejar.</p>${camposInquilino({ nombre: `${estado.usuario.nombre} ${estado.usuario.apellido}`.trim(), email: estado.usuario.email })}`)}
      ${caja('3. Quién maneja', bloqueConductores({}))}
      ${caja('4. Últimos detalles', `${campo('mascotas', '¿Cuántas mascotas viajan?', '0', 'type="number" min="0" max="5"')}${campo('notas', '¿Algo que tengamos que saber? (opcional)', '', 'maxlength="500"')}
        <p class="error" id="error" hidden></p><button class="btn btn-cta ancho" type="submit">Pedir la reserva</button><p class="chico">Todavía no pagás nada. Te confirmamos y ahí firmás el contrato desde acá.</p>`)}</div></form>`
    : `<p class="bajada">En este momento no estamos tomando reservas online. Te avisamos apenas haya fechas.</p><a class="btn btn-cta" href="#/explorar">Seguir explorando</a>`}
  </div>`;
  $app.querySelectorAll('[data-contrato]').forEach((b) => b.addEventListener('click', () => trabajar(b, async () => {
    ir(`/firmar/${(await api(`/pedidos/${b.dataset.contrato}/link`, { metodo: 'POST', cuerpo: {} })).token}`);
  })));
  if (!d.abiertas) return;
  let desde = ''; let hasta = '';
  const ocupado = (f) => d.ocupado.some((x) => f >= x.desde && f < x.hasta);
  const libre = (a, b) => !d.ocupado.some((x) => x.desde < b && x.hasta > a);
  calendario($app.querySelector('#cal'), {
    hoy: d.hoy, clase: (f) => (ocupado(f) ? 'ocupado' : ''), titulo: (f) => (ocupado(f) ? 'ocupado' : ''),
    // Al elegir la devolución también sirve un día en que ya sale otra persona.
    elegible: (f, a) => f > d.hoy && !(d.tope && f > d.tope) && (a && f > a ? f >= sumar(a, d.minimo_dias) && libre(a, f) : !ocupado(f)),
    alCambiar(a, b) {
      desde = a; hasta = b;
      const $c = $app.querySelector('#cuenta'); $c.hidden = !b; $app.querySelector('#resto').hidden = !b;
      if (!b) return;
      // Días de 24 horas con una hora de tolerancia, igual que en el servidor.
      const min = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
      const horas = (Date.parse(b) - Date.parse(a)) / 3600e3 + (min(d.devolucion_hora) - min(d.retiro_hora)) / 60;
      const dias = Math.max(1, Math.ceil((horas - 1) / 24));
      $c.innerHTML = [['Retiro', `${fechaAr(a)}, ${d.retiro_hora} h`], ['Devolución', `${fechaAr(b)}, ${d.devolucion_hora} h`], ['Lugar', esc(d.lugar || 'A coordinar')],
        [`${dias} días a ${plata(d.precio_dia, d.moneda)}`, plata(dias * d.precio_dia, d.moneda)], ...(d.limpieza ? [['Limpieza final', plata(d.limpieza, d.moneda)]] : []),
        ['<b>Total</b>', `<b>${plata(dias * d.precio_dia + (d.limpieza || 0), d.moneda)}</b>`], ['Garantía (se devuelve)', plata(d.garantia, d.moneda)], ['Kilometraje', d.km_por_dia ? `${d.km_por_dia} km por día` : 'Libre']]
        .map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('');
    },
  });
  const form = $app.querySelector('#reservar');
  activarConductores(form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const x = datosDe(form);
    trabajar(form.querySelector('[type=submit]'), async () => {
      await api('/pedidos', { metodo: 'POST', cuerpo: { desde, hasta, mascotas: x.mascotas, notas: x.notas, inquilino: leerInquilino(form) } });
      avisar('¡Reserva pedida! Te confirmamos a la brevedad.');
      await vistaCamper(); window.scrollTo(0, 0);
    }, form.querySelector('#error'));
  });
}

// ---------- contrato: datos y firma (con el link, sin cuenta) ----------
export async function vistaFirmar(token) {
  const base = `/firma/${encodeURIComponent(token || '')}`;
  cargando();
  let d;
  try { d = await api(base); } catch (e) { return fallo(e); }
  const r = d.reserva;
  const pdf = `/api${base}/contrato.pdf`;
  const intro = `${logo}<div class="titulo"><span class="eyebrow">Contrato ${esc(d.numero)}</span><h1>${esc(d.vehiculo)}</h1></div>
    ${caja('Tu alquiler', `<div class="datos">${[['Retiro', `${fechaAr(r.retiro_fecha)}, ${esc(r.retiro_hora)} h`], ['Devolución', `${fechaAr(r.devolucion_fecha)}, ${esc(r.devolucion_hora)} h`], ['Lugar', esc(r.retiro_lugar || 'A coordinar')], ['Total', plata(r.total, r.moneda)], ['Saldo a pagar', plata(r.saldo, r.moneda)], ['Garantía', plata(r.garantia, r.moneda)]].map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('')}</div>`)}`;
  if (d.estado !== 'confirmada') {
    $app.innerHTML = `<div class="pantalla angosta">${intro}${caja('Contrato firmado', `<p>${d.estado === 'firmada' ? 'Ya firmamos los dos. Guardá tu copia.' : 'Recibimos tu firma. Cuando firme Terra Campers vas a poder bajar la copia final desde este mismo link.'}</p><a class="btn btn-cta" href="${pdf}" target="_blank" rel="noopener">Ver y guardar el contrato</a>`)}</div>`;
    return;
  }
  const paso1 = () => {
    $app.innerHTML = `<div class="pantalla angosta">${intro}<form id="datos" class="form-ancho" novalidate>${caja('1. Revisá tus datos', camposInquilino(d.inquilino))}${caja('Quién maneja', bloqueConductores(d.inquilino))}
      <p class="error" id="error" hidden></p><button class="btn btn-cta ancho" type="submit">Seguir y leer el contrato</button></form></div>`;
    const form = $app.querySelector('#datos'); activarConductores(form);
    form.addEventListener('submit', (e) => { e.preventDefault(); trabajar(form.querySelector('[type=submit]'), async () => {
      Object.assign(d, await api(`${base}/datos`, { metodo: 'PUT', cuerpo: leerInquilino(form) })); paso2(); window.scrollTo(0, 0);
    }, form.querySelector('#error')); });
  };
  const paso2 = () => {
    const solo = (x) => x.replace(/\W/g, '');
    const otros = d.inquilino.conductores.map((c, i) => [c, i]).filter(([c]) => solo(c.dni) !== solo(d.inquilino.dni));
    $app.innerHTML = `<div class="pantalla angosta">${intro}
      ${caja('2. Leé el contrato', `<p>Son 11 páginas con tus datos ya cargados. Prestá atención al seguro, a lo que queda a tu cargo y a lo que no está permitido.</p><a class="btn btn-borde" href="${pdf}?v=${Date.now()}" target="_blank" rel="noopener">Abrir el contrato (PDF)</a>`)}
      ${caja('3. Firmá', `<p class="chico">Firmá con el dedo. Tu firma queda también como iniciales en cada página.</p>${panelFirma('loc', esc(d.inquilino.nombre))}
        ${otros.map(([c, i]) => panelFirma(`c${i}`, `Conductor: ${esc(c.nombre)}`)).join('')}
        <label class="check"><input type="checkbox" id="acepta"><span>Leí el contrato completo y lo acepto. Cada persona firmó en su propio espacio.</span></label>
        <p class="error" id="error" hidden></p><button class="btn btn-cta ancho" id="firmar">Firmar el contrato</button><button class="btn" id="volver">Corregir mis datos</button>`)}</div>`;
    const pads = activarFirmas();
    $app.querySelector('#volver').addEventListener('click', paso1);
    const btn = $app.querySelector('#firmar');
    btn.addEventListener('click', () => trabajar(btn, async () => {
      if (!pads.loc()) throw new Error('Falta tu firma.');
      for (const [c, i] of otros) if (!pads[`c${i}`]()) throw new Error(`Falta la firma de ${c.nombre}.`);
      const conductores = d.inquilino.conductores.map((_, i) => pads[`c${i}`]?.() || null);
      await api(`${base}/firmar`, { metodo: 'POST', cuerpo: { acepta: $app.querySelector('#acepta').checked, huella: d.huella, firma: pads.loc(), conductores } });
      await vistaFirmar(token); window.scrollTo(0, 0);
    }, $app.querySelector('#error')));
  };
  paso1();
}

// ---------- panel ----------
const SOLAPAS = [['', 'Inicio'], ['reservas', 'Reservas'], ['fechas', 'Disponibilidad'], ['seguro', 'Seguro'], ['datos', 'Datos y precios'], ['usuarios', 'Usuarios']];
export const solapas = (actual) => `<nav class="fila-scroll solapas" aria-label="Administración">${SOLAPAS.filter(([id]) => estado.usuario.rol === 'admin' || !['datos', 'usuarios', 'seguro'].includes(id))
  .map(([id, n]) => `<a class="chip" href="#/admin${id ? `/${id}` : ''}" ${actual === id ? 'aria-pressed="true" aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;
const marco = (id, titulo, html, accion = '') => { $app.innerHTML = `<div class="pantalla"><div class="cabecera"><div class="titulo"><span class="eyebrow">Administración</span><h1>${titulo}</h1></div>${accion}</div>${solapas(id)}${html}</div>`; };
const filaReserva = (x) => `<a class="fila" href="#/admin/reservas/${x.id}"><span><b>${esc(x.inquilino?.nombre || 'Sin nombre')}</b><span class="chico">${fechaAr(x.retiro_fecha)} al ${fechaAr(x.devolucion_fecha)} · ${x.numero} · ${plata(x.total, x.datos.moneda)}</span></span>${chapa(x.estado)}</a>`;

export async function vistaPanel(partes) {
  if (!['admin', 'operador'].includes(estado.usuario.rol)) return false;
  const [, seccion = '', id] = partes;
  cargando();
  try {
    if (seccion === '') await panelInicio();
    else if (seccion === 'reservas' && id) await panelReserva(id);
    else if (seccion === 'reservas') await panelReservas();
    else if (seccion === 'fechas') await panelFechas();
    else if (seccion === 'seguro') await panelSeguro();
    else if (seccion === 'datos') await panelDatos();
    else return false;
  } catch (e) { fallo(e); }
  return true;
}

async function panelInicio() {
  const d = await api('/alquileres/inicio');
  const alertas = [];
  if (!d.datos_completos) alertas.push(['Completá tus datos y los de la camioneta', 'datos']);
  if (!d.poliza) alertas.push(['No hay una póliza vigente hoy', 'seguro']);
  else {
    if (!d.poliza.alquiler_confirmado) alertas.push(['Falta la confirmación escrita del seguro para alquilar: hasta marcarla no se pueden mandar contratos', 'seguro']);
    if (d.poliza_ultima < sumar(d.hoy, 45)) alertas.push([`La póliza vence el ${fechaAr(d.poliza_ultima)}: cargá la nueva`, 'seguro']);
  }
  if (d.pedidas) alertas.push([`${d.pedidas} ${d.pedidas === 1 ? 'reserva para confirmar' : 'reservas para confirmar'}`, 'reservas']);
  if (d.por_firmar) alertas.push([`${d.por_firmar} ${d.por_firmar === 1 ? 'contrato espera' : 'contratos esperan'} tu firma`, 'reservas']);
  const ing = Object.entries(d.ingresos).map(([m, n]) => plata(n, m)).join(' + ') || '$0';
  marco('', 'Panel', `
    <div class="resumen resumen-5"><div><b>${d.pedidas}</b><span>por confirmar</span></div><div><b>${d.por_firmar}</b><span>esperan tu firma</span></div><div><b>${d.proximas.length}</b><span>próximas salidas</span></div><div><b class="importe">${ing}</b><span>alquileres de este mes</span></div></div>
    ${alertas.map(([t, s]) => `<a class="ruta-card" href="#/admin/${s}"><span><b>Pendiente</b></span><span>${esc(t)}</span>${ico.flecha}</a>`).join('')}
    ${d.en_viaje ? caja('En viaje ahora', filaReserva(d.en_viaje)) : ''}
    ${caja('Próximas salidas', d.proximas.length ? d.proximas.map(filaReserva).join('') : '<p class="chico">No hay salidas confirmadas.</p>')}`,
  '<a class="btn btn-cta" href="#/admin/reservas/nueva">Nueva reserva</a>');
}

async function panelReservas() {
  const { reservas, hoy } = await api('/alquileres/reservas');
  const g = [['Por confirmar', (x) => x.estado === 'pedida'], ['Próximas y en curso', (x) => !['pedida', 'cancelada'].includes(x.estado) && x.devolucion_fecha >= hoy], ['Terminadas', (x) => !['pedida', 'cancelada'].includes(x.estado) && x.devolucion_fecha < hoy], ['Canceladas', (x) => x.estado === 'cancelada']];
  marco('reservas', 'Reservas', reservas.length ? g.map(([t, f], i) => { const l = reservas.filter(f); if (i === 1) l.reverse(); return l.length ? caja(t, l.map(filaReserva).join('')) : ''; }).join('') : '<p class="bajada">Todavía no hay reservas.</p>',
    '<a class="btn btn-cta" href="#/admin/reservas/nueva">Nueva reserva</a>');
}

async function panelReserva(id) {
  const nueva = id === 'nueva';
  const { config } = await api('/alquileres/config');
  const v = config.valores;
  const info = nueva ? null : await api(`/alquileres/reservas/${id}`);
  const x = info?.reserva || { estado: 'confirmada', inquilino: {}, datos: { ...v, retiro_lugar: v.lugar, devolucion_lugar: v.lugar } };
  const d = x.datos; const cerrado = ['firmada_inquilino', 'firmada'].includes(x.estado);
  const pdf = `/api/alquileres/reservas/${id}/contrato.pdf`;
  marco('reservas', nueva ? 'Nueva reserva' : esc(x.inquilino.nombre || 'Reserva'), `
    ${nueva ? '' : caja('Contrato', `<div class="cabecera"><span>${x.numero}</span>${chapa(x.estado)}</div>
      ${info.faltan.length ? `<ul class="faltan">${info.faltan.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${d.notas ? `<p class="chico">Nota: ${esc(d.notas)}</p>` : ''}
      <div class="acciones-ficha"><a class="btn btn-borde" href="${pdf}" target="_blank" rel="noopener">${ico.bajar} Descargar contrato</a>
      ${x.estado === 'pedida' ? '<button class="btn btn-cta" data-a="confirmar">Confirmar reserva</button>' : ''}
      ${['confirmada', 'firmada_inquilino', 'firmada'].includes(x.estado) ? `<button class="btn ${x.estado === 'confirmada' ? 'btn-cta' : ''}" data-a="link" ${info.faltan.length ? 'disabled' : ''}>${x.estado === 'confirmada' ? 'Mandar a firmar' : 'Mandarle su copia'}</button>` : ''}
      ${cerrado ? '<button class="btn" data-a="anular">Anular firmas y corregir</button>' : ''}${x.estado !== 'cancelada' ? '<button class="btn" data-a="cancelar">Cancelar reserva</button>' : ''}</div>
      <div id="link" hidden></div>
      ${x.estado === 'firmada_inquilino' && estado.usuario.rol === 'admin' ? `${panelFirma('yo', `Tu firma: ${esc(config.locador.nombre)}`)}<button class="btn btn-cta" data-a="firmar">Firmar y cerrar el contrato</button>` : ''}`)}
    <form id="reserva" class="form-ancho" novalidate><fieldset class="limpio" ${cerrado ? 'disabled' : ''}>
      ${caja('Fechas y lugar', dos(campo('retiro_fecha', 'Retiro', d.retiro_fecha, 'type="date" required'), campo('retiro_hora', 'Hora', d.retiro_hora, 'type="time" required')) + campo('retiro_lugar', 'Lugar de retiro', d.retiro_lugar)
        + dos(campo('devolucion_fecha', 'Devolución', d.devolucion_fecha, 'type="date" required'), campo('devolucion_hora', 'Hora', d.devolucion_hora, 'type="time" required')) + campo('devolucion_lugar', 'Lugar de devolución', d.devolucion_lugar))}
      ${caja('Precio', dos(elegir('moneda', 'Moneda', d.moneda, [['ARS', 'Pesos'], ['USD', 'Dólares']]), campo('precio_dia', 'Precio por día', d.precio_dia, 'type="number" min="0" step="any"'))
        + dos(campo('km_por_dia', 'Km por día (vacío = libre)', d.km_por_dia, 'type="number" min="0"'), campo('precio_km', 'Precio por km de más', d.precio_km, 'type="number" min="0" step="any"'))
        + dos(campo('limpieza', 'Limpieza final', d.limpieza, 'type="number" min="0" step="any"'), campo('adicionales', 'Adicionales (importe)', d.adicionales, 'type="number" min="0" step="any"')) + campo('adicionales_detalle', 'Detalle de adicionales', d.adicionales_detalle)
        + dos(campo('sena', 'Seña recibida', d.sena, 'type="number" min="0" step="any"'), campo('sena_fecha', 'Fecha de la seña', d.sena_fecha, 'type="date"')) + campo('forma_pago', 'Forma de pago', d.forma_pago)
        + dos(campo('garantia', 'Garantía', d.garantia, 'type="number" min="0" step="any"'), elegir('garantia_medio', 'Cómo se paga', d.garantia_medio, [['', 'Elegir'], ['transferencia', 'Transferencia'], ['tarjeta', 'Tarjeta'], ['efectivo', 'Efectivo']]))
        + (nueva ? '' : `<p>Total: <b>${plata(x.total, d.moneda)}</b> por ${x.dias} días. Saldo: <b>${plata(x.saldo, d.moneda)}</b></p>`))}
      ${caja('Condiciones', dos(elegir('ripio', 'Caminos de ripio', d.ripio ? 1 : 0, [[0, 'No permitidos'], [1, 'Permitidos (según contrato)']]), campo('mascotas', 'Mascotas', d.mascotas ?? 0, 'type="number" min="0" max="5"')) + campo('notas', 'Notas internas (no van al contrato)', d.notas))}
      ${caja('Cliente', `<p class="chico">Podés dejar vacío lo que no sepas: se lo pide el link antes de firmar.</p>${camposInquilino(x.inquilino, false)}`)}
      ${caja('Conductores', bloqueConductores(x.inquilino, false))}
      <p class="error" id="error" hidden></p><button class="btn btn-cta ancho" type="submit">${nueva ? 'Crear reserva' : x.estado === 'pedida' ? 'Guardar y confirmar' : 'Guardar cambios'}</button></fieldset></form>`,
  '<a class="btn btn-chico" href="#/admin/reservas">Volver</a>');
  const form = $app.querySelector('#reserva'); activarConductores(form);
  const guardar = async () => {
    const y = datosDe(form);
    return api(`/alquileres/reservas${nueva ? '' : `/${id}`}`, { metodo: nueva ? 'POST' : 'PUT', cuerpo: { datos: { ...y, ripio: y.ripio === '1' }, inquilino: leerInquilino(form) } });
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); trabajar(form.querySelector('[type=submit]'), async () => { const r = await guardar(); avisar('Guardado'); ir(`/admin/reservas/${r.id}`); }, form.querySelector('#error')); });
  const pads = activarFirmas();
  const post = (r, cuerpo = {}) => api(`/alquileres/reservas/${id}/${r}`, { metodo: 'POST', cuerpo });
  const aca = location.hash;
  const volver = async () => location.hash === aca && panelReserva(id).then(() => window.scrollTo(0, 0));
  const ACC = {
    confirmar: async () => { await guardar(); avisar('Reserva confirmada'); await volver(); },
    cancelar: async () => { if (confirm('¿Cancelar esta reserva? Las fechas quedan libres.')) { await post('cancelar'); await volver(); } },
    anular: async () => { if (confirm('Se borran las firmas y el PDF firmado, y hay que firmar de nuevo. ¿Seguir?')) { await post('anular-firmas'); await volver(); } },
    firmar: async () => { const f = pads.yo(); if (!f) throw new Error('Falta tu firma.'); await post('firmar', { firma: f }); avisar('Contrato firmado'); await volver(); },
    link: async () => {
      const { link } = await post('link');
      const t = x.estado === 'confirmada' ? `¡Hola${x.inquilino.nombre ? `, ${x.inquilino.nombre.split(' ')[0]}` : ''}! Te paso el contrato del alquiler del ${fechaAr(x.retiro_fecha)} al ${fechaAr(x.devolucion_fecha)}. Revisá tus datos, leelo y firmalo desde acá: ${link}` : `¡Hola! Acá podés ver y guardar tu contrato firmado: ${link}`;
      const tel = (x.inquilino.telefono || '').replace(/\D/g, '');
      const $l = $app.querySelector('#link'); $l.hidden = false;
      $l.innerHTML = `<label class="campo"><span>Link personal (reemplaza al anterior)</span><input readonly value="${esc(link)}"></label><div class="acciones-ficha"><button class="btn" id="copiar">Copiar mensaje</button><a class="btn btn-ok" target="_blank" rel="noopener" href="https://wa.me/${tel.length >= 11 ? tel : ''}?text=${encodeURIComponent(t)}">Mandar por WhatsApp</a></div>`;
      $l.querySelector('#copiar').addEventListener('click', async () => avisar((await copiar(t)) ? 'Mensaje copiado' : 'Copialo a mano desde el recuadro'));
    },
  };
  $app.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => trabajar(b, ACC[b.dataset.a])));
}

async function panelFechas() {
  const d = await api('/alquileres/disponibilidad');
  const reserva = (f) => d.reservas.find((x) => f >= x.desde && f < x.hasta && x.estado !== 'pedida');
  const pedida = (f) => d.reservas.find((x) => f >= x.desde && f < x.hasta && x.estado === 'pedida');
  const bloqueo = (f) => d.bloqueos.find((x) => f >= x.desde && f <= x.hasta);
  const a = d.ajustes;
  marco('fechas', 'Disponibilidad', `
    ${caja('Reservas online', `<p>${a.abiertas ? 'Están <b>abiertas</b>: cualquiera con cuenta puede pedir fechas.' : 'Están <b>cerradas</b>: nadie puede pedir fechas desde la app.'}</p>
      <form id="ajustes" class="form-ancho">${dos(campo('minimo_dias', 'Mínimo de días', a.minimo_dias, 'type="number" min="1" max="60"'), campo('hasta', 'Tomar reservas hasta (opcional)', a.hasta, 'type="date"'))}
      <div class="acciones-ficha"><button class="btn" data-abrir="${a.abiertas ? 1 : 0}">Guardar</button><button class="btn ${a.abiertas ? '' : 'btn-cta'}" data-abrir="${a.abiertas ? 0 : 1}">${a.abiertas ? 'Cerrar reservas' : 'Abrir reservas'}</button></div></form>`)}
    ${caja('Calendario', `<p class="chico"><span class="ref ocupado"></span> alquilada <span class="ref pedido"></span> pedida <span class="ref bloqueado"></span> bloqueada. Para bloquear, tocá el primer día y el último.</p><div id="cal"></div>
      <form id="bloquear" class="form-ancho" hidden><p id="rango"></p>${campo('motivo', 'Motivo (opcional)', '', 'maxlength="120"')}<button class="btn btn-cta">Bloquear estas fechas</button></form>`)}
    ${caja('Fechas bloqueadas', d.bloqueos.length ? d.bloqueos.map((b) => `<div class="fila"><span><b>${fechaAr(b.desde)} al ${fechaAr(b.hasta)}</b><span class="chico">${esc(b.motivo || 'Sin motivo')}</span></span><button class="btn btn-chico" data-liberar="${b.id}">Habilitar</button></div>`).join('') : '<p class="chico">No hay fechas bloqueadas.</p>')}`);
  let desde, hasta;
  calendario($app.querySelector('#cal'), {
    hoy: d.hoy, pasado: true, unDia: true, elegible: (f) => f >= d.hoy,
    clase: (f) => (reserva(f) ? 'ocupado' : bloqueo(f) ? 'bloqueado' : pedida(f) ? 'pedido' : ''), titulo: (f) => reserva(f)?.nombre || bloqueo(f)?.motivo || '',
    alCambiar(x, y) { desde = x; hasta = y || x; $app.querySelector('#bloquear').hidden = !x; $app.querySelector('#rango').textContent = desde === hasta ? fechaAr(desde) : `${fechaAr(desde)} al ${fechaAr(hasta)}`; },
  });
  $app.querySelectorAll('[data-abrir]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); trabajar(b, async () => {
    await api('/alquileres/disponibilidad', { metodo: 'PUT', cuerpo: { ...datosDe($app.querySelector('#ajustes')), abiertas: b.dataset.abrir === '1' } }); avisar('Guardado'); await panelFechas();
  }); }));
  $app.querySelector('#bloquear').addEventListener('submit', (e) => { e.preventDefault(); trabajar(e.target.querySelector('button'), async () => {
    await api('/alquileres/bloqueos', { metodo: 'POST', cuerpo: { desde, hasta, motivo: datosDe(e.target).motivo } }); await panelFechas();
  }); });
  $app.querySelectorAll('[data-liberar]').forEach((b) => b.addEventListener('click', () => trabajar(b, async () => { await api(`/alquileres/bloqueos/${b.dataset.liberar}`, { metodo: 'DELETE' }); await panelFechas(); })));
}

async function panelSeguro(cual) {
  const { polizas, coberturas, hoy } = await api('/alquileres/polizas');
  const p = cual === 'nueva' ? { ...(polizas[0] || {}), id: 0, numero: '', desde: polizas[0]?.hasta || '', hasta: '', alquiler_confirmado: false } : polizas.find((x) => x.id === cual) || polizas[0] || { id: 0 };
  marco('seguro', 'Seguro', `<p class="chico">Cada contrato usa sola la póliza que cubre sus fechas. Cuando renueves, cargá la nueva y listo.</p>
    <div class="fila-scroll">${polizas.map((x) => `<button class="chip" data-p="${x.id}" aria-pressed="${x.id === p.id}">${esc(x.aseguradora.split(' ').slice(0, 2).join(' '))} · hasta ${fechaAr(x.hasta)}${x.hasta < hoy ? ' (vencida)' : ''}</button>`).join('')}<button class="chip" data-p="nueva" aria-pressed="${!p.id}">+ Nueva póliza</button></div>
    <form id="poliza" class="form-ancho" novalidate>
      ${caja('Póliza', campo('aseguradora', 'Aseguradora', p.aseguradora) + dos(campo('numero', 'Número', p.numero), campo('rc', 'Límite de responsabilidad civil', p.rc)) + dos(campo('desde', 'Vigente desde', p.desde, 'type="date"'), campo('hasta', 'Vigente hasta', p.hasta, 'type="date"'))
        + campo('uso', 'Uso declarado', p.uso) + dos(campo('tel_siniestros', 'Teléfono de siniestros', p.tel_siniestros), campo('auxilio', 'Grúa (empresa y teléfono)', p.auxilio))
        + `<label class="check"><input type="checkbox" name="ok" ${p.alquiler_confirmado ? 'checked' : ''}><span>Tengo por escrito que la aseguradora cubre el alquiler sin chofer. Sin esto no se pueden mandar contratos a firmar.</span></label>`)}
      ${caja('Coberturas', `<div class="tabla-caja"><table class="tabla"><thead><tr><th>Evento</th><th>¿Cubre?</th><th>Hasta</th><th>Máximo del inquilino</th></tr></thead><tbody>${coberturas.map((c, i) => { const y = p.coberturas?.[i] || {}; return `<tr><td>${esc(c)}</td><td><select name="k${i}" aria-label="${esc(c)}: cubre">${[['', '—'], ['1', 'Sí'], ['0', 'No']].map(([k, t]) => `<option value="${k}" ${(y.cubre === true ? '1' : y.cubre === false ? '0' : '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
        <td><input name="h${i}" value="${esc(y.hasta || '')}" aria-label="${esc(c)}: hasta"></td><td>${i === 0 ? 'Lo que supere el límite' : i === 14 ? 'El total' : `<input name="m${i}" value="${esc(y.maximo || '')}" aria-label="${esc(c)}: máximo">`}</td></tr>`; }).join('')}</tbody></table></div>`)}
      <p class="error" id="error" hidden></p><button class="btn btn-cta" type="submit">Guardar póliza</button>${p.id ? '<button type="button" class="btn" id="borrar">Borrar</button>' : ''}</form>`);
  $app.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => panelSeguro(b.dataset.p === 'nueva' ? 'nueva' : Number(b.dataset.p))));
  const form = $app.querySelector('#poliza');
  form.addEventListener('submit', (e) => { e.preventDefault(); trabajar(form.querySelector('[type=submit]'), async () => {
    const x = datosDe(form);
    const r = await api(`/alquileres/polizas${p.id ? `/${p.id}` : ''}`, { metodo: p.id ? 'PUT' : 'POST', cuerpo: { ...x, alquiler_confirmado: x.ok === 'on', coberturas: coberturas.map((_, i) => ({ cubre: x[`k${i}`] === '1' ? true : x[`k${i}`] === '0' ? false : null, hasta: x[`h${i}`], maximo: x[`m${i}`] })) } });
    avisar('Póliza guardada'); await panelSeguro(r.id);
  }, form.querySelector('#error')); });
  $app.querySelector('#borrar')?.addEventListener('click', (e) => { if (confirm('¿Borrar esta póliza?')) trabajar(e.target, async () => { await api(`/alquileres/polizas/${p.id}`, { metodo: 'DELETE' }); await panelSeguro(); }); });
}

async function panelDatos() {
  const { config: c } = await api('/alquileres/config');
  const G = {
    locador: ['Tus datos', { nombre: 'Nombre completo', domicilio: 'Domicilio', dni: 'DNI', cuit: 'CUIT', telefono: 'Teléfono', email: 'Mail' }],
    vehiculo: ['Camioneta', { patente: 'Patente', modelo: 'Marca y modelo', tipo: 'Tipo', anio: 'Año', motor: 'Motor N.º', chasis: 'Chasis N.º', peso: 'Peso bruto total (kg)', altura: 'Altura con la carpa cerrada (m)', plazas_cinturon: 'Plazas con cinturón', plazas_dormir: 'Plazas para dormir' }],
    valores: ['Precios habituales', { precio_dia: 'Precio por día', km_por_dia: 'Km por día (vacío = libre)', precio_km: 'Precio por km de más', limpieza: 'Limpieza final', garantia: 'Garantía', forma_pago: 'Forma de pago', retiro_hora: 'Hora de retiro', devolucion_hora: 'Hora de devolución', lugar: 'Lugar de retiro y devolución', lugar_firma: 'Ciudad donde se firma' }],
    cargos: ['Cargos adicionales', { multa: 'Gestión por cada multa', limpieza: 'Limpieza extraordinaria', aguas: 'Aguas grises o baño sin vaciar', combustible: 'Combustible faltante: costo más', llaves: 'Pérdida de llaves: costo más', documentos: 'Pérdida de documentos: costo más' }],
  };
  const NUM = new Set(['precio_dia', 'km_por_dia', 'precio_km', 'limpieza', 'garantia']);
  marco('datos', 'Datos y precios', `<p class="chico">Se usan en todos los contratos nuevos. Los que ya están firmados no cambian.</p><form id="config" class="form-ancho" novalidate>
    ${Object.entries(G).map(([g, [t, cs]]) => caja(t, `<div class="form-dos">${g === 'valores' ? elegir('valores.moneda', 'Moneda', c.valores.moneda, [['ARS', 'Pesos'], ['USD', 'Dólares']]) + elegir('valores.garantia_medio', 'Cómo se paga la garantía', c.valores.garantia_medio, [['transferencia', 'Transferencia'], ['tarjeta', 'Tarjeta'], ['efectivo', 'Efectivo']]) : ''}${Object.entries(cs).map(([k, n]) => campo(`${g}.${k}`, n, c[g][k], g === 'valores' && NUM.has(k) ? 'type="number" min="0" step="any"' : k.endsWith('_hora') ? 'type="time"' : '')).join('')}</div>`)).join('')}
    <p class="error" id="error" hidden></p><button class="btn btn-cta" type="submit">Guardar</button></form>`);
  const form = $app.querySelector('#config');
  form.addEventListener('submit', (e) => { e.preventDefault(); trabajar(form.querySelector('[type=submit]'), async () => {
    const x = { locador: {}, vehiculo: {}, valores: {}, cargos: {} };
    for (const [k, v] of Object.entries(datosDe(form))) { const [g, n] = k.split('.'); x[g][n] = v; }
    await api('/alquileres/config', { metodo: 'PUT', cuerpo: x }); avisar('Guardado');
  }, form.querySelector('#error')); });
}
