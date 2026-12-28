// Completa la plantilla del contrato (server/plantilla) con los datos de una reserva.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { COBERTURAS, dinero, fechaAr, calcular, grupoDe, vehiculoCompleto } from './contrato-datos.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plantilla');
const leer = (n) => fs.readFile(path.join(DIR, n));
let recursos;
const cargar = () => (recursos ??= Promise.all([
  leer('contrato.pdf'), leer('campos.json').then((b) => JSON.parse(b)), leer('Inter-Regular.ttf'), leer('Inter-Bold.ttf'), leer('Montserrat-Bold.ttf'),
]));

const NEGRO = rgb(0, 0, 0);

// Pasa la reserva, la póliza y la configuración a los campos de la plantilla.
export function valores({ numero, reserva: r, poliza: p, config: c }) {
  const L = c.locador; const V = c.vehiculo; const Q = r.inquilino || {}; const m = r.moneda;
  const t = calcular(r);
  const plata = (n) => (n === null || n === undefined || n === '' ? '' : dinero(n, m));
  const v = {
    contrato_n: numero, acta_contrato_n: numero, aut_contrato_n: numero,
    locador_titulo: `${L.nombre}, el Locador`, locador_domicilio: L.domicilio, locador_nombre: L.nombre, locador_domicilio2: L.domicilio,
    locador_dni: L.dni, locador_cuit: L.cuit, locador_tel: L.telefono, locador_email: L.email, aut_locador_dni: L.dni, aut_tel: L.telefono,
    loc_nombre: Q.nombre, loc_nacimiento: fechaAr(Q.nacimiento), loc_dni: Q.dni, loc_cuil: Q.cuil, loc_tel: Q.telefono,
    loc_domicilio: Q.domicilio, loc_email: Q.email, loc_emergencia: Q.emergencia, acta_locatario: Q.nombre,
    patente1: V.patente, patente2: V.patente, patente3: V.patente, vehiculo_modelo: V.modelo,
    vehiculo_tipo: `${V.tipo}, año ${V.anio}`, vehiculo_motor: `Motor ${V.motor}`, vehiculo_chasis: `Chasis ${V.chasis}`,
    vehiculo_peso: `Peso bruto total: ${V.peso} kg`, vehiculo_completo: vehiculoCompleto(V), vehiculo_numeros: `Motor ${V.motor} · Chasis ${V.chasis}`,
    altura: V.altura, plazas_cinturon: V.plazas_cinturon, plazas_dormir: V.plazas_dormir,
    retiro_fecha: fechaAr(r.retiro_fecha), retiro_hora: r.retiro_hora, retiro_lugar: r.retiro_lugar,
    devolucion_fecha: fechaAr(r.devolucion_fecha), devolucion_hora: r.devolucion_hora, devolucion_lugar: r.devolucion_lugar,
    ripio_si: r.ripio, ripio_no: !r.ripio, mascotas_si: r.mascotas > 0, mascotas_no: !(r.mascotas > 0), mascotas_cantidad: r.mascotas > 0 ? r.mascotas : '',
    dias: t.dias, precio_dia: plata(r.precio_dia), importe_alquiler: plata(t.alquiler),
    km_por_dia_si: r.km_por_dia > 0, km_por_dia: r.km_por_dia > 0 ? r.km_por_dia : '', km_libre: !(r.km_por_dia > 0),
    importe_km_excedente: r.km_por_dia > 0 ? plata(r.precio_km) : 'No aplica', importe_limpieza: plata(r.limpieza),
    adicionales_detalle: r.adicionales_detalle, importe_adicionales: plata(r.adicionales), importe_total: plata(t.total),
    sena_fecha: fechaAr(r.sena_fecha), importe_sena: plata(r.sena), importe_saldo: plata(t.saldo),
    moneda_pesos: m === 'ARS', moneda_dolares: m === 'USD', forma_pago: r.forma_pago,
    garantia: plata(r.garantia), garantia_cbu: Q.cbu, garantia_tarjeta: r.garantia_medio === 'tarjeta',
    garantia_transferencia: r.garantia_medio === 'transferencia', garantia_efectivo: r.garantia_medio === 'efectivo',
    aut_desde: fechaAr(r.retiro_fecha), aut_hasta: fechaAr(r.devolucion_fecha),
    cargo_multa: c.cargos.multa, cargo_limpieza: c.cargos.limpieza, cargo_aguas: c.cargos.aguas,
    cargo_combustible: c.cargos.combustible, cargo_llaves: c.cargos.llaves, cargo_documentos: c.cargos.documentos,
  };
  Object.assign(v, {
    aclaracion_contrato_locador: L.nombre, dnif_contrato_locador: L.dni, aclaracion_titular: L.nombre, dnif_titular: L.dni,
    aclaracion_contrato_locatario: Q.nombre, dnif_contrato_locatario: Q.dni,
  });
  if (p) {
    Object.assign(v, {
      aseguradora: p.aseguradora, poliza_numero: p.numero, poliza_desde: fechaAr(p.desde), poliza_hasta: fechaAr(p.hasta),
      poliza_rc: p.rc, poliza_uso: p.uso, poliza_tel: p.tel_siniestros, auxilio: p.auxilio,
      aut_aseguradora: p.aseguradora, aut_poliza: p.numero, aut_poliza_hasta: fechaAr(p.hasta),
    });
    COBERTURAS.forEach((_, i) => {
      const x = p.coberturas[i] || {};
      v[`cob${i}_si`] = x.cubre === true; v[`cob${i}_no`] = x.cubre === false;
      v[`cob${i}_hasta`] = x.cubre ? x.hasta : ''; v[`cob${i}_maximo`] = x.maximo;
    });
  }
  (Q.conductores || []).slice(0, 3).forEach((d, i) => {
    const lic = [d.licencia, d.clase].filter(Boolean).join(' · ');
    Object.assign(v, { [`cond${i + 1}_nombre`]: d.nombre, [`cond${i + 1}_dni`]: d.dni, [`cond${i + 1}_licencia`]: lic, [`cond${i + 1}_vence`]: fechaAr(d.vence),
      [`aut_cond${i + 1}_nombre`]: d.nombre, [`aut_cond${i + 1}_dni`]: d.dni, [`aut_cond${i + 1}_licencia`]: lic });
  });
  return v;
}

// incluir: ids de GRUPOS que salen impresos. Sin datos devuelve el contrato en blanco. Las firmas van siempre a mano.
export async function armarPdf(datos, incluir = []) {
  const [base, campos, regular, negrita, titulo] = await cargar();
  const doc = await PDFDocument.load(base);
  doc.registerFontkit(fontkit);
  const f = { '': await doc.embedFont(regular, { subset: true }), b: await doc.embedFont(negrita, { subset: true }), m: await doc.embedFont(titulo, { subset: true }) };
  const pag = doc.getPages();

  // Los caracteres que la tipografía no tiene (emojis, por ejemplo) se reemplazan para que el PDF no falle.
  const conocidos = new Set(f[''].getCharacterSet());
  const limpio = (s) => [...String(s ?? '').normalize('NFC').replace(/\s+/g, ' ')].map((ch) => (conocidos.has(ch.codePointAt(0)) ? ch : '?')).join('').trim();
  const escribir = (id, valor) => {
    const k = campos[id];
    const s = limpio(valor);
    if (!k || !s) return;
    const letra = f[k.f || ''];
    const aire = k.f === undefined ? 2 : 0;
    let tam = k.tam || Math.min(10, Math.max(8, k.h * 0.72));
    const ancho = k.w - aire * 2;
    // Si no entra, achica la letra en vez de cortar el dato.
    const largo = letra.widthOfTextAtSize(s, tam);
    if (largo > ancho) tam = Math.max(4.5, tam * (ancho / largo));
    const w = letra.widthOfTextAtSize(s, tam);
    const x = k.al === 'r' ? k.x + k.w - w : k.al === 'c' ? k.x + (k.w - w) / 2 : k.x + aire;
    pag[k.p].drawText(s, { x, y: k.y + (k.h - tam * 0.72) / 2, size: tam, font: letra, color: NEGRO });
  };
  const cruz = (id) => {
    const k = campos[id];
    if (!k) return;
    const o = 1.8;
    const linea = (a, b) => pag[k.p].drawLine({ start: a, end: b, thickness: 1.3, color: NEGRO });
    linea({ x: k.x + o, y: k.y + o }, { x: k.x + k.w - o, y: k.y + k.h - o });
    linea({ x: k.x + o, y: k.y + k.h - o }, { x: k.x + k.w - o, y: k.y + o });
  };
  const elegidos = new Set([...incluir, 'numero']);
  for (const [id, valor] of Object.entries(datos ? valores(datos) : {})) {
    if (!elegidos.has(grupoDe(id))) continue;
    if (campos[id]?.t === 'cruz') { if (valor) cruz(id); } else escribir(id, valor);
  }
  doc.setTitle(datos ? `Contrato ${datos.numero} - Terra Campers` : 'Contrato en blanco - Terra Campers');
  return Buffer.from(await doc.save());
}
