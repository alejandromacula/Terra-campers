// Alquileres: reservar, completar los datos y panel de administración.
import { GUIAS } from './guias-datos.js';
import { api } from './api.js';
import { ico } from './iconos.js';
import { medir } from './medir.js';
import { cargarGuia } from './estado.js';
import { calendario, sumar, fechaAr } from './calendario.js';

let $app, esc, avisar, ir, estado;
export function preparar(x) { ({ $app, esc, avisar, ir, estado } = x); }

export const plata = (n, m = 'ARS') => (n === null || n === undefined || n === '' ? 'A confirmar' : `${m === 'USD' ? 'USD ' : '$'}${Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`);
const ESTADOS = {
  pedida: ['Por confirmar', 'aviso'], confirmada: ['Confirmada', 'ok'], cancelada: ['Cancelada', ''],
};
const chapa = (e, t) => `<span class="estado ${ESTADOS[e][1]}">${t || ESTADOS[e][0]}</span>`;
const campo = (n, t, v = '', x = '') => `<label class="campo"><span>${t}</span><input name="${n}" value="${esc(v ?? '')}" ${x}></label>`;
const elegir = (n, t, v, ops) => `<label class="campo"><span>${t}</span><select name="${n}">${ops.map(([k, d]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${d}</option>`).join('')}</select></label>`;
const dos = (...x) => `<div class="form-dos">${x.join('')}</div>`;
const caja = (t, h, x = '') => `<section class="panel" ${x}>${t ? `<h2>${t}</h2>` : ''}${h}</section>`;
const cargando = () => { $app.innerHTML = '<div class="pantalla"><p class="chico">Cargando…</p></div>'; };
const fallo = (e) => { $app.innerHTML = `<div class="pantalla"><p class="error">${esc(e.message)}</p></div>`; };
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

// ---------- datos de quien alquila (se usa en la reserva, el link y el panel) ----------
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

// ---------- reservar ----------
// Los pedidos hechos sin cuenta quedan anotados en este teléfono con su link personal.
const leerPedidos = () => { try { return JSON.parse(localStorage.getItem('tc-pedidos')) || []; } catch { return []; } };
const guardarPedidos = (l) => { try { localStorage.setItem('tc-pedidos', JSON.stringify(l)); } catch { /* sin almacenamiento */ } };
const TEXTO = { pedida: 'Falta que confirmemos', confirmada: 'Confirmada', cancelada: 'Cancelada' };

async function misReservas(hoy) {
  const [cuenta, locales] = await Promise.all([
    estado.usuario ? api('/pedidos').then((x) => x.reservas).catch(() => []) : [],
    Promise.all(leerPedidos().filter((x) => x.hasta >= hoy).map(async (x) => {
      try { const r = await api(`/mis-datos/${x.token}`); return { ...x, estado: r.estado, completo: r.completo, total: r.reserva.total, moneda: r.reserva.moneda }; }
      // El link se renueva cuando mandamos otro desde el panel, y deja de servir al cancelar.
      catch (e) { return { ...x, vencido: e.status === 404 }; }
    })),
  ]);
  const deCuenta = cuenta.filter((x) => !locales.some((y) => y.numero === x.numero && !y.vencido)).map((x) => ({ ...x, desde: x.retiro_fecha, hasta: x.devolucion_fecha }));
  return [...locales.filter((x) => !(x.vencido && deCuenta.some((y) => y.numero === x.numero))), ...deCuenta];
}
const filaPedido = (x) => `<div class="fila"><span><b>${fechaAr(x.desde)} al ${fechaAr(x.hasta)}</b><span class="chico">${esc(x.numero)}${x.total === undefined ? '' : `, ${plata(x.total, x.moneda)}`}</span></span>
  ${x.estado ? chapa(x.estado, TEXTO[x.estado]) : '<span class="estado">Escribinos para ver cómo está</span>'}
  ${x.token && x.estado && x.estado !== 'cancelada' ? `<a class="btn btn-chico" href="/mis-datos/${esc(x.token)}">${x.completo ? 'Ver mis datos' : 'Cargar datos del contrato'}</a>` : ''}</div>`;

export async function vistaReservar() {
  cargando();
  let d;
  try { d = await api('/pedidos/disponibilidad'); } catch (e) { return fallo(e); }
  const mias = await misReservas(d.hoy || new Date().toISOString().slice(0, 10));
  const u = estado.usuario;
  const precios = [['Por día', plata(d.precio_dia, d.moneda)], ...(d.limpieza ? [['Limpieza final', plata(d.limpieza, d.moneda)]] : []), ['Garantía, se devuelve', plata(d.garantia, d.moneda)],
    ['Kilómetros', d.km_por_dia ? `${d.km_por_dia} por día` : 'Libres'], ['Mínimo', `${d.minimo_dias} ${d.minimo_dias === 1 ? 'día' : 'días'}`], ['Se retira en', esc(d.lugar || 'A coordinar')]];
  $app.innerHTML = `<div class="pantalla angosta reservar">
    <div class="titulo"><h1>Reservar la camper</h1>${d.vehiculo ? `<p class="bajada">${esc(d.vehiculo)}</p>` : ''}</div>
    ${mias.length ? caja('Tus reservas', mias.map(filaPedido).join('')) : ''}
    ${d.abiertas ? `<form id="reservar" class="form-ancho" novalidate>
      ${caja('¿Qué días?', '<p class="chico">Tocá el día de retiro y después el de devolución.</p><div id="cal"></div><div class="datos" id="cuenta" hidden></div>')}
      <div id="resto" hidden>${caja('Tus datos de contacto', `${campo('nombre', 'Nombre y apellido', u ? `${u.nombre} ${u.apellido}`.trim() : '', 'required autocomplete="name" maxlength="120"')}
        ${campo('telefono', 'WhatsApp', '', 'type="tel" required autocomplete="tel" maxlength="40"')}
        ${campo('email', 'Mail', u?.email, 'type="email" inputmode="email" required autocomplete="email" maxlength="190"')}
        ${campo('mascotas', 'Mascotas que viajan', '0', 'type="number" inputmode="numeric" min="0" max="5"')}
        ${campo('notas', '¿Algo que tengamos que saber? (opcional)', '', 'maxlength="500"')}
        <p class="error" id="error" hidden></p><button class="btn btn-cta ancho" type="submit">Pedir estas fechas</button>
        <p class="chico">No pagás nada ahora. Te escribimos para confirmar.</p>`)}</div></form>
      ${caja('Precio y condiciones', `<div class="datos">${precios.map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('')}</div>`)}`
    : '<p class="bajada">Ahora no estamos tomando reservas por la web. Escribinos por Instagram, <a href="https://www.instagram.com/terra_campers" target="_blank" rel="noopener">@Terra_Campers</a>, y vemos fechas.</p><a class="btn" href="/explorar">Ver lugares</a>'}
  </div>`;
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
        ['<b>Total</b>', `<b>${plata(dias * d.precio_dia + (d.limpieza || 0), d.moneda)}</b>`], ]
        .map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('');
    },
  });
  const form = $app.querySelector('#reservar');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const x = datosDe(form);
    trabajar(form.querySelector('[type=submit]'), async () => {
      const r = await api('/pedidos', { metodo: 'POST', cuerpo: { desde, hasta, ...x } });
      medir('reserva', r.numero);
      guardarPedidos([...leerPedidos(), { numero: r.numero, token: r.token, desde, hasta }]);
      $app.innerHTML = `<div class="pantalla angosta"><div class="titulo"><h1>Recibimos tu pedido</h1>
        <p class="bajada">Del ${fechaAr(desde)} al ${fechaAr(hasta)}. Te escribimos por WhatsApp o mail para confirmarlo. Tu número es ${esc(r.numero)}.</p></div>
        <section class="panel"><h2>Datos para el contrato</h2><p>DNI, licencia y quiénes manejan. Los podés cargar ahora o cuando te confirmemos, desde Reservar.</p>
        <a class="btn btn-cta" href="/mis-datos/${esc(r.token)}">Cargarlos ahora</a></section>
        <a class="renglon" href="/viaje"><span><b>Armar el recorrido</b><span class="chico">Marcá de dónde salís y mirá qué hay cerca.</span></span>${ico.flecha}</a></div>`;
      window.scrollTo(0, 0);
    }, form.querySelector('#error'));
  });
}

// ---------- datos del cliente (con el link, sin cuenta) ----------
export async function vistaMisDatos(token) {
  const base = `/mis-datos/${encodeURIComponent(token || '')}`;
  cargando();
  let d;
  try { d = await api(base); } catch (e) { return fallo(e); }
  const r = d.reserva;
  $app.innerHTML = `<div class="pantalla angosta"><div class="titulo"><h1>Datos para el contrato</h1><span class="chico">Reserva ${esc(d.numero)}${d.vehiculo ? `, ${esc(d.vehiculo)}` : ''}</span></div>
    ${caja('Tu alquiler', `<div class="datos">${[['Retiro', `${fechaAr(r.retiro_fecha)}, ${esc(r.retiro_hora)} h`], ['Devolución', `${fechaAr(r.devolucion_fecha)}, ${esc(r.devolucion_hora)} h`], ['Lugar', esc(r.retiro_lugar || 'A coordinar')], ['Total', plata(r.total, r.moneda)], ['Garantía', plata(r.garantia, r.moneda)]].map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('')}</div>`)}
    <form id="datos" class="form-ancho" novalidate>${caja('Tus datos', `<p class="chico">Los usamos solo para el contrato, el seguro y para habilitarte a manejar. El contrato lo firmamos en papel el día del retiro.</p>${camposInquilino(d.inquilino)}`)}${caja('Quién maneja', bloqueConductores(d.inquilino))}
    <p class="error" id="error" hidden></p><button class="btn btn-cta ancho" type="submit">Guardar mis datos</button></form></div>`;
  const form = $app.querySelector('#datos'); activarConductores(form);
  form.addEventListener('submit', (e) => { e.preventDefault(); trabajar(form.querySelector('[type=submit]'), async () => {
    await api(base, { metodo: 'PUT', cuerpo: leerInquilino(form) });
    $app.innerHTML = `<div class="pantalla angosta"><div class="titulo"><h1>Datos guardados</h1><p class="bajada">El día del retiro traé tu DNI y tu licencia. Ahí firmamos el contrato en papel.</p></div><a class="btn" href="/reservar">Ver mi reserva</a></div>`; window.scrollTo(0, 0);
  }, form.querySelector('#error')); });
}

// ---------- panel ----------
const SOLAPAS = [['', 'Inicio'], ['reservas', 'Reservas'], ['fechas', 'Disponibilidad'], ['seguro', 'Seguro'], ['datos', 'Datos y precios'], ['guias', 'Guías'], ['estadisticas', 'Estadísticas'], ['comentarios', 'Comentarios'], ['usuarios', 'Usuarios'], ['mail', 'Mail']];
export const solapas = (actual) => `<nav class="fila-scroll solapas" aria-label="Administración">${SOLAPAS.filter(([id]) => estado.usuario.rol === 'admin' || !['datos', 'usuarios', 'guias', 'estadisticas', 'comentarios', 'seguro', 'mail'].includes(id))
  .map(([id, n]) => `<a class="chip" href="/admin${id ? `/${id}` : ''}" ${actual === id ? 'aria-pressed="true" aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;
const marco = (id, titulo, html, accion = '') => { $app.innerHTML = `<div class="pantalla"><div class="cabecera"><div class="titulo"><h1>${titulo}</h1></div>${accion}</div>${solapas(id)}${html}</div>`; };
const filaReserva = (x) => `<a class="fila" href="/admin/reservas/${x.id}"><span><b>${esc(x.inquilino?.nombre || 'Sin nombre')}</b><span class="chico">${fechaAr(x.retiro_fecha)} al ${fechaAr(x.devolucion_fecha)} · ${x.numero} · ${plata(x.total, x.datos.moneda)}</span></span>${chapa(x.estado)}</a>`;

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
    else if (seccion === 'mail') await panelMail();
    else if (seccion === 'guias' && estado.usuario.rol === 'admin') await panelGuias();
    else if (seccion === 'comentarios' && estado.usuario.rol === 'admin') await panelComentarios();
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
    if (!d.poliza.alquiler_confirmado) alertas.push(['Falta la confirmación escrita del seguro para alquilar: todavía no entregues la camioneta', 'seguro']);
    if (d.poliza_ultima < sumar(d.hoy, 45)) alertas.push([`La póliza vence el ${fechaAr(d.poliza_ultima)}: cargá la nueva`, 'seguro']);
  }
  if (d.pedidas) alertas.push([`${d.pedidas} ${d.pedidas === 1 ? 'reserva para confirmar' : 'reservas para confirmar'}`, 'reservas']);
  if (d.comentarios && estado.usuario.rol === 'admin') alertas.push([`${d.comentarios} ${d.comentarios === 1 ? 'comentario para aprobar' : 'comentarios para aprobar'}`, 'comentarios']);
  const ing = Object.entries(d.ingresos).map(([m, n]) => plata(n, m)).join(' + ') || '$0';
  marco('', 'Panel', `
    <div class="resumen resumen-5"><div><b>${d.pedidas}</b><span>por confirmar</span></div><div><b>${d.proximas.length}</b><span>próximas salidas</span></div><div><b class="importe">${ing}</b><span>alquileres de este mes</span></div></div>
    ${alertas.map(([t, s]) => `<a class="ruta-card" href="/admin/${s}"><span><b>Pendiente</b></span><span>${esc(t)}</span>${ico.flecha}</a>`).join('')}
    ${d.en_viaje ? caja('En viaje ahora', filaReserva(d.en_viaje)) : ''}
    ${caja('Próximas salidas', d.proximas.length ? d.proximas.map(filaReserva).join('') : '<p class="chico">No hay salidas confirmadas.</p>')}`,
  '<a class="btn btn-cta" href="/admin/reservas/nueva">Nueva reserva</a>');
}

async function panelReservas() {
  const { reservas, hoy } = await api('/alquileres/reservas');
  const g = [['Por confirmar', (x) => x.estado === 'pedida'], ['Próximas y en curso', (x) => !['pedida', 'cancelada'].includes(x.estado) && x.devolucion_fecha >= hoy], ['Terminadas', (x) => !['pedida', 'cancelada'].includes(x.estado) && x.devolucion_fecha < hoy], ['Canceladas', (x) => x.estado === 'cancelada']];
  marco('reservas', 'Reservas', reservas.length ? g.map(([t, f], i) => { const l = reservas.filter(f); if (i === 1) l.reverse(); return l.length ? caja(t, l.map(filaReserva).join('')) : ''; }).join('') : '<p class="bajada">Todavía no hay reservas.</p>',
    '<div class="fila-acciones"><a class="btn btn-chico" href="/api/alquileres/contrato-en-blanco.pdf" target="_blank" rel="noopener">Contrato en blanco</a><a class="btn btn-cta" href="/admin/reservas/nueva">Nueva reserva</a></div>');
}

async function panelReserva(id) {
  const nueva = id === 'nueva';
  const { config } = await api('/alquileres/config');
  const v = config.valores;
  const info = nueva ? null : await api(`/alquileres/reservas/${id}`);
  const x = info?.reserva || { estado: 'confirmada', inquilino: {}, datos: { ...v, retiro_lugar: v.lugar, devolucion_lugar: v.lugar } };
  const d = x.datos;
  // La última selección queda recordada en este dispositivo.
  let elegidos = null;
  try { elegidos = JSON.parse(localStorage.getItem('tc-contrato')); } catch { /* sin almacenamiento */ }
  marco('reservas', nueva ? 'Nueva reserva' : esc(x.inquilino.nombre || 'Reserva'), `
    ${nueva ? '' : `${caja('Reserva', `<div class="cabecera"><span>${x.numero}</span>${chapa(x.estado)}</div>
      ${d.notas ? `<p class="chico">Nota: ${esc(d.notas)}</p>` : ''}
      <div class="acciones-ficha">${x.estado === 'pedida' ? '<button class="btn btn-cta" data-a="confirmar">Confirmar reserva</button>' : ''}
      ${x.estado !== 'cancelada' ? '<button class="btn" data-a="link">Pedirle los datos</button><button class="btn" data-a="cancelar">Cancelar reserva</button>' : ''}</div><div id="link" hidden></div>`)}
    ${caja('Contrato para imprimir', `<p class="chico">Elegí qué sale ya completo. El resto queda en blanco para escribirlo a mano, igual que las firmas y el acta (combustible, aguas y estado).</p>
      ${info.avisos.length ? `<ul class="faltan">${info.avisos.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <div class="form-dos" id="grupos">${info.grupos.map((g) => `<label class="check opcion"><input type="checkbox" value="${g.id}" ${(Array.isArray(elegidos) ? elegidos.includes(g.id) : g.marcado) ? 'checked' : ''}><span>${esc(g.nombre)}</span></label>`).join('')}</div>
      <div class="fila-acciones"><button type="button" class="btn btn-chico" data-todos="1">Marcar todo</button><button type="button" class="btn btn-chico" data-todos="">Nada</button></div>
      <a class="btn btn-cta" id="imprimir" target="_blank" rel="noopener">${ico.bajar} Generar contrato</a>`)}`}
    <form id="reserva" class="form-ancho" novalidate><fieldset class="limpio">
      ${caja('Fechas y lugar', dos(campo('retiro_fecha', 'Retiro', d.retiro_fecha, 'type="date" required'), campo('retiro_hora', 'Hora', d.retiro_hora, 'type="time" required')) + campo('retiro_lugar', 'Lugar de retiro', d.retiro_lugar)
        + dos(campo('devolucion_fecha', 'Devolución', d.devolucion_fecha, 'type="date" required'), campo('devolucion_hora', 'Hora', d.devolucion_hora, 'type="time" required')) + campo('devolucion_lugar', 'Lugar de devolución', d.devolucion_lugar))}
      ${caja('Precio', dos(elegir('moneda', 'Moneda', d.moneda, [['ARS', 'Pesos'], ['USD', 'Dólares']]), campo('precio_dia', 'Precio por día', d.precio_dia, 'type="number" min="0" step="any"'))
        + dos(campo('km_por_dia', 'Km por día (vacío = libre)', d.km_por_dia, 'type="number" min="0"'), campo('precio_km', 'Precio por km de más', d.precio_km, 'type="number" min="0" step="any"'))
        + dos(campo('limpieza', 'Limpieza final', d.limpieza, 'type="number" min="0" step="any"'), campo('adicionales', 'Adicionales (importe)', d.adicionales, 'type="number" min="0" step="any"')) + campo('adicionales_detalle', 'Detalle de adicionales', d.adicionales_detalle)
        + dos(campo('sena', 'Seña recibida', d.sena, 'type="number" min="0" step="any"'), campo('sena_fecha', 'Fecha de la seña', d.sena_fecha, 'type="date"')) + campo('forma_pago', 'Forma de pago', d.forma_pago)
        + dos(campo('garantia', 'Garantía', d.garantia, 'type="number" min="0" step="any"'), elegir('garantia_medio', 'Cómo se paga', d.garantia_medio, [['', 'Elegir'], ['transferencia', 'Transferencia'], ['tarjeta', 'Tarjeta'], ['efectivo', 'Efectivo']]))
        + (nueva ? '' : `<p>Total: <b>${plata(x.total, d.moneda)}</b> por ${x.dias} días. Saldo: <b>${plata(x.saldo, d.moneda)}</b></p>`))}
      ${caja('Condiciones', dos(elegir('ripio', 'Caminos de ripio', d.ripio ? 1 : 0, [[0, 'No permitidos'], [1, 'Permitidos (según contrato)']]), campo('mascotas', 'Mascotas', d.mascotas ?? 0, 'type="number" min="0" max="5"')) + campo('notas', 'Notas internas (no van al contrato)', d.notas))}
      ${caja('Cliente', `<p class="chico">Podés dejar vacío lo que no sepas y mandarle el link con "Pedirle los datos".</p>${camposInquilino(x.inquilino, false)}`)}
      ${caja('Conductores', bloqueConductores(x.inquilino, false))}
      <p class="error" id="error" hidden></p><button class="btn btn-cta ancho" type="submit">${nueva ? 'Crear reserva' : x.estado === 'pedida' ? 'Guardar y confirmar' : 'Guardar cambios'}</button></fieldset></form>`,
  '<a class="btn btn-chico" href="/admin/reservas">Volver</a>');
  const form = $app.querySelector('#reserva'); activarConductores(form);
  const guardar = async () => {
    const y = datosDe(form);
    return api(`/alquileres/reservas${nueva ? '' : `/${id}`}`, { metodo: nueva ? 'POST' : 'PUT', cuerpo: { datos: { ...y, ripio: y.ripio === '1' }, inquilino: leerInquilino(form) } });
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); trabajar(form.querySelector('[type=submit]'), async () => { const r = await guardar(); avisar('Guardado'); ir(`/admin/reservas/${r.id}`); }, form.querySelector('#error')); });
  const $grupos = $app.querySelector('#grupos');
  if ($grupos) {
    const armar = () => {
      const ids = [...$grupos.querySelectorAll(':checked')].map((c) => c.value);
      try { localStorage.setItem('tc-contrato', JSON.stringify(ids)); } catch { /* sin almacenamiento */ }
      $app.querySelector('#imprimir').href = `/api/alquileres/reservas/${id}/contrato.pdf?incluir=${ids.join(',')}`;
    };
    $grupos.addEventListener('change', armar);
    $app.querySelectorAll('[data-todos]').forEach((b) => b.addEventListener('click', () => { $grupos.querySelectorAll('input').forEach((c) => { c.checked = !!b.dataset.todos; }); armar(); }));
    armar();
  }
  const post = (r, cuerpo = {}) => api(`/alquileres/reservas/${id}/${r}`, { metodo: 'POST', cuerpo });
  const aca = location.pathname + location.search;
  const volver = async () => location.pathname + location.search === aca && panelReserva(id).then(() => window.scrollTo(0, 0));
  const ACC = {
    confirmar: async () => { await guardar(); avisar('Reserva confirmada'); await volver(); },
    cancelar: async () => { if (confirm('¿Cancelar esta reserva? Las fechas quedan libres.')) { await post('cancelar'); await volver(); } },
    link: async () => {
      const { link } = await post('link');
      const t = `¡Hola${x.inquilino.nombre ? `, ${x.inquilino.nombre.split(' ')[0]}` : ''}! Para el alquiler del ${fechaAr(x.retiro_fecha)} al ${fechaAr(x.devolucion_fecha)} necesito que completes tus datos acá: ${link}`;
      const tel = (x.inquilino.telefono || '').replace(/\D/g, '');
      const $l = $app.querySelector('#link'); $l.hidden = false;
      $l.innerHTML = `<label class="campo"><span>Link personal (reemplaza al anterior)</span><input readonly value="${esc(link)}"></label><div class="acciones-ficha"><button class="btn" id="copiar">Copiar mensaje</button><a class="btn btn-ok" target="_blank" rel="noopener" href="https://wa.me/${tel.length >= 11 ? tel : ''}?text=${encodeURIComponent(t)}">Mandar por WhatsApp</a></div>`;
      $l.querySelector('#copiar').addEventListener('click', async () => avisar((await copiar(t)) ? 'Mensaje copiado' : 'Copialo a mano desde el recuadro'));
    },
  };
  $app.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => trabajar(b, ACC[b.dataset.a])));
}

// Comentarios de las fichas: se publican recién al aprobarlos.
async function panelGuias() {
  const { guias } = await api('/guias');
  marco('guias', 'Guías', `<p class="bajada">Las que están apagadas no se pueden ver ni descargar. Prendé cada una cuando la anuncies.</p>
    <div class="lista-guias">${guias.map((x) => `<div class="renglon guia-panel"><span><b>${esc(GUIAS[x.id].nombre)}</b><span class="chico"><a href="/api/guias/${x.id}.pdf" target="_blank" rel="noopener">Ver el PDF</a> · <a href="/guia/${x.id}">Ver la página</a></span></span>
      <label class="interruptor"><span class="chico">${x.publicada ? 'Publicada' : 'Sin publicar'}</span><input type="checkbox" role="switch" data-guia="${x.id}" aria-label="Publicar ${esc(GUIAS[x.id].nombre)}" ${x.publicada ? 'checked' : ''}></label></div>`).join('')}</div>
    <p class="chico">El link para Instagram se crea en <a href="/admin/estadisticas">Estadísticas</a>, abajo de todo.</p>`);
  $app.querySelectorAll('[data-guia]').forEach((s) => s.addEventListener('change', async () => {
    s.disabled = true;
    try { await api(`/guias/${s.dataset.guia}`, { metodo: 'PUT', cuerpo: { publicada: s.checked } }); avisar(s.checked ? 'Publicada' : 'Ya no se puede descargar'); } catch (er) { avisar(er.message); }
    await panelGuias();
  }));
}

async function panelComentarios() {
  const [{ comentarios, fotos_visibles: visibles }] = await Promise.all([api('/comentarios'), cargarGuia().catch(() => {})]);
  const E = { pendiente: ['Para aprobar', 'aviso'], publicado: ['Publicado', 'ok'], oculto: ['Oculto', ''] };
  const fila = (c) => `<article class="comentario"><div class="cabecera"><span><b>${esc(c.nombre || c.email)}</b> <span class="chico">${esc(c.email)}, ${new Date(c.creado_en).toLocaleDateString('es-AR')}</span></span><span class="estado ${E[c.estado][1]}">${E[c.estado][0]}</span></div>
    <a href="/lugar/${esc(c.codigo)}">${esc(estado.porCodigo[c.codigo]?.titulo || c.codigo)}</a><p>${esc(c.texto)}</p>
    ${c.fotos.length ? `<div class="fotos-elegidas fotos-panel">${c.fotos.map((f) => `<div class="${f.oculta ? 'oculta' : ''}"><a href="/api/comentarios/foto/${f.id}.jpg" target="_blank" rel="noopener"><img src="/api/comentarios/foto/${f.id}.jpg" alt="Foto del comentario" loading="lazy"></a><button type="button" class="btn-texto" data-foto="${f.id}" data-oculta="${f.oculta ? '' : '1'}">${f.oculta ? 'Mostrar' : 'No usar'}</button></div>`).join('')}</div>` : ''}
    <div class="fila-acciones">${c.estado === 'publicado' ? '' : `<button class="btn btn-chico btn-cta" data-estado="publicado" data-id="${c.id}">Publicar</button>`}${c.estado === 'oculto' ? '' : `<button class="btn btn-chico" data-estado="oculto" data-id="${c.id}">Ocultar</button>`}</div></article>`;
  marco('comentarios', 'Comentarios', `<label class="panel interruptor"><span><b>Mostrar las fotos de la gente en la web</b><span class="chico">${visibles ? 'Se ven las fotos de los comentarios publicados.' : 'Apagado: las fotos se reciben, pero las ves solo vos.'}</span></span><input type="checkbox" role="switch" ${visibles ? 'checked' : ''}></label>` + (comentarios.length ? caja('', comentarios.map(fila).join('')) : '<p class="bajada">Todavía nadie comentó. Cuando alguien escriba en la ficha de un lugar, lo aprobás acá.</p>'));
  $app.querySelector('[role=switch]').addEventListener('change', async (e) => { try { await api('/comentarios/ajustes', { metodo: 'PUT', cuerpo: { fotos_visibles: e.target.checked } }); } catch (er) { avisar(er.message); } await panelComentarios(); });
  $app.querySelectorAll('[data-foto]').forEach((b) => b.addEventListener('click', () => trabajar(b, async () => { await api(`/comentarios/foto/${b.dataset.foto}`, { metodo: 'PUT', cuerpo: { oculta: !!b.dataset.oculta } }); await panelComentarios(); })));
  $app.querySelectorAll('[data-estado]').forEach((b) => b.addEventListener('click', () => trabajar(b, async () => {
    await api(`/comentarios/${b.dataset.id}`, { metodo: 'PUT', cuerpo: { estado: b.dataset.estado } });
    avisar(b.dataset.estado === 'publicado' ? 'Publicado' : 'Oculto');
    await panelComentarios();
  })));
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
        + `<label class="check"><input type="checkbox" name="ok" ${p.alquiler_confirmado ? 'checked' : ''}><span>Tengo por escrito que la aseguradora cubre el alquiler sin chofer.</span></label>`)}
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
    valores: ['Precios habituales', { precio_dia: 'Precio por día', km_por_dia: 'Km por día (vacío = libre)', precio_km: 'Precio por km de más', limpieza: 'Limpieza final', garantia: 'Garantía', forma_pago: 'Forma de pago', retiro_hora: 'Hora de retiro', devolucion_hora: 'Hora de devolución', lugar: 'Lugar de retiro y devolución' }],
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

async function panelMail() {
  const d = await api('/admin/mail');
  marco('mail', 'Mail', `${caja('Gmail', `<p>${d.conectado ? `Conectado con <b>${esc(d.usuario || 'el servidor de mail')}</b>.` : 'Sin conectar: la app funciona igual, pero no manda mails.'}</p>
      <p class="chico">Con Gmail conectado se mandan solos: el aviso de cada reserva nueva, la confirmación al cliente, la confirmación de la cuenta y "Olvidé mi contraseña".</p>
      <ol class="pasos"><li>Entrá a la cuenta de Gmail que va a mandar los mails y activá la <a href="https://myaccount.google.com/signinoptions/twosv" target="_blank" rel="noopener">verificación en 2 pasos</a>.</li>
      <li>Creá una <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">contraseña de aplicación</a> con el nombre "Terra Campers".</li><li>Pegá acá las 16 letras que te da Google. No es la contraseña de tu Gmail.</li></ol>
      <form id="gmail" class="form-ancho" novalidate>${campo('usuario', 'Gmail', d.usuario || estado.usuario.email, 'type="email" autocomplete="off"')}${campo('clave', 'Contraseña de aplicación', '', 'type="password" autocomplete="off" placeholder="xxxx xxxx xxxx xxxx"')}
      <p class="error" id="error" hidden></p><button class="btn btn-cta" type="submit">Conectar y mandar una prueba</button>${d.usuario ? '<button type="button" class="btn" id="desconectar">Desconectar</button>' : ''}</form>`)}`);
  const form = $app.querySelector('#gmail');
  form.addEventListener('submit', (e) => { e.preventDefault(); trabajar(form.querySelector('[type=submit]'), async () => {
    const x = datosDe(form); await api('/admin/mail', { metodo: 'PUT', cuerpo: x }); avisar(`Listo: te mandamos una prueba a ${x.usuario}`); await panelMail();
  }, form.querySelector('#error')); });
  $app.querySelector('#desconectar')?.addEventListener('click', (e) => trabajar(e.target, async () => { await api('/admin/mail', { metodo: 'DELETE' }); await panelMail(); }));
}
