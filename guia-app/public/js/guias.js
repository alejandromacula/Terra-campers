// Una landing por guía, para los links de Instagram: /guia/<id>. Los datos están en guias-datos.js.
import { api } from './api.js';
import { renglonInstalar } from './instalar.js';
import { GUIAS } from './guias-datos.js';
import { agregarVarios, estado, usarViaje } from './estado.js';
import { cargarRed, mapaChico } from './mapa.js';
import { medir, origenActual, visitante } from './medir.js';

export { GUIAS };

export async function vistaGuia(id, { $app, esc, foto, ico, params }) {
  const g = Object.hasOwn(GUIAS, id || '') ? GUIAS[id] : null;
  if (!g) { $app.innerHTML = '<div class="pantalla"><div class="titulo"><h1>Esa página no existe</h1></div><a class="btn btn-cta" href="/explorar">Ver los lugares</a></div>'; return; }
  let pdf = false; let publicada = false;
  try { ({ pdf, publicada } = await api(`/guias/${id}`)); } catch { /* sin señal */ }
  $app.innerHTML = `<div class="pantalla angosta guia-landing">
    <img class="guia-foto" src="/img/${g.foto}.webp" alt="">
    <div class="titulo"><h1>Guía de viaje: ${esc(g.nombre)}</h1><p class="bajada">${esc(g.texto)}</p></div>
    ${pdf && !publicada ? '<p class="chico"><b>Sin publicar.</b> Esta página la ves así solo vos, como administrador. Se publica en Admin > Guías.</p>' : ''}
    ${params?.get('link') === 'vencido' ? '<p class="chico"><b>Ese link ya venció.</b> Dejá tu mail de nuevo y te damos otro.</p>' : ''}
    ${pdf ? `<form class="caja-mail" id="pedir" novalidate>
      <label class="campo"><span>Tu mail</span><input name="email" type="email" inputmode="email" autocomplete="email" required maxlength="190"></label>
      <p class="error" id="error" hidden></p>
      <button class="btn btn-cta ancho" type="submit">Descargar la guía</button>
      <p class="chico">PDF gratis, ${g.codigos.length} lugares.</p></form>`
    : `<div class="caja-mail"><b>Esta guía todavía no salió</b><p class="chico">La vamos a anunciar en Instagram. Mientras tanto, podés ver los lugares acá.</p><a class="btn btn-cta ancho" href="/explorar?zona=${g.zona}">Ver los lugares</a></div>`}
    <section class="seccion"><h2>Los lugares de esta guía</h2><div class="mapa mapa-chico" data-mapa id="mapa-guia"></div>
      <div>${g.muestra.map((c) => estado.porCodigo[c]).map((L) => `<div class="renglon resumen-lugar"><span><b>${esc(L.titulo)}</b><span class="chico">${esc(L.ubicacion.replaceAll(' · ', ', '))}</span></span></div>`).join('')}</div>
      <p class="chico">y ${g.codigos.length - g.muestra.length} más</p></section>
    <div class="lista-datos">${g.trae.map(([i, t, s]) => `<div>${ico[i]}<div><b>${t}</b><span>${s}</span></div></div>`).join('')}</div>
    <p class="siguenos">${ico.instagram}<span>Las próximas guías salen en Instagram.<br><a href="https://www.instagram.com/terra_campers" target="_blank" rel="noopener">@Terra_Campers</a></span></p>
    ${g.creditos ? `<p class="credito">${g.creditos}</p>` : ''}
  </div>`;
  cargarRed().catch(() => {}).then(() => mapaChico($app.querySelector('#mapa-guia'), (m) => {
    // Los pueblos no son un recorrido: van solo los puntos.
    const lista = g.codigos.map((c) => estado.porCodigo[c]);
    m.pintar({ lista, paradas: g.escapadas ? [] : g.codigos, soloLinea: true });
    m.encuadrar(lista.map((L) => L.coord), 11, 26);
    m.carteles(g.muestra.map((c) => estado.porCodigo[c]).map((L) => ({ punto: L.coord, texto: L.ubicacion.split(' · ')[0] })));
  }, { sinCiudades: true }));
  const form = $app.querySelector('#pedir');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const $err = form.querySelector('#error');
    const btn = form.querySelector('button');
    const email = new FormData(form).get('email').trim();
    $err.hidden = true; btn.disabled = true;
    try {
      const { mail, link } = await api(`/guias/${id}`, { metodo: 'POST', cuerpo: { email, origen: origenActual(), visitante } });
      medir('guia_mail', id);
      vistaLista(id, g, link, mail ? email : '', { $app, esc, foto, ico });
    } catch (er) { $err.textContent = er.message; $err.hidden = false; btn.disabled = false; }
  });
}

function vistaLista(id, g, link, email, { $app, esc, foto, ico }) {
  $app.innerHTML = `<div class="pantalla angosta">
    <div class="guia-lista">${foto(g.foto, '')}<div class="titulo"><h1>Tu guía está lista</h1><span class="chico">${esc(g.nombre)}</span></div></div>
    <a class="btn btn-cta ancho" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${ico.bajar} Descargar PDF</a>
    <p class="chico">El link es tuyo y vence en 24 horas. Guardá el archivo en el teléfono.</p>
    ${email ? `<p class="chico">También te lo mandamos a ${esc(email)}. Abrí el mail y tocá el link: así sabemos que te llegó.</p>` : ''}
    ${renglonInstalar()}
    <hr class="raya">
    <div class="titulo"><h2>¿Querés organizar tu viaje en la aplicación?</h2><p class="bajada">Mirá los lugares en el mapa y armá tus recorridos, gratis. Los podés guardar para cuando estés sin conexión.</p></div>
    ${g.escapadas ? '<a class="btn btn-borde ancho" href="/viaje">Organizar mi viaje</a>' : '<button class="btn btn-borde ancho" id="cargar-viaje">Armar mi viaje con estos lugares</button>'}
    <a class="btn ancho" href="/explorar?zona=${g.zona}">Ver los lugares</a>
  </div>`;
  // Pasa los lugares de la guía a Mi viaje. Si ya había uno armado, los suma sin borrar nada.
  $app.querySelector('#cargar-viaje')?.addEventListener('click', () => {
    if (estado.viaje.lugares.length) agregarVarios(g.codigos); else usarViaje({ nombre: g.nombre, lugares: g.codigos });
    medir('sumar', id);
    history.pushState(null, '', '/viaje'); dispatchEvent(new PopStateEvent('popstate'));
  });
  $app.querySelector('a[target]').addEventListener('click', () => medir('guia_pdf', id));
  window.scrollTo(0, 0);
}
