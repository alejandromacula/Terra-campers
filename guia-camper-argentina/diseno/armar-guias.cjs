// Arma un PDF por guía para las landings de la app (guia-app/guias/<id>.pdf) a partir de guia-terra-campers.html.
// Qué lleva cada una: guia-app/public/js/guias-datos.js. Uso: node armar-guias.cjs [id ...]   Necesita playwright; las fotos se achican con el sharp de guia-app.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const sharp = require('../../guia-app/node_modules/sharp');

const creditos = JSON.parse(fs.readFileSync(path.join(__dirname, 'creditos.json'), 'utf8'));
// Primera página de todas las guías: quién la hace y por qué es gratis. Es el lugar para cambiar el texto.
const presentacion = (de, n) => `<section class="page interior hola"><style>
  .hola{display:flex;flex-direction:column}
  .hola .cuerpo{position:absolute;left:24mm;right:24mm;top:21mm;color:#2a312c;font:300 9.4pt/1.7 Inter,sans-serif}
  .hola h2{font:600 18pt/1.2 Montserrat,sans-serif;color:#052e13;margin:0 0 8mm;letter-spacing:-.02em}
  .hola p{margin:0 0 4.6mm;text-wrap:pretty}.hola p b{font-weight:500}
  .hola .ig{position:absolute;left:24mm;right:24mm;bottom:13mm;display:flex;align-items:center;gap:8mm;white-space:nowrap;border-top:.25mm solid #d8d5c9;padding-top:6mm}
  .hola .ig img{height:14mm;width:auto}.hola .ig a{color:#052e13;text-decoration:none}.hola p a{color:#052e13}
  .hola .ig span{display:block;font:300 8.6pt/1.5 Inter,sans-serif;color:#59635b}.hola .ig b{display:block;font:500 10.4pt/1.35 Inter,sans-serif}
  </style>
  <div class="cuerpo"><h2>Hola, soy Alejandro</h2>
  <p>La fotografía siempre fue mi excusa para viajar. Es mi hobby, sobre todo la de paisaje, y me fue llevando a la ruta, a la montaña y a meterme bien adentro en los lugares del país. Me gusta manejar, parar y quedarme mirando. Es mi manera de conectar con la naturaleza.</p>
  <p>Viajando empecé a querer más libertad, para quedarme en cada lugar el tiempo que hiciera falta. Por eso hice mi propia camper, y después decidí alquilarla. Así nació <b>Terra Campers</b>, un alquiler de casas rodantes.</p>
  <p>Pensando en quienes la iban a alquilar, me di cuenta de que faltaba algo. Muchas veces el problema es no saber a dónde ir, o no conocer el lugar. Por eso armé esta guía, que tiene ${n} lugares ${de.startsWith('el ') ? `del <b>${de.slice(3)}` : `de <b>${de}`}</b>. Es parte de un libro con <b>154 lugares de la Argentina</b> que voy a ir publicando de a poco. Si no querés esperar, en la aplicación ya los podés explorar todos, gratis: <a href="https://www.terracampers.com.ar"><b>www.terracampers.com.ar</b></a>. Sirve igual si vas en auto.</p>
  <p>Acá reuní mis consejos, lo que fui aprendiendo en los viajes y mucha información que recopilé, también de lugares que todavía me falta conocer. Por eso es tan importante que <b>la construyamos entre todos</b>. Si conocés un lugar, si algo cambió o si falta un dato, buscalo en la aplicación y dejá tu comentario en su ficha. Cada aporte la hace mejor, y <b>siempre va a ser gratis</b>.</p>
  <p>Las otras partes las voy a ir publicando en los próximos días en <b>Instagram</b>. Seguinos ahí para verlas y contanos a dónde fuiste. Espero que te sirva y que la disfrutes.</p>
  <p>Gracias, y buen viaje.</p></div>
  <div class="ig"><a href="https://www.instagram.com/terra_campers"><img src="marca/logo-verde.png" alt="Terra Campers en Instagram"></a>
  <a href="https://www.instagram.com/terra_campers"><span>Seguinos en Instagram</span><b>@Terra_Campers</b></a>
  <a href="https://www.terracampers.com.ar"><span>Organizá tu viaje o reservá</span><b>www.terracampers.com.ar</b></a></div></section>`;

// Segunda página: el recorrido completo, con mapa, orden, kilómetros y tiempo de cada parada.
const DATOS = path.join(__dirname, 'datos');
const LUGARES = Object.fromEntries(fs.readdirSync(DATOS).filter((f) => f.endsWith('.json')).flatMap((f) => JSON.parse(fs.readFileSync(path.join(DATOS, f), 'utf8'))).map((L) => [L.codigo, L]));
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tiempoDe = (L) => (L.datos.find(([k]) => /tiempo/i.test(k))?.[1] || '').replace(/~/g, '');
const nKm = (k) => (k < 100 ? Math.round(k) : Math.round(k / 5) * 5).toLocaleString('es-AR');

function mapaRecorrido(D, g, W, H) {
  const my = (la) => (Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360)) * 180) / Math.PI;
  const c = g.codigos.map((x) => D.coord[x]);
  const tramos = g.escapadas ? [] : g.codigos.slice(1).map((x, i) => D.ruta(g.codigos[i], x));
  const todos = [...c, ...tramos.flatMap((t) => t.puntos)];
  const X = todos.map((p) => p[1]); const Y = todos.map((p) => my(p[0]));
  const [x0, x1, y0, y1] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)];
  const e = Math.min((W - 26) / Math.max(x1 - x0, 0.3), (H - 22) / Math.max(y1 - y0, 0.3));
  const P = ([la, lo]) => [(W / 2 + (lo - (x0 + x1) / 2) * e).toFixed(2), (H / 2 - (my(la) - (y0 + y1) / 2) * e).toFixed(2)];
  const cerca = (l) => l.some((p) => { const [x, y] = P(p).map(Number); return x > -W && x < 2 * W && y > -H && y < 2 * H; });
  const forma = (l, cierra) => l.filter(cerca).map((q) => `M${q.map((p) => P(p).join(' ')).join('L')}${cierra ? 'Z' : ''}`).join('');
  const lin = (l) => l.map((x) => D.leerLinea(x, 1e3));
  // Cada lugar va con un punto en su posición real. Los números que se pisan se corren y quedan unidos al punto con una línea.
  const real = c.map((p) => P(p).map(Number));
  const L = 'ABCDEFGH';
  const marcas = g.escapadas
    ? g.escapadas.map(([, l], k) => { const q = l.map((n) => real[n - 1]); return { t: L[k], o: q.reduce((a, b) => [a[0] + b[0] / q.length, a[1] + b[1] / q.length], [0, 0]) }; })
    : real.map((o, k) => ({ t: String(k + 1), o }));
  const [R, SEP] = [2.5, 5.4];
  const pts = marcas.map((m) => [...m.o]);
  const puntos = g.escapadas ? real : [];
  for (let v = 0; v < 400; v++) {
    for (let a = 0; a < pts.length; a++) {
      if (v < 300) { pts[a][0] += (marcas[a].o[0] - pts[a][0]) * 0.03; pts[a][1] += (marcas[a].o[1] - pts[a][1]) * 0.03; }
      const aparta = (q, min, parte) => { const dx = pts[a][0] - q[0]; const dy = pts[a][1] - q[1]; const d = Math.hypot(dx, dy); if (d >= min) return; const [ux, uy] = d < 0.05 ? [Math.cos(a), Math.sin(a)] : [dx / d, dy / d]; pts[a][0] += ux * (min - d) * parte; pts[a][1] += uy * (min - d) * parte; if (parte < 1) { q[0] -= ux * (min - d) * parte; q[1] -= uy * (min - d) * parte; } };
      for (let b = a + 1; b < pts.length; b++) aparta(pts[b], SEP, 0.5);
      for (const q of puntos) aparta([...q], R + 1, 1);
      pts[a][0] = Math.min(W - 4, Math.max(4, pts[a][0])); pts[a][1] = Math.min(H - 4, Math.max(4, pts[a][1]));
    }
  }
  const grupos = g.escapadas ? g.escapadas.map(([, l]) => l.map((n) => real[n - 1])) : [];
  const guiaLinea = (o, p) => (Math.hypot(o[0] - p[0], o[1] - p[1]) > 1.2 ? `<path d="M${o[0]} ${o[1]}L${p[0]} ${p[1]}" stroke="#1a0b03" stroke-width=".25"/>` : '');
  return `<svg viewBox="0 0 ${W} ${H}" style="width:${W}mm;height:${H}mm;display:block"><rect width="${W}" height="${H}" fill="#d3e4e8"/>
    <path d="${forma(D.base.vecinos, 1)}" fill="#ebe8de"/><path d="${forma(D.base.provincias, 1)}" fill="#fbf9f3" stroke="#cfcabb" stroke-width=".18" stroke-dasharray="1.2 .7"/>
    <path d="${forma(lin(D.base.detalle.lagos), 1)}" fill="#bcd8e0"/><path d="${forma(lin(D.base.detalle.rios))}" fill="none" stroke="#bcd8e0" stroke-width=".35"/>
    <path d="${forma(lin(D.base.detalle.rutas))}" fill="none" stroke="#d6d0c0" stroke-width=".4"/>
    ${tramos.map((t) => `<path d="M${t.puntos.map((p) => P(p).join(' ')).join('L')}" fill="none" stroke="#fff" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>`).join('')}
    ${tramos.map((t) => `<path d="M${t.puntos.map((p) => P(p).join(' ')).join('L')}" fill="none" stroke="#1f6b3a" stroke-width=".8" stroke-linejoin="round" stroke-linecap="round"/>`).join('')}
    ${grupos.map((q) => `<path d="M${q.map((p) => p.join(' ')).join('L')}" fill="none" stroke="#1f6b3a" stroke-width=".45" stroke-linejoin="round" opacity=".75"/>`).join('')}
    ${pts.map((p, i) => guiaLinea(marcas[i].o, p)).join('')}
    ${real.map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".85" fill="#1f6b3a" stroke="#fff" stroke-width=".3"/>`).join('')}
    ${pts.map(([x, y], i) => `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${R}" fill="#f0702a" stroke="#fff" stroke-width=".45"/><text x="${x.toFixed(2)}" y="${(y + 0.95).toFixed(2)}" text-anchor="middle" font-family="Inter" font-size="2.7" font-weight="600" fill="#1a0b03">${marcas[i].t}</text>`).join('')}</svg>`;
}

function recorrido(D, g) {
  const kms = g.escapadas ? [] : g.codigos.slice(1).map((x, i) => D.ruta(g.codigos[i], x).km);
  const total = kms.reduce((a, b) => a + b, 0);
  const fila = (cod, sub, nombre) => `<li>${g.escapadas ? '' : `<i>${g.codigos.indexOf(cod) + 1}</i>`}<div><b>${esc(nombre || LUGARES[cod].titulo)}</b><span>${sub}</span></div></li>`;
  const lista = g.escapadas
    ? g.escapadas.map(([t, l], k) => `<div class="esc"><h3><i>${'ABCDEFGH'[k]}</i>${esc(t)}</h3><ol>${l.map((n) => { const c = g.codigos[n - 1]; const L = LUGARES[c]; const [k, v] = L.datos.find(([x]) => /^Desde/i.test(x)) || ['', '']; const km = v.replace(/~/g, '').split(' · ')[0]; return fila(c, esc(!v ? tiempoDe(L) : /CABA|Buenos Aires/i.test(k) ? km : `${km} ${k.toLowerCase().replace(/(^|\s)(?!desde|de |la |el )\S/g, (m) => m.toUpperCase())}`), L.titulo.split(/,| y /)[0]); }).join('')}</ol></div>`).join('')
    : `<ol>${g.codigos.map((c, i) => fila(c, [tiempoDe(LUGARES[c]), i ? (kms[i - 1] < 2 ? `en el mismo pueblo que el ${i}` : `a ${nKm(kms[i - 1])} km del ${i}`) : ''].filter(Boolean).map(esc).join(' · ').replace(/^[ae]/, (m) => m.toUpperCase()))).join('')}</ol>`;
  return `<section class="page interior reco"><style>
  .reco h2{font:600 22pt/1.1 Montserrat,sans-serif;color:#052e13;margin:0;letter-spacing:-.02em}.reco .cuerpo{position:absolute;left:16mm;right:16mm;top:16mm}
  .reco .baj{font:300 9.6pt/1.55 Inter,sans-serif;color:#2a312c;margin:2.5mm 0 5mm}.reco .mapa{border-radius:3mm;overflow:hidden;border:.2mm solid #d8d5c9}
  .reco .lista.tres{column-count:3;column-gap:6mm}.reco ol{list-style:none;margin:0;padding:0}.reco .lista{margin-top:6mm;column-count:2;column-gap:9mm}.reco li{display:flex;gap:3mm;align-items:flex-start;padding:0 0 3.1mm;break-inside:avoid}
  .reco li i{flex:none;width:5.6mm;height:5.6mm;border-radius:50%;background:#f0702a;color:#1a0b03;font:600 7.4pt/5.6mm Inter,sans-serif;text-align:center;font-style:normal}
  .reco li b{display:block;font:500 9.4pt/1.3 Inter,sans-serif;color:#1b211d}.reco li span{font:300 8.2pt/1.4 Inter,sans-serif;color:#59635b}
  .reco .esc{break-inside:avoid;padding-bottom:2mm}.reco .esc h3{font:600 8.6pt/1.3 Montserrat,sans-serif;color:#1f6b3a;margin:0 0 1.8mm}.reco .esc h3 i{display:inline-block;width:4.8mm;height:4.8mm;border-radius:50%;background:#f0702a;color:#1a0b03;font:600 7pt/4.8mm Inter,sans-serif;text-align:center;margin-right:1.8mm}.reco .esc li{padding:0 0 1.5mm 6.6mm}.reco .esc li b{font-size:8.6pt}.reco .esc li span{font-size:7.6pt}
  </style><div class="cuerpo"><h2>Qué lugares hay</h2>
  <p class="baj">${g.escapadas ? 'Están agrupados por zona, para que elijas los que te queden mejor. Los kilómetros son desde la ciudad de Buenos Aires, salvo donde dice otra cosa.' : `${esc(g.texto)} De punta a punta son unos ${nKm(total)} km por ruta. No hace falta hacerlo entero: elegí los que más te gusten.${g.nota ? ` ${esc(g.nota)}` : ''}`}</p>
  <div class="mapa">${mapaRecorrido(D, g, 138, g.escapadas ? 70 : g.codigos.length > 13 ? 82 : 100)}</div><div class="lista${g.escapadas ? ' tres' : ''}">${lista}</div></div>
  <footer class="foot"><span class="brand"><b>Terra</b> <i>Campers</i></span><span class="folio">Km aproximados · Datos de 2026 · Mapa: IGN y Natural Earth</span></footer></section>`;
}

// Velo parejo sobre toda la foto de tapa, apenas más fuerte donde van el título y el pie.
const VELO = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="683" height="1024"><defs><linearGradient id="v" x1="0" y1="0" x2="0" y2="1">${[[0, '#080e12', 0.5], [0.3, '#080e12', 0.44], [0.65, '#080e12', 0.26], [0.85, '#080e12', 0.34], [1, '#080e12', 0.6]].map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient></defs><rect width="683" height="1024" fill="url(#v)"/></svg>`);

(async () => {
  const D = await import('../../guia-app/scripts/distancias.mjs');
  const { GUIAS, TAPAS } = await import('../../guia-app/public/js/guias-datos.js');
  const pedidas = process.argv.slice(2);
  const salida = path.resolve(__dirname, '../../guia-app/guias');
  fs.mkdirSync(salida, { recursive: true });
  const b = await chromium.launch();
  const chicas = new Map();
  for (const [id, g] of Object.entries(GUIAS).filter(([x]) => !pedidas.length || pedidas.includes(x))) {
    const { nombre: titulo, codigos } = g;
    const p = await b.newPage();
    await p.route('**/img/*', async (ruta) => {
      const f = path.join(__dirname, 'img', decodeURIComponent(path.basename(new URL(ruta.request().url()).pathname)));
      if (!fs.existsSync(f)) return ruta.abort();
      // La tapa ocupa toda la hoja: va recortada en vertical y sin achicar.
      if (ruta.request().url().includes('?tapa')) return ruta.fulfill({ body: await sharp(f).resize({ width: 683, height: 1024, fit: 'cover', position: f.includes('LIT-06') ? 'left' : 'centre' }).composite([{ input: VELO }]).jpeg({ quality: 82, mozjpeg: true }).toBuffer(), contentType: 'image/jpeg' });
      if (!chicas.has(f)) chicas.set(f, sharp(f).rotate().resize({ width: f.includes('portada') ? 900 : 560, height: 900, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 62, mozjpeg: true }).toBuffer());
      return ruta.fulfill({ body: await chicas.get(f), contentType: 'image/jpeg' });
    });
    // Se dejan solo la portada, los lugares de esta guía y los créditos que les corresponden.
    await p.route('**/guia-terra-campers.html', (ruta) => ruta.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(__dirname, 'guia-terra-campers.html'), 'utf8').replace(/<img /g, '<img loading="lazy" ').replace('family=Inter:ital,wght@0,400;', 'family=Inter:ital,wght@0,300;0,400;') }));
    await p.goto('file://' + path.join(__dirname, 'guia-terra-campers.html'), { waitUntil: 'domcontentloaded' });
    const n = await p.evaluate(({ titulo: t, tapa, codigos: cs, hola, fotos }) => {
      const si = new Set(cs); let q = 0;
      for (const pg of document.querySelectorAll('.page')) {
        const c = pg.querySelector('.head .kick b')?.textContent.trim().replace(' ', '-');
        if (si.has(c)) q++; else if (!pg.matches('.portada,.creditos')) pg.remove();
      }
      // Las páginas van en el orden del viaje, no en el del libro.
      const cred = document.querySelector('.creditos');
      const pags = Object.fromEntries([...document.querySelectorAll('.page')].map((x) => [x.querySelector('.head .kick b')?.textContent.trim().replace(' ', '-'), x]));
      cs.forEach((c) => cred.before(pags[c]));
      const h1 = document.querySelector('.portada h1'); h1.style.textWrap = 'balance'; h1.textContent = t.replace('7 Lagos', '7\u00a0Lagos').replace('Fitz Roy', 'Fitz\u00a0Roy').replace('Los Alerces', 'Los\u00a0Alerces').replace('El Bolsón', 'El\u00a0Bolsón').replace('Perito Moreno', 'Perito\u00a0Moreno').replace(' y ', ' y\u00a0'); h1.insertAdjacentHTML('afterbegin', '<span style="display:block;font-weight:500;font-size:.52em;line-height:1.3;margin-bottom:2.5mm;text-transform:none;letter-spacing:0">Guía de viaje:</span>');
      document.querySelector('.portada .sub').remove(); document.querySelector('.portada-text .rule')?.remove();
      const tp = document.querySelector('.portada .hero-full'); tp.innerHTML = ''; tp.style.cssText = `background:url("img/${tapa}-principal.jpg?tapa") center/cover`;
      document.querySelector('.portada-shade').remove(); // el oscurecido ya viene en la foto: en el iPhone las sombras y transparencias del PDF se ven como recuadros
      document.querySelector('.portada-top').style.top = '12mm'; document.querySelector('.portada .logo').style.width = '46mm'; document.querySelector('.portada-text').style.top = '47mm';
      const nota = document.createElement('p'); nota.className = 'credit-ia'; nota.style.cssText = 'font-size:8pt;line-height:11.5pt';
      nota.textContent = 'Datos relevados en 2026: confirmá horarios y estado de los caminos antes de viajar.';
      document.querySelector('.creditos').append(nota);
      if (!fotos.some(Boolean)) document.querySelector('.creditos').remove(); // sin fotos de otros autores no hay nada que acreditar
      document.querySelector('.portada-pie').textContent = `${q} lugares · historia, qué hacer y dónde dormir si vas en casa rodante`;
document.querySelectorAll('.creditos .cred li').forEach((li, k) => { if (!fotos[k]) li.remove(); });
      document.querySelector('.portada').insertAdjacentHTML('afterend', hola);
      // El nombre al pie de cada página lleva a Instagram.
      document.querySelectorAll('.foot .brand').forEach((x) => { const a = document.createElement('a'); a.href = 'https://www.instagram.com/terra_campers'; a.style.cssText = 'color:inherit;text-decoration:none'; a.append(...x.childNodes); x.append(a); });
      document.title = `${t} · Terra Campers`;
      document.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; });
      return q;
    }, { titulo, tapa: TAPAS[id], codigos, hola: presentacion(g.de || titulo, codigos.length) + recorrido(D, g), fotos: creditos.map((c) => codigos.some((x) => c.img.startsWith(`${x}-`))) });
    // Las tarjetas cuya foto todavía no existe (hoy, solo AUS-22-balsa) no van al PDF.
    const nombres = fs.readdirSync(path.join(__dirname, 'img'));
    const quitadas = await p.evaluate((hay) => [...document.querySelectorAll('.fila .card')].filter((c) => { const m = c.innerHTML.match(/img\/([\w-]+\.jpg)/); if (!m || hay.includes(m[1])) return false; const f = c.closest('.fila'); c.remove(); if (f.querySelectorAll('.card').length === 2) f.classList.add('n2'); return true; }).length, nombres);
    if (quitadas) console.log(`  ${id}: ${quitadas} tarjeta sin foto, no se incluyó`);
    // Se espera foto por foto: las de fondo no avisan cuando terminan y una guía puede salir sin ellas.
    const { fotos: nf, faltan } = await p.evaluate(async () => {
      const urls = new Set([...document.images].map((i) => i.src));
      for (const e of document.querySelectorAll('.page *')) { const m = getComputedStyle(e).backgroundImage.match(/url\("([^"]+)"\)/); if (m) urls.add(m[1]); }
      const faltan = [];
      window.fotosCargadas = await Promise.all([...urls].map((u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { faltan.push(u.slice(-60)); ok(); }; i.src = u; })));
      for (const f of ['300 10pt Inter', '400 10pt Inter', '600 10pt Montserrat']) if (!(await document.fonts.load(f)).length) faltan.push(`letra ${f}`);
      return { fotos: urls.size, faltan };
    });
    if (faltan.length) throw new Error(`${id}: no cargó ${faltan.join(', ')}`);
    await p.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]));
    // Si el texto queda pegado al pie, el contenido sube un poco sobre la foto hasta dejar 4,5 mm libres.
    const justas = await p.evaluate(() => {
      const mm = document.querySelector('.page').getBoundingClientRect().width / 170; const mal = [];
      for (const pg of document.querySelectorAll('.page')) {
        const cab = pg.querySelector('.head'); if (!cab) continue;
        const libre = () => (pg.querySelector('.foot').getBoundingClientRect().top - Math.max(...[...pg.querySelectorAll('.cierre *')].map((e) => e.getBoundingClientRect().bottom))) / mm;
        const falta = 4.5 - libre();
        if (falta > 0) cab.style.marginTop = `${48 - falta}mm`;
        if (libre() < 4) mal.push(pg.querySelector('.kick b').textContent);
        const t = pg.querySelector('.tab').getBoundingClientRect(); const x = pg.querySelector('.tab span').getBoundingClientRect();
        if (x.top < t.top + mm || x.bottom > t.bottom - mm) mal.push(`etiqueta ${pg.querySelector('.kick b').textContent}`);
      }
      const hola = document.querySelector('.hola');
      if (hola.querySelector('.ig').getBoundingClientRect().top - hola.querySelector('.cuerpo').getBoundingClientRect().bottom < 9 * mm) mal.push('la carta queda pegada al pie');
      const rc = document.querySelector('.reco'); const lim = rc.querySelector('.foot').getBoundingClientRect();
      if ([...rc.querySelectorAll('.lista li')].some((e) => { const q = e.getBoundingClientRect(); return q.right > lim.right + 1 || q.bottom > lim.top; })) mal.push('la lista del recorrido no entra');
      return mal;
    });
    if (justas.length) console.log('  REVISAR:', justas.join(', '));
    const f = path.join(salida, `${id}.pdf`);
    await p.pdf({ path: f, width: '170mm', height: '255mm', printBackground: true });
    console.log(id, n === codigos.length ? 'ok' : `FALTAN ${codigos.length - n}`, n, 'lugares', (fs.statSync(f).size / 1048576).toFixed(1), 'MB');
    await p.close();
    chicas.clear();
  }
  await b.close();
  process.exit();
})();
