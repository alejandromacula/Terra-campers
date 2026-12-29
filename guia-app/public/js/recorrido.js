// Recorrido guiado: la primera vez que se abre la app muestra, sobre las pantallas de verdad, para qué sirve cada parte.
import { medir } from './medir.js';
import { puedeInstalar } from './instalar.js';

const CLAVE = 'tc-recorrido';
const TODOS = [
  { ruta: '/explorar', en: '.categorias', titulo: 'Elegí a dónde querés ir', texto: 'Tocá una zona o buscá por nombre. Cada tarjeta es un lugar, con su historia y qué hacer.' },
  { ruta: '/explorar', en: '.tarjeta .corazon', titulo: 'Agregá a favoritos los que te gusten', texto: 'Tocá Favorito y el lugar queda guardado. Después los ves todos juntos en Perfil. La primera vez te pedimos registrarte, es gratis.' },
  { ruta: '/lugar/AUS-06', en: '#historia', titulo: 'Primero, la historia', texto: 'Cada lugar empieza por lo que lo hace distinto. Más abajo están los senderos, qué hacer y los consejos para la foto.' },
  { ruta: '/lugar/AUS-06', en: '#casa-rodante', titulo: 'Si vas en casa rodante', texto: 'Este apartado te dice si podés dormir ahí, dónde cargar nafta y cómo está el camino. Si vas en auto, salteá lo de dormir.' },
  { ruta: '/lugar/AUS-06', en: '.acciones-ficha [data-alternar]', titulo: 'Sumalo a tu viaje', texto: 'Con este botón el lugar pasa a tu recorrido.' },
  { ruta: '/viaje', en: '.viaje-mapa', titulo: 'Armá el recorrido', texto: 'Marcá de dónde salís y el mapa te muestra qué hay cerca, con los kilómetros por ruta. Tocá un lugar para sumarlo.' },
  { ruta: '/explorar', en: '#instalar-app', instalar: true, titulo: 'Agregala a tu inicio', texto: 'Te queda en el teléfono como una aplicación más y abre aunque no tengas señal.' },
  { ruta: '/viaje', en: '.nav a[href="#/reservar"]', titulo: '¿Te gustó algo y lo querés hacer?', texto: 'En Reservar podés alquilar nuestra camioneta y salir.' },
];
let PASOS = TODOS;
const visto = () => { try { return !!localStorage.getItem(CLAVE); } catch { return true; } };
const marcar = () => { try { localStorage.setItem(CLAVE, '1'); } catch { /* sin almacenamiento */ } };
const esperar = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let activo = false;

export function quizasRecorrido(ir) { if (!visto() && !activo) setTimeout(() => { if (!document.querySelector('dialog[open]')) recorrido(ir); }, 700); }

export async function recorrido(ir) {
  if (activo) return;
  activo = true;
  if (puedeInstalar()) { try { localStorage.removeItem('tc-instalar'); } catch { /* sin almacenamiento */ } }
  PASOS = TODOS.filter((p) => !p.instalar || puedeInstalar());
  marcar();
  const vuelta = location.hash.replace(/^#/, '') || '/explorar';
  const antes = document.activeElement;
  const $r = document.createElement('div');
  $r.className = 'recorrido';
  $r.innerHTML = '<div class="foco"></div><div class="globo" role="dialog" aria-modal="true" aria-labelledby="rec-t" aria-describedby="rec-x" tabindex="-1"></div>';
  document.body.append($r);
  const $foco = $r.querySelector('.foco'); const $g = $r.querySelector('.globo');
  let i = -1; let $en = null;

  const ubicar = () => {
    if (!$en?.isConnected) { $foco.style.cssText = 'left:50%;top:40%;width:0;height:0'; $g.style.top = '50%'; $g.style.transform = 'translateY(-50%)'; return; }
    const c = $en.getBoundingClientRect(); const m = 6;
    const arriba = Math.max(c.top - m, 4); const abajo = Math.min(c.bottom + m, innerHeight - 4);
    Object.assign($foco.style, { left: `${Math.max(c.left - m, 4)}px`, top: `${arriba}px`, width: `${Math.min(c.width + 2 * m, innerWidth - 8)}px`, height: `${Math.max(abajo - arriba, 0)}px` });
    const h = $g.offsetHeight;
    const y = innerHeight - abajo > h + 24 ? abajo + 14 : arriba > h + 24 ? arriba - h - 14 : innerHeight - h - 16;
    $g.style.transform = ''; $g.style.top = `${y}px`;
  };
  const buscar = async (q) => { for (let n = 0; n < 40; n++) { const e = document.querySelector(q); if (e?.getBoundingClientRect().height) return e; await esperar(75); } return null; };
  const teclas = (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') terminar();
    else if (e.key === 'Tab') { const b = [...$g.querySelectorAll('button')]; const k = b.indexOf(document.activeElement); e.preventDefault(); b[(k + (e.shiftKey ? b.length - 1 : 1)) % b.length]?.focus(); }
  };
  function terminar(destino) {
    activo = false;
    removeEventListener('resize', ubicar); removeEventListener('scroll', ubicar, true); document.removeEventListener('keydown', teclas, true);
    $r.classList.add('sale');
    setTimeout(() => $r.remove(), quieto() ? 0 : 220);
    ir(destino || vuelta);
    antes?.isConnected && antes.focus?.();
  }
  async function mostrar(n) {
    i = n; const p = PASOS[n];
    medir('recorrido', `paso ${n + 1}`);
    $g.classList.add('cambia');
    if (location.hash.split('?')[0] !== `#${p.ruta}`) ir(p.ruta);
    $en = await buscar(p.en);
    if (!activo || i !== n) return;
    if ($en && getComputedStyle($en.closest('.nav') || $en).position !== 'fixed') {
      const c = $en.getBoundingClientRect();
      scrollTo({ top: scrollY + c.top - Math.min(150, Math.max(90, (innerHeight - c.height) / 3)), behavior: 'instant' });
    }
    await esperar(quieto() ? 0 : 60);
    const ult = n === PASOS.length - 1;
    $g.innerHTML = `<div class="puntos" aria-hidden="true">${PASOS.map((_, k) => `<i class="${k === n ? 'si' : ''}"></i>`).join('')}</div>
      <h2 id="rec-t">${p.titulo}</h2><p id="rec-x">${p.texto}</p>${p.instalar ? '<button class="btn btn-borde ancho" data-instalar-app>Agregar al inicio</button>' : ''}
      <div class="globo-pie"><button class="btn btn-plano" data-salir>${ult ? 'Ver Reservar' : 'Saltar'}</button><button class="btn btn-cta" data-sigue>${ult ? 'Empezar' : 'Siguiente'}</button></div>`;
    $g.querySelector('[data-salir]').addEventListener('click', () => { medir('recorrido', ult ? 'termino' : `salio en ${n + 1}`); terminar(ult ? '/reservar' : ''); });
    $g.querySelector('[data-sigue]').addEventListener('click', () => (ult ? (medir('recorrido', 'termino'), terminar('/explorar')) : mostrar(n + 1)));
    ubicar();
    $g.classList.remove('cambia');
    $g.querySelector('[data-sigue]').focus({ preventScroll: true });
    for (const t of [120, 500]) setTimeout(() => { if (activo && i === n) ubicar(); }, t); // por si algo terminó de cargar y movió la pantalla
  }
  addEventListener('resize', ubicar); addEventListener('scroll', ubicar, true); document.addEventListener('keydown', teclas, true);
  await mostrar(0);
}
