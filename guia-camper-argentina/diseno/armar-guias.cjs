// Arma un PDF por guía para las landings de la app (guia-app/guias/<id>.pdf) a partir de guia-terra-campers.html.
// Uso: node armar-guias.cjs [id ...]   Necesita playwright; las fotos se achican con el sharp de guia-app.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const sharp = require('../../guia-app/node_modules/sharp');

const creditos = JSON.parse(fs.readFileSync(path.join(__dirname, 'creditos.json'), 'utf8'));
const r = (p, a, b) => Array.from({ length: b - a + 1 }, (_, i) => `${p}${p.endsWith('P') ? '' : '-'}${String(a + i).padStart(2, '0')}`);
const GUIAS = {
  pueblos: ['Pueblos de Buenos Aires', r('BSA-P', 1, 25)],
  'siete-lagos': ['Siete Lagos y Bariloche', r('AND', 6, 13)],
  comarca: ['El Bolsón, Esquel y Los Alerces', r('AND', 14, 19)],
  'ruta-40': ['Patagonia por la Ruta 40', r('AUS', 1, 11)],
  costa: ['La costa patagónica', r('AUS', 12, 21)],
  'tierra-del-fuego': ['Tierra del Fuego', r('AUS', 22, 26)],
  norte: ['Salta y Jujuy', r('NOR', 4, 14)],
  litoral: ['Iberá, misiones e Iguazú', r('LIT', 4, 8)],
  cuyo: ['San Juan, La Rioja y Mendoza', r('CUY', 3, 16)],
  cordoba: ['Sierras de Córdoba', r('COR', 1, 16)],
};

// Primera página de todas las guías: quién la hace y por qué es gratis. Es el lugar para cambiar el texto.
const presentacion = (titulo, n) => `<section class="page interior hola"><style>
  .hola{display:flex;flex-direction:column;background:#fff}
  .hola .foto{position:absolute;left:0;top:0;width:100%;height:54mm;object-fit:cover;object-position:50% 90%}
  .hola .cuerpo{position:absolute;left:16mm;right:16mm;top:63mm;color:#2a312c;font:300 9.6pt/1.6 Inter,sans-serif}
  .hola h2{font:600 22pt/1.1 Montserrat,sans-serif;color:#052e13;margin:0 0 5mm;letter-spacing:-.02em}
  .hola p{margin:0 0 3.4mm}.hola p b{font-weight:500}
  .hola .ig{position:absolute;left:16mm;right:16mm;bottom:12mm;display:flex;align-items:center;gap:7mm;border-top:.3mm solid #dfe4dd;padding-top:6mm}
  .hola .ig img{height:19mm;width:auto}.hola .ig b{display:block;font:600 12.5pt/1.2 Montserrat,sans-serif;color:#052e13}
  .hola p a{color:#052e13}.hola .ig a{color:#052e13;text-decoration:none}.hola .ig span{font:300 9pt/1.5 Inter,sans-serif;color:#59635b}
  </style><img class="foto" src="img/portada.jpg" alt="">
  <div class="cuerpo"><h2>Hola, soy Alejandro</h2>
  <p>La fotografía siempre fue mi excusa para viajar. Es mi hobby, sobre todo la de paisaje, y me fue llevando a la ruta, a la montaña y a meterme bien adentro en los lugares del país. Me gusta manejar, parar y quedarme mirando. Es mi manera de conectar con la naturaleza.</p>
  <p>Viajando empecé a querer más libertad, para quedarme en cada lugar el tiempo que hiciera falta. Por eso hice mi propia camper, y después decidí alquilarla. Así nació <b>Terra Campers</b>, un alquiler de casas rodantes.</p>
  <p>Pensando en quienes la iban a alquilar, me di cuenta de que faltaba algo. Muchas veces el problema es no saber a dónde ir, o no conocer el lugar. Por eso armé esta guía, que tiene ${n} lugares de <b>${titulo}</b>. Es parte de un libro con <b>154 lugares de la Argentina</b> que voy a ir publicando de a poco. Si no querés esperar, en la aplicación ya los podés explorar todos, gratis: <a href="https://www.terracampers.com.ar"><b>www.terracampers.com.ar</b></a>. Sirve igual si vas en auto.</p>
  <p>Acá reuní mis consejos, lo que fui aprendiendo en los viajes y mucha información que recopilé, también de lugares que todavía me falta conocer. Por eso es tan importante que <b>la construyamos entre todos</b>. Si conocés un lugar, si algo cambió o si falta un dato, buscalo en la aplicación y dejá tu comentario en su ficha. Cada aporte la hace mejor, y <b>siempre va a ser gratis</b>.</p>
  <p>Las otras partes las voy a ir publicando en los próximos días en <b>Instagram</b>. Seguinos ahí para verlas y contanos a dónde fuiste. Espero que te sirva y que la disfrutes. Gracias, y buen viaje.</p></div>
  <div class="ig"><a href="https://www.instagram.com/terracampers"><img src="marca/logo-verde.png" alt="Terra Campers en Instagram"></a><div><a href="https://www.instagram.com/terracampers"><b>@terracampers</b></a><span>Ahí salen las otras partes de la guía.<br>Para organizar tu viaje en el mapa, gratis: <a href="https://www.terracampers.com.ar" style="font-weight:500">www.terracampers.com.ar</a></span></div></div></section>`;

(async () => {
  const pedidas = process.argv.slice(2);
  const salida = path.resolve(__dirname, '../../guia-app/guias');
  fs.mkdirSync(salida, { recursive: true });
  const b = await chromium.launch();
  const chicas = new Map();
  for (const [id, [titulo, codigos]] of Object.entries(GUIAS).filter(([x]) => !pedidas.length || pedidas.includes(x))) {
    const p = await b.newPage();
    await p.route('**/img/*', async (ruta) => {
      const f = path.join(__dirname, 'img', decodeURIComponent(path.basename(new URL(ruta.request().url()).pathname)));
      if (!fs.existsSync(f)) return ruta.abort();
      if (!chicas.has(f)) chicas.set(f, sharp(f).rotate().resize({ width: f.includes('portada') ? 900 : 560, height: 900, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 62, mozjpeg: true }).toBuffer());
      return ruta.fulfill({ body: await chicas.get(f), contentType: 'image/jpeg' });
    });
    // Se dejan solo la portada, los lugares de esta guía y los créditos que les corresponden.
    await p.route('**/guia-terra-campers.html', (ruta) => ruta.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(__dirname, 'guia-terra-campers.html'), 'utf8').replace(/<img /g, '<img loading="lazy" ').replace('family=Inter:ital,wght@0,400;', 'family=Inter:ital,wght@0,300;0,400;') }));
    await p.goto('file://' + path.join(__dirname, 'guia-terra-campers.html'), { waitUntil: 'domcontentloaded' });
    const n = await p.evaluate(({ titulo: t, codigos: cs, hola, fotos }) => {
      const si = new Set(cs); let q = 0;
      for (const pg of document.querySelectorAll('.page')) {
        const c = pg.querySelector('.head .kick b')?.textContent.trim().replace(' ', '-');
        if (si.has(c)) q++; else if (!pg.matches('.portada,.creditos')) pg.remove();
      }
      document.querySelector('.portada h1').textContent = t;
      document.querySelector('.portada .sub').textContent = 'Terra Campers';
      document.querySelector('.portada-pie').textContent = `${q} lugares · historia, qué hacer y dónde dormir si vas en casa rodante`;
document.querySelectorAll('.creditos .cred li').forEach((li, k) => { if (!fotos[k]) li.remove(); });
      document.querySelector('.portada').insertAdjacentHTML('afterend', hola);
      // El nombre al pie de cada página lleva a Instagram.
      document.querySelectorAll('.foot .brand').forEach((x) => { const a = document.createElement('a'); a.href = 'https://www.instagram.com/terracampers'; a.style.cssText = 'color:inherit;text-decoration:none'; a.append(...x.childNodes); x.append(a); });
      document.title = `${t} · Terra Campers`;
      document.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; });
      return q;
    }, { titulo, codigos, hola: presentacion(titulo, codigos.length), fotos: creditos.map((c) => codigos.some((x) => c.img.startsWith(`${x}-`))) });
    await p.waitForLoadState('networkidle');
    await p.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]));
    const f = path.join(salida, `${id}.pdf`);
    await p.pdf({ path: f, width: '170mm', height: '255mm', printBackground: true });
    console.log(id, n === codigos.length ? 'ok' : `FALTAN ${codigos.length - n}`, n, 'lugares', (fs.statSync(f).size / 1048576).toFixed(1), 'MB');
    await p.close();
    chicas.clear();
  }
  await b.close();
})();
