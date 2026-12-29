// Una landing por guía, para los links de Instagram: /#/guia/<id>. Los datos están en guias-datos.js.
import { api } from './api.js';
import { renglonInstalar } from './instalar.js';
import { GUIAS } from './guias-datos.js';
import { agregarVarios, estado, usarViaje } from './estado.js';
import { cargarRed, mapaChico } from './mapa.js';
import { medir, origenActual, visitante } from './medir.js';

export { GUIAS };

export async function vistaGuia(id, { $app, esc, foto, ico }) {
  const g = Object.hasOwn(GUIAS, id || '') ? GUIAS[id] : null;
  if (!g) { location.replace(`#/guia/pueblos`); return; }
  let pdf = false;
  try { ({ pdf } = await api(`/guias/${id}`)); } catch { /* sin señal */ }
  $app.innerHTML = `<div class="pantalla angosta">
    <img class="guia-foto" src="/img/${g.foto}.webp" alt="">
    <div class="titulo"><h1>Guía de viaje: ${esc(g.nombre)}</h1><p class="bajada">${esc(g.texto)}</p></div>
    ${pdf ? `<form class="caja-mail" id="pedir" novalidate>
      <label class="campo"><span>Tu mail</span><input name="email" type="email" inputmode="email" autocomplete="email" required maxlength="190"></label>
      <p class="error" id="error" hidden></p>
      <button class="btn btn-cta ancho" type="submit">Descargar la guía</button>
      <p class="chico">PDF gratis, ${g.codigos.length} lugares.</p></form>`
    : `<a class="btn btn-cta ancho" href="#/explorar?zona=${g.zona}">Ver los lugares</a>`}
    <section class="seccion"><h2>Los lugares de esta guía</h2><div class="mapa mapa-chico" data-mapa id="mapa-guia"></div>
      <div>${g.muestra.map((c) => estado.porCodigo[c]).map((L) => `<a class="renglon" href="#/lugar/${L.codigo}"><span><b>${esc(L.titulo)}</b><span class="chico">${esc(L.ubicacion.replaceAll(' · ', ', '))}</span></span>${ico.flecha}</a>`).join('')}</div>
      <p class="chico">y ${g.codigos.length - g.muestra.length} más</p></section>
    <div class="lista-datos">${g.trae.map(([i, t, s]) => `<div>${ico[i]}<div><b>${t}</b><span>${s}</span></div></div>`).join('')}</div>
    <p class="siguenos">${ico.instagram}<span>Las próximas guías salen en Instagram.<br><a href="https://www.instagram.com/terracampers" target="_blank" rel="noopener">@terracampers</a></span></p>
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
      const { mail } = await api(`/guias/${id}`, { metodo: 'POST', cuerpo: { email, origen: origenActual(), visitante } });
      medir('guia_mail', id);
      vistaLista(id, g, mail ? email : '', { $app, esc, foto, ico });
    } catch (er) { $err.textContent = er.message; $err.hidden = false; btn.disabled = false; }
  });
}

function vistaLista(id, g, email, { $app, esc, foto, ico }) {
  $app.innerHTML = `<div class="pantalla angosta">
    <div class="guia-lista">${foto(g.foto, '')}<div class="titulo"><h1>Tu guía está lista</h1><span class="chico">${esc(g.nombre)}</span></div></div>
    <a class="btn btn-cta ancho" href="/api/guias/${id}.pdf" target="_blank" rel="noopener">${ico.bajar} Descargar PDF</a>
    ${email ? `<p class="chico">También te lo mandamos a ${esc(email)}. Abrí el mail y tocá el link: así sabemos que te llegó.</p>` : ''}
    ${renglonInstalar()}
    <hr class="raya">
    <div class="titulo"><h2>¿Querés organizar tu viaje en la aplicación?</h2><p class="bajada">Mirá los lugares en el mapa y armá tus recorridos, gratis. Los podés guardar para cuando estés sin conexión.</p></div>
    ${g.escapadas ? '<a class="btn btn-borde ancho" href="#/viaje">Organizar mi viaje</a>' : '<button class="btn btn-borde ancho" id="cargar-viaje">Armar mi viaje con estos lugares</button>'}
    <a class="btn ancho" href="#/explorar?zona=${g.zona}">Ver los lugares</a>
  </div>`;
  // Pasa los lugares de la guía a Mi viaje. Si ya había uno armado, los suma sin borrar nada.
  $app.querySelector('#cargar-viaje')?.addEventListener('click', () => {
    if (estado.viaje.lugares.length) agregarVarios(g.codigos); else usarViaje({ nombre: g.nombre, lugares: g.codigos });
    medir('sumar', id);
    location.hash = '#/viaje';
  });
  $app.querySelector('a[target]').addEventListener('click', () => medir('guia_pdf', id));
  window.scrollTo(0, 0);
}
