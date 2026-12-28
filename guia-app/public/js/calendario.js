// Calendario para elegir un rango de fechas. Todas las fechas son textos AAAA-MM-DD.
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const sumar = (f, n) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
export const fechaAr = (f) => (f ? f.split('-').reverse().join('/') : '—');

/* opciones: { hoy, desde?, tope?, clase(dia) -> '' | 'ocupado' | …, titulo(dia), elegible(dia, inicio) , alCambiar(desde, hasta) } */
export function calendario($caja, o) {
  let mes = (o.desde || o.hoy).slice(0, 7);
  let a = o.desde || ''; let b = o.hasta || '';
  const pintar = () => {
    const [y, m] = mes.split('-').map(Number);
    const primero = `${mes}-01`;
    const corrido = (new Date(`${primero}T00:00:00Z`).getUTCDay() + 6) % 7;
    const cant = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let dias = '<i></i>'.repeat(corrido);
    for (let d = 1; d <= cant; d++) {
      const f = `${mes}-${String(d).padStart(2, '0')}`;
      const puede = o.elegible(f, a && !b ? a : '');
      const en = f === a || f === b ? 'punta' : a && b && f > a && f < b ? 'medio' : '';
      const extra = o.titulo?.(f) || '';
      dias += `<button type="button" data-dia="${f}" class="${o.clase?.(f) || ''} ${en}" ${puede ? '' : 'disabled'} aria-label="${d} de ${MESES[m - 1]}${extra ? `, ${extra.replace(/"/g, '')}` : ''}" ${en ? 'aria-pressed="true"' : ''}>${d}</button>`;
    }
    $caja.innerHTML = `<div class="cal"><div class="cabecera"><button type="button" class="btn btn-chico" data-mes="-1" ${mes <= o.hoy.slice(0, 7) && !o.pasado ? 'disabled' : ''} aria-label="Mes anterior">‹</button>
      <b>${MESES[m - 1]} ${y}</b><button type="button" class="btn btn-chico" data-mes="1" aria-label="Mes siguiente">›</button></div>
      <div class="cal-dias">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((x) => `<span>${x}</span>`).join('')}${dias}</div></div>`;
    $caja.querySelectorAll('[data-mes]').forEach((x) => x.addEventListener('click', () => {
      mes = new Date(Date.UTC(y, m - 1 + Number(x.dataset.mes), 1)).toISOString().slice(0, 7); pintar();
    }));
    $caja.querySelectorAll('[data-dia]').forEach((x) => x.addEventListener('click', () => {
      const f = x.dataset.dia;
      if (!a || b || f < a || (f === a && !o.unDia)) { a = f; b = ''; } else b = f;
      pintar(); o.alCambiar(a, b);
    }));
  };
  pintar();
  return { limpiar() { a = ''; b = ''; pintar(); o.alCambiar('', ''); } };
}
