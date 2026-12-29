// Una landing por guía, para los links de Instagram: /#/guia/pueblos, /#/guia/ruta-40.
// Para sumar otra: agregarla acá, en server/src/routes/guias.js y en guia-camper-argentina/diseno/armar-guias.cjs.
import { api } from './api.js';
import { estado } from './estado.js';
import { cargarRed, mapaChico } from './mapa.js';
import { medir } from './medir.js';

const DORMIR = ['camper', 'Si vas en casa rodante', 'Dónde se puede dormir y dónde cargar nafta'];
const G = (nombre, texto, foto, zona, codigos, trae, lugares, creditos = '') => ({ nombre, texto, foto, zona, codigos, trae: [...trae, DORMIR], lugares, creditos });
const rango = (p, a, b) => Array.from({ length: b - a + 1 }, (_, i) => `${p}${String(a + i).padStart(2, '0')}`);
export const GUIAS = {
  pueblos: G('Pueblos de Buenos Aires', 'Para ir por el día o quedarse el finde, en auto o en casa rodante.', 'BSA-P22-matadero', 'pueblos', rango('BSA-P', 1, 25),
    [['comer', 'Dónde comer', 'Pulperías, parrillas y bodegones'], ['pin', 'Cómo llegar', 'Rutas, kilómetros y caminos rurales']], ['BSA-P02', 'BSA-P05', 'BSA-P22', 'BSA-P25'], 'Foto: Mauricio V. Genta, CC BY-SA 4.0'),
  'siete-lagos': G('Siete Lagos y Bariloche', 'De Junín de los Andes al Tronador, lago por lago.', 'AND-12-principal', 'patagonia', rango('AND-', 6, 13),
    [['agua', 'Los lagos', 'Dónde parar en cada uno'], ['bota', 'Para caminar', 'Bosques, miradores y cascadas']], ['AND-07', 'AND-09', 'AND-11', 'AND-13']),
  comarca: G('El Bolsón, Esquel y Los Alerces', 'La cordillera de Chubut, entre bosques y lagos.', 'AND-17-principal', 'patagonia', rango('AND-', 14, 19),
    [['arbol', 'Bosques', 'Alerces de hasta 2.600 años'], ['bota', 'Para caminar', 'Cajón del Azul, Lago Puelo y cascadas']], ['AND-14', 'AND-15', 'AND-17', 'AND-19']),
  'ruta-40': G('Patagonia por la Ruta 40', 'De Los Antiguos a El Calafate, con las paradas del camino.', 'AUS-06-principal', 'patagonia', rango('AUS-', 1, 11),
    [['pin', 'El camino', 'Ripio, distancias y dónde cargar nafta'], ['reloj', 'Cuántos días', 'El tiempo que lleva cada parada']], ['AUS-03', 'AUS-05', 'AUS-06', 'AUS-10']),
  costa: G('La costa patagónica', 'De Las Grutas a Monte León, por la Ruta 3.', 'AUS-21-principal', 'patagonia', rango('AUS-', 12, 21),
    [['reloj', 'Cuándo ir', 'La época de ballenas y pingüinos'], ['pin', 'El camino', 'Desvíos, ripio y distancias']], ['AUS-12', 'AUS-14', 'AUS-16', 'AUS-21']),
  'tierra-del-fuego': G('Tierra del Fuego', 'Tolhuin, Ushuaia y el final de la Ruta 3.', 'AUS-25-principal', 'patagonia', rango('AUS-', 22, 26),
    [['bota', 'Para caminar', 'El parque nacional y los lagos'], ['pata', 'Qué se ve', 'Castores, pingüinos y aves del canal']], ['AUS-22', 'AUS-23', 'AUS-25', 'AUS-26']),
  norte: G('Salta y Jujuy', 'Valles Calchaquíes, Salinas Grandes y la Quebrada.', 'NOR-11-principal', 'norte', rango('NOR-', 4, 14),
    [['montana', 'La altura', 'A qué altura está cada lugar'], ['copa', 'Vinos', 'Cafayate y las bodegas de altura']], ['NOR-04', 'NOR-10', 'NOR-11', 'NOR-14']),
  litoral: G('Iberá, misiones e Iguazú', 'Esteros, selva y cataratas en un solo viaje.', 'LIT-06-principal', 'litoral', rango('LIT-', 4, 8),
    [['pata', 'Naturaleza', 'Qué se ve y dónde'], ['reloj', 'Cuántos días', 'El tiempo que lleva cada parada']], ['LIT-04', 'LIT-05', 'LIT-06', 'LIT-07']),
  cuyo: G('San Juan, La Rioja y Mendoza', 'Cañones rojos, alta montaña y bodegas.', 'CUY-04-principal', 'cuyo', rango('CUY-', 3, 16),
    [['copa', 'Bodegas', 'Luján de Cuyo y el Valle de Uco'], ['montana', 'Alta montaña', 'Uspallata, Puente del Inca y el Aconcagua']], ['CUY-03', 'CUY-04', 'CUY-13', 'CUY-16']),
  cordoba: G('Sierras de Córdoba', 'De Ansenuza a Traslasierra, para armar varios findes.', 'COR-04-principal', 'cordoba', rango('COR-', 1, 16),
    [['bota', 'Para caminar', 'Cerros, quebradas y ríos'], ['historia', 'Historia', 'Estancias jesuíticas y pinturas rupestres']], ['COR-04', 'COR-05', 'COR-11', 'COR-14']),
};

export async function vistaGuia(id, params, { $app, esc, foto, ico, esInstagram }) {
  const g = Object.hasOwn(GUIAS, id || '') ? GUIAS[id] : null;
  if (!g) { location.replace(`#/guia/pueblos`); return; }
  // Si llega otra persona con el link viejo de una guía que ya no está, va a la primera.
  const origen = params.get('origen') || params.get('utm_source') || (esInstagram() ? 'instagram' : '');
  let pdf = false;
  try { ({ pdf } = await api(`/guias/${id}`)); } catch { /* sin señal */ }
  $app.innerHTML = `<div class="pantalla angosta">
    <img class="guia-foto" src="/img/${g.foto}.webp" alt="">
    <div class="titulo"><h1>${esc(g.nombre)}</h1><p class="bajada">${esc(g.texto)}</p></div>
    ${pdf ? `<form class="caja-mail" id="pedir" novalidate>
      <label class="campo"><span>Tu mail</span><input name="email" type="email" inputmode="email" autocomplete="email" required maxlength="190"></label>
      <p class="error" id="error" hidden></p>
      <button class="btn btn-cta ancho" type="submit">Descargar la guía</button>
      <p class="chico">PDF gratis, ${g.codigos.length} lugares.</p></form>`
    : `<a class="btn btn-cta ancho" href="#/explorar?zona=${g.zona}">Ver los lugares</a>`}
    <section class="seccion"><h2>Lo que recorre</h2><div class="mapa mapa-chico" data-mapa id="mapa-guia"></div>
      <div>${g.lugares.map((c) => estado.porCodigo[c]).map((L) => `<a class="renglon" href="#/lugar/${L.codigo}"><span><b>${esc(L.titulo)}</b><span class="chico">${esc(L.ubicacion.replaceAll(' · ', ', '))}</span></span>${ico.flecha}</a>`).join('')}</div>
      <p class="chico">y ${g.codigos.length - g.lugares.length} más</p></section>
    <div class="lista-datos">${g.trae.map(([i, t, s]) => `<div>${ico[i]}<div><b>${t}</b><span>${s}</span></div></div>`).join('')}</div>
    <p class="siguenos">${ico.instagram}<span>Las próximas guías salen en Instagram.<br><a href="https://www.instagram.com/terracampers" target="_blank" rel="noopener">@terracampers</a></span></p>
    ${g.creditos ? `<p class="credito">${g.creditos}</p>` : ''}
  </div>`;
  cargarRed().catch(() => {}).then(() => mapaChico($app.querySelector('#mapa-guia'), (m) => {
    // Los pueblos no son un recorrido: van solo los puntos.
    const lista = g.codigos.map((c) => estado.porCodigo[c]);
    m.pintar({ lista, paradas: id === 'pueblos' ? [] : g.codigos, soloLinea: true });
    m.encuadrar(lista.map((L) => L.coord), 11, 26);
    m.carteles(g.lugares.map((c) => estado.porCodigo[c]).map((L) => ({ punto: L.coord, texto: L.ubicacion.split(' · ')[0] })));
  }, { sinCiudades: true }));
  const form = $app.querySelector('#pedir');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const $err = form.querySelector('#error');
    const btn = form.querySelector('button');
    const email = new FormData(form).get('email').trim();
    $err.hidden = true; btn.disabled = true;
    try {
      const { mail } = await api(`/guias/${id}`, { metodo: 'POST', cuerpo: { email, origen } });
      medir('guia_mail', id);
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
  $app.querySelector('a[target]').addEventListener('click', () => medir('guia_pdf', id));
  window.scrollTo(0, 0);
}
