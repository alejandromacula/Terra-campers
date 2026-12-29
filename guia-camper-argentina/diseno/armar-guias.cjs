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
  .hola .foto{position:absolute;left:0;top:0;width:100%;height:92mm;object-fit:cover;object-position:50% 88%}
  .hola .cuerpo{position:absolute;left:16mm;right:16mm;top:101mm;color:#1b211d;font:400 11pt/1.55 Inter,sans-serif}
  .hola h2{font:700 25pt/1.08 Montserrat,sans-serif;color:#052e13;margin:0 0 5mm;letter-spacing:-.02em}
  .hola p{margin:0 0 3.4mm}.hola .firma{font-weight:600;color:#052e13}
  .hola .ig{position:absolute;left:16mm;right:16mm;bottom:14mm;display:flex;align-items:center;gap:7mm;border-top:.3mm solid #dfe4dd;padding-top:6mm}
  .hola .ig img{height:19mm;width:auto}.hola .ig b{display:block;font:700 14pt/1.2 Montserrat,sans-serif;color:#052e13}
  .hola .ig a{color:#052e13;text-decoration:none}.hola .ig span{font:400 10pt/1.4 Inter,sans-serif;color:#59635b}
  </style><img class="foto" src="img/portada.jpg" alt="">
  <div class="cuerpo"><h2>Hola, soy Alejandro</h2>
  <p>Armé Terra Campers porque me gusta viajar en camioneta: parar donde dan ganas, dormir cerca de la montaña y volver con ganas de seguir.</p>
  <p>Esta guía reúne ${n} lugares de <b>${titulo}</b>, con su historia, qué hacer y cómo llegar. Sirve si vas en casa rodante, en auto o como puedas. Algunos lugares los recorrí y otros los tengo pendientes, igual que vos.</p>
  <p><b>Es gratis y es para todos.</b> No ganamos plata con ella. La hicimos para compartir lo que fuimos juntando y para que conozcas Terra Campers. Pasásela a quien viaje con vos.</p>
  <p>Si te sirve, seguinos en Instagram: ahí avisamos cuando sale la próxima. Y si encontrás algo para corregir, escribinos, así la mejoramos entre todos.</p>
  <p class="firma">Buen viaje.</p></div>
  <div class="ig"><img src="marca/logo-verde.png" alt="Terra Campers"><div><a href="https://www.instagram.com/terracampers"><b>@terracampers</b></a><span>Seguinos para enterarte de las próximas guías.<br>Para organizar tu viaje en el mapa, gratis: <a href="https://www.terracampers.com.ar">terracampers.com.ar</a></span></div></div></section>`;

(async () => {
  const pedidas = process.argv.slice(2);
  const salida = path.resolve(__dirname, '../../guia-app/guias');
  fs.mkdirSync(salida, { recursive: true });
  const b = await chromium.launch();
  const chicas = new Map();
  await Promise.all(Object.entries(GUIAS).filter(([id]) => !pedidas.length || pedidas.includes(id)).map(async ([id, [titulo, codigos]]) => {
    const p = await b.newPage();
    await p.route('**/img/*', async (ruta) => {
      const f = path.join(__dirname, 'img', decodeURIComponent(path.basename(new URL(ruta.request().url()).pathname)));
      if (!fs.existsSync(f)) return ruta.abort();
      if (!chicas.has(f)) chicas.set(f, sharp(f).rotate().resize({ width: f.includes('portada') ? 900 : 560, height: 900, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 62, mozjpeg: true }).toBuffer());
      return ruta.fulfill({ body: await chicas.get(f), contentType: 'image/jpeg' });
    });
    // Se dejan solo la portada, los lugares de esta guía y los créditos que les corresponden.
    await p.route('**/guia-terra-campers.html', (ruta) => ruta.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(__dirname, 'guia-terra-campers.html'), 'utf8').replace(/<img /g, '<img loading="lazy" ') }));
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
  }));
  await b.close();
})();
