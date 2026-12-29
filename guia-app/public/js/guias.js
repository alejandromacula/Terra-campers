// Una landing por guía, para los links de Instagram: /#/guia/pueblos, /#/guia/ruta-40.
// Para sumar otra: agregarla acá, en server/src/routes/guias.js y en guia-camper-argentina/diseno/armar-guias.cjs.
import { api } from './api.js';

const GUIAS = {
  pueblos: {
    nombre: 'Pueblos de Buenos Aires',
    texto: '25 pueblos para ir por el día o quedarse el finde, en camper o en auto.',
    foto: 'BSA-P22-matadero', alt: 'El Matadero de Epecuén al atardecer', zona: 'pueblos',
    trae: [['pin', 'Cómo llegar', 'Rutas, kilómetros y estado del camino'], ['comer', 'Dónde comer', 'Pulperías, parrillas y bodegones'], ['luna', 'Dónde dormir', 'Campings y lugares para parar con la camper']],
    lugares: [['BSA-P25', 'BSA-P25-principal', 'Saldungaray', 'Salamone y vino'], ['BSA-P21', 'BSA-P21-guamini-torre', 'La ruta de Salamone', 'La torre de Guaminí, de noche'], ['BSA-P22', 'BSA-P22-matadero', 'Epecuén', 'El pueblo que tapó el agua']],
    creditos: 'Fotos: Mauricio V. Genta, Fernandogv67 y Pepe piton, con licencia Creative Commons.',
  },
  'ruta-40': {
    nombre: 'Patagonia por la Ruta 40',
    texto: '11 paradas de Los Antiguos a El Calafate.',
    foto: 'AUS-03-principal', alt: 'Manos pintadas en la Cueva de las Manos', zona: 'patagonia',
    trae: [['pin', 'El camino', 'Tramos de ripio y distancias'], ['reloj', 'Cuántos días', 'El tiempo que lleva cada parada'], ['luna', 'Dónde dormir', 'Campings y lugares para parar con la camper']],
    lugares: [['AUS-03', 'AUS-03-principal', 'Cueva de las Manos', 'Bajo Caracoles, Santa Cruz']],
    creditos: 'Foto: Servalenthusiast, CC BY-SA 4.0.',
  },
};

export async function vistaGuia(id, params, { $app, esc, foto, ico, esInstagram }) {
  const g = Object.hasOwn(GUIAS, id || '') ? GUIAS[id] : null;
  if (!g) { location.replace(`#/guia/pueblos`); return; }
  const origen = params.get('origen') || params.get('utm_source') || (esInstagram() ? 'instagram' : '');
  let pdf = false;
  try { ({ pdf } = await api(`/guias/${id}`)); } catch { /* sin señal */ }
  $app.innerHTML = `<div class="pantalla angosta">
    <img class="guia-foto" src="/img/${g.foto}.webp" alt="${esc(g.alt)}">
    <div class="titulo"><h1>${esc(g.nombre)}</h1><p class="bajada">${esc(g.texto)}</p></div>
    ${pdf ? `<form class="caja-mail" id="pedir" novalidate>
      <label class="campo"><span>Tu mail</span><input name="email" type="email" inputmode="email" autocomplete="email" required maxlength="190"></label>
      <p class="error" id="error" hidden></p>
      <button class="btn btn-cta ancho" type="submit">Descargar la guía</button>
      <p class="chico">Es un PDF, gratis.</p></form>`
    : `<a class="btn btn-cta ancho" href="#/explorar?zona=${g.zona}">Ver los lugares</a>`}
    <div class="lista-datos">${g.trae.map(([i, t, s]) => `<div>${ico[i]}<div><b>${t}</b><span>${s}</span></div></div>`).join('')}</div>
    <section><h2>Algunos lugares de la guía</h2>${g.lugares.map(([c, f, t, s]) => `<a class="renglon" href="#/lugar/${c}">${foto(f, '')}<span><b>${t}</b><span class="chico">${s}</span></span>${ico.flecha}</a>`).join('')}</section>
    <p class="siguenos">${ico.instagram}<span>Las próximas guías salen en Instagram.<br><a href="https://www.instagram.com/terracampers" target="_blank" rel="noopener">@terracampers</a></span></p>
    <p class="credito">${g.creditos}</p>
  </div>`;
  const form = $app.querySelector('#pedir');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const $err = form.querySelector('#error');
    const btn = form.querySelector('button');
    const email = new FormData(form).get('email').trim();
    $err.hidden = true; btn.disabled = true;
    try {
      const { mail } = await api(`/guias/${id}`, { metodo: 'POST', cuerpo: { email, origen } });
      vistaLista(id, g, mail ? email : '', { $app, esc, foto, ico });
    } catch (er) { $err.textContent = er.message; $err.hidden = false; btn.disabled = false; }
  });
}

function vistaLista(id, g, email, { $app, esc, foto, ico }) {
  $app.innerHTML = `<div class="pantalla angosta">
    <div class="guia-lista">${foto(g.foto, '')}<div class="titulo"><h1>Tu guía está lista</h1><span class="chico">${esc(g.nombre)}</span></div></div>
    <a class="btn btn-cta ancho" href="/api/guias/${id}.pdf" target="_blank" rel="noopener">${ico.bajar} Descargar PDF</a>
    ${email ? `<p class="chico">También te mandamos el link a ${esc(email)}.</p>` : ''}
    <hr class="raya">
    <div class="titulo"><h2>¿Querés organizar tu viaje en la aplicación?</h2><p class="bajada">Mirá los lugares en el mapa y armá tus recorridos, gratis. Los podés guardar para cuando estés sin conexión.</p></div>
    <a class="btn btn-borde ancho" href="#/viaje">Organizar mi viaje</a>
    <a class="btn ancho" href="#/explorar?zona=${g.zona}">Ver los lugares</a>
  </div>`;
  window.scrollTo(0, 0);
}
