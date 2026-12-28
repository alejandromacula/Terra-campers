// Datos y cálculos del contrato: valores por defecto, validaciones, importes y fechas.
export const COBERTURAS = [
  'Daños a terceros (responsabilidad civil)', 'Robo o hurto total', 'Robo parcial (ruedas, baterías, equipos)', 'Incendio total', 'Incendio parcial',
  'Destrucción total por accidente', 'Daño parcial por accidente', 'Vuelco', 'Granizo', 'Cristales, espejos y cerraduras', 'Neumáticos y llantas',
  'Interior y equipamiento fijo del motorhome', 'Techo, carpa y toldo', 'Parte inferior del Vehículo', 'Objetos personales de los ocupantes',
];

// Qué puede salir ya impreso en el contrato. Lo que no se elige queda en blanco para completar a mano.
export const GRUPOS = [
  { id: 'propios', nombre: 'Mis datos y la camioneta', marcado: true },
  { id: 'nombre', nombre: 'Nombre y apellido del cliente', marcado: true },
  { id: 'dni', nombre: 'DNI del cliente', marcado: true },
  { id: 'cliente', nombre: 'Resto de sus datos (domicilio, teléfono, mail…)', marcado: false },
  { id: 'conductores', nombre: 'Conductores y licencias', marcado: false },
  { id: 'fechas', nombre: 'Fechas de retiro y devolución', marcado: true },
  { id: 'horarios', nombre: 'Horarios', marcado: true },
  { id: 'lugar', nombre: 'Lugar de retiro y devolución', marcado: false },
  { id: 'precio', nombre: 'Precio, seña, garantía y cargos', marcado: false },
  { id: 'condiciones', nombre: 'Kilometraje, ripio y mascotas', marcado: false },
  { id: 'seguro', nombre: 'Póliza y coberturas', marcado: true },
];
// A qué grupo pertenece cada campo de la plantilla.
export function grupoDe(campo) {
  if (/^(loc_nombre|acta_locatario|aclaracion_contrato_locatario)$/.test(campo)) return 'nombre';
  if (/^(loc_dni|dnif_contrato_locatario)$/.test(campo)) return 'dni';
  if (/^(loc_|garantia_cbu)/.test(campo)) return 'cliente';
  if (/^(aut_)?cond\d_/.test(campo)) return 'conductores';
  if (/^(retiro_fecha|devolucion_fecha|aut_desde|aut_hasta|dias)$/.test(campo)) return 'fechas';
  if (/_hora$/.test(campo)) return 'horarios';
  if (/^(retiro|devolucion)_lugar$/.test(campo)) return 'lugar';
  if (/^(km_|ripio_|mascotas_)/.test(campo)) return 'condiciones';
  if (/^(precio_|importe_|adicionales_|sena_|moneda_|forma_pago|garantia|cargo_)/.test(campo)) return 'precio';
  if (/^(aseguradora|poliza_|auxilio|cob\d|aut_aseguradora|aut_poliza)/.test(campo)) return 'seguro';
  if (/contrato_n$/.test(campo)) return 'numero';
  return 'propios';
}

export const CONFIG_VACIA = {
  locador: { nombre: '', domicilio: '', dni: '', cuit: '', telefono: '', email: '' },
  vehiculo: { patente: '', modelo: '', tipo: '', anio: '', motor: '', chasis: '', peso: '', altura: '', plazas_cinturon: '', plazas_dormir: '' },
  cargos: { multa: '', limpieza: '', aguas: '', combustible: '', llaves: '', documentos: '' },
  valores: { moneda: 'ARS', precio_dia: '', km_por_dia: '', precio_km: '', limpieza: '', garantia: '', garantia_medio: 'transferencia', forma_pago: '', retiro_hora: '10:00', devolucion_hora: '10:00', lugar: '' },
};

export const sumarDias = (f, n) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
export const RESERVAS_VACIO = { abiertas: false, minimo_dias: 2, hasta: '' };
export function limpiarReservas(x) {
  const minimo = Math.round(Number(x?.minimo_dias));
  return { abiertas: x?.abiertas === true, minimo_dias: minimo >= 1 && minimo <= 60 ? minimo : 2, hasta: esFecha(x?.hasta) ? x.hasta : '' };
}

const texto = (v, max = 190) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const numero = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 1e10 ? Math.round(n * 100) / 100 : NaN;
};
export const esFecha = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
const esHora = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '');
export const fechaAr = (v) => (esFecha(v) ? v.split('-').reverse().join('/') : '');
export const hoyAr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
export const dinero = (n, moneda = 'ARS') => `${moneda === 'USD' ? 'USD ' : '$'}${Number(n).toLocaleString('es-AR', { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 })}`;
export const vehiculoCompleto = (V) => `${V.modelo}, año ${V.anio}, ${String(V.tipo).toLowerCase()}`;

export class ErrorDatos extends Error { constructor(m, estado = 400) { super(m); this.estado = estado; } }
const exigir = (ok, mensaje) => { if (!ok) throw new ErrorDatos(mensaje); };

// Días de 24 horas con 60 minutos de tolerancia (cláusula 7.1) e importes.
export function calcular(r) {
  const ms = (f, h) => Date.parse(`${f}T${h || '10:00'}:00Z`);
  const horas = (ms(r.devolucion_fecha, r.devolucion_hora) - ms(r.retiro_fecha, r.retiro_hora)) / 3600e3;
  const dias = Math.max(1, Math.ceil((horas - 1) / 24));
  const red = (n) => Math.round(n * 100) / 100;
  const alquiler = r.precio_dia === null || r.precio_dia === undefined ? null : red(dias * r.precio_dia);
  const total = alquiler === null ? null : red(alquiler + (r.limpieza || 0) + (r.adicionales || 0));
  return { dias, alquiler, total, saldo: total === null ? null : red(total - (r.sena || 0)) };
}

export function limpiarConfig(x) {
  const sal = {};
  for (const [grupo, campos] of Object.entries(CONFIG_VACIA)) {
    sal[grupo] = {};
    for (const [k, def] of Object.entries(campos)) sal[grupo][k] = texto(x?.[grupo]?.[k] ?? def);
  }
  if (!['ARS', 'USD'].includes(sal.valores.moneda)) sal.valores.moneda = 'ARS';
  return sal;
}

export function limpiarPoliza(x) {
  const p = {
    aseguradora: texto(x.aseguradora), numero: texto(x.numero, 60), desde: texto(x.desde, 10), hasta: texto(x.hasta, 10), rc: texto(x.rc, 60),
    uso: texto(x.uso), tel_siniestros: texto(x.tel_siniestros, 80), auxilio: texto(x.auxilio), alquiler_confirmado: x.alquiler_confirmado === true,
    coberturas: COBERTURAS.map((_, i) => {
      const c = x.coberturas?.[i] || {};
      return { cubre: typeof c.cubre === 'boolean' ? c.cubre : null, hasta: texto(c.hasta, 60), maximo: texto(c.maximo, 60) };
    }),
  };
  exigir(p.aseguradora && p.numero, 'Completá la aseguradora y el número de póliza.');
  exigir(esFecha(p.desde) && esFecha(p.hasta) && p.desde < p.hasta, 'Revisá las fechas de vigencia de la póliza.');
  return p;
}

export function limpiarReserva(x) {
  const r = {
    retiro_fecha: texto(x.retiro_fecha, 10), retiro_hora: texto(x.retiro_hora, 5), retiro_lugar: texto(x.retiro_lugar),
    devolucion_fecha: texto(x.devolucion_fecha, 10), devolucion_hora: texto(x.devolucion_hora, 5), devolucion_lugar: texto(x.devolucion_lugar),
    moneda: x.moneda === 'USD' ? 'USD' : 'ARS', garantia_medio: ['tarjeta', 'transferencia', 'efectivo'].includes(x.garantia_medio) ? x.garantia_medio : '',
    ripio: x.ripio === true, forma_pago: texto(x.forma_pago, 80), adicionales_detalle: texto(x.adicionales_detalle, 80), sena_fecha: texto(x.sena_fecha, 10), notas: texto(x.notas, 500),
  };
  for (const k of ['precio_dia', 'km_por_dia', 'precio_km', 'limpieza', 'adicionales', 'sena', 'garantia', 'mascotas']) {
    r[k] = numero(x[k]);
    exigir(!Number.isNaN(r[k]), 'Hay un importe o una cantidad que no es un número válido.');
  }
  exigir(esFecha(r.retiro_fecha) && esFecha(r.devolucion_fecha), 'Elegí las fechas de retiro y devolución.');
  exigir(esHora(r.retiro_hora) && esHora(r.devolucion_hora), 'Completá la hora de retiro y de devolución.');
  exigir(`${r.retiro_fecha}T${r.retiro_hora}` < `${r.devolucion_fecha}T${r.devolucion_hora}`, 'La devolución tiene que ser después del retiro.');
  exigir(!r.sena_fecha || esFecha(r.sena_fecha), 'Revisá la fecha de la seña.');
  const t = calcular(r);
  exigir(t.saldo === null || t.saldo >= 0, 'La seña es mayor que el total.');
  return r;
}

// completo = true: todo lo que se le pide al cliente.
export function limpiarInquilino(x, { completo = false, reserva } = {}) {
  const q = {
    nombre: texto(x?.nombre, 120), nacimiento: texto(x?.nacimiento, 10), dni: texto(x?.dni, 30), cuil: texto(x?.cuil, 20), telefono: texto(x?.telefono, 40),
    domicilio: texto(x?.domicilio), email: texto(x?.email).toLowerCase(), emergencia: texto(x?.emergencia, 120), cbu: texto(x?.cbu, 60),
    conductores: (Array.isArray(x?.conductores) ? x.conductores : []).slice(0, 3).map((d) => ({
      nombre: texto(d?.nombre, 120), dni: texto(d?.dni, 30), licencia: texto(d?.licencia, 40), clase: texto(d?.clase, 10), vence: texto(d?.vence, 10),
    })).filter((d) => d.nombre || d.dni || d.licencia),
  };
  if (!completo) return q;
  exigir(q.nombre && q.dni && q.telefono && q.domicilio && q.emergencia, 'Completá nombre, DNI, teléfono, domicilio y contacto de emergencia.');
  exigir(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(q.email), 'Revisá el mail.');
  exigir(esFecha(q.nacimiento) && q.nacimiento < hoyAr(), 'Revisá la fecha de nacimiento.');
  exigir(q.conductores.length, 'Cargá al menos un conductor.');
  for (const d of q.conductores) {
    exigir(d.nombre && d.dni && d.licencia && d.clase && esFecha(d.vence), 'Completá todos los datos de cada conductor.');
    exigir(d.vence >= reserva.devolucion_fecha, `La licencia de ${d.nombre} vence antes de la devolución.`);
  }
  return q;
}

// Avisos antes de imprimir. No impiden hacerlo: lo que falte se puede completar a mano.
export function avisos(poliza) {
  if (!poliza) return ['No hay una póliza cargada que cubra todas las fechas de este alquiler.'];
  return poliza.alquiler_confirmado ? [] : ['La cláusula 10.1 dice que la aseguradora sabe que la camioneta se alquila. Falta marcar en Seguro que lo tenés por escrito.'];
}
