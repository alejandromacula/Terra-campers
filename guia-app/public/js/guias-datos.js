// Las guías que se bajan. Cada una es un viaje que se puede hacer de corrido: lugares cercanos, en el orden de la ruta.
// Lo usan la app, el servidor y el armado de los PDF (guia-camper-argentina/diseno/armar-guias.cjs).
const rango = (p, a, b) => Array.from({ length: b - a + 1 }, (_, i) => `${p}${String(a + i).padStart(2, '0')}`);
const DORMIR = ['camper', 'Si vas en casa rodante', 'Dónde se puede dormir y dónde cargar nafta'];
const G = (nombre, texto, foto, zona, codigos, trae, muestra, mas = {}) => ({ nombre, texto, foto: `${foto}-principal`, zona, codigos, trae: [...trae, DORMIR], muestra, creditos: '', escapadas: null, ...mas });

export const GUIAS = {
  lagos: G('Bariloche, Siete Lagos y El Bolsón', 'De Junín de los Andes a Lago Puelo, por la Ruta 40.', 'AND-12', 'patagonia', rango('AND-', 6, 15),
    [['agua', 'Los lagos', 'Dónde parar en cada uno'], ['bota', 'Para caminar', 'Bosques, miradores y cascadas']], ['AND-08', 'AND-09', 'AND-12', 'AND-14']),
  'calafate-chalten': G('El Calafate y El Chaltén', 'El glaciar Perito Moreno, el Fitz Roy y Lago del Desierto.', 'AUS-06', 'patagonia', ['AUS-09', 'AUS-10', 'AUS-11', 'AUS-06', 'AUS-07', 'AUS-08'],
    [['bota', 'Para caminar', 'Laguna de los Tres, Laguna Torre y más'], ['camara', 'Para la foto', 'A qué hora y desde dónde']], ['AUS-09', 'AUS-10', 'AUS-06', 'AUS-08']),
  norte: G('Salta y Jujuy', 'De Tafí del Valle a Iruya, por los Valles Calchaquíes y la Quebrada.', 'NOR-11', 'norte', rango('NOR-', 2, 14),
    [['montana', 'La altura', 'A qué altura está cada lugar'], ['casa', 'Los pueblos', 'Cachi, Purmamarca, Tilcara, Iruya']], ['NOR-04', 'NOR-08', 'NOR-11', 'NOR-14']),
  pueblos: G('Pueblos de Buenos Aires', 'Todos los pueblitos, agrupados en escapadas de uno a tres días.', 'BSA-P22', 'pueblos', rango('BSA-P', 1, 25),
    [['comer', 'Dónde comer', 'Pulperías, parrillas y bodegones'], ['pin', 'Cómo llegar', 'Rutas, kilómetros y caminos rurales']], ['BSA-P02', 'BSA-P05', 'BSA-P22', 'BSA-P25'], {
      foto: 'BSA-P22-matadero', creditos: 'Foto: Mauricio V. Genta, CC BY-SA 4.0',
      escapadas: [['Por la Ruta 8 y la 9', [1, 2, 3, 4]], ['Pueblos de estación', [5, 6, 7, 8]], ['Mercedes y Navarro', [9, 10, 11]], ['Lobos y Cañuelas', [12, 13, 14]], ['Por la Ruta 2', [15, 16, 17]], ['Azul y Las Flores', [18, 19, 20]], ['Epecuén y las sierras', [22, 23, 24, 25]], ['La ruta de Salamone', [21]]],
    }),
  comarca: G('El Bolsón, Esquel y Los Alerces', 'De El Bolsón a Trevelin, por la cordillera de Chubut.', 'AND-17', 'patagonia', rango('AND-', 14, 19),
    [['arbol', 'Bosques', 'Alerces de hasta 2.600 años'], ['bota', 'Para caminar', 'Cajón del Azul, Lago Puelo y cascadas']], ['AND-14', 'AND-15', 'AND-17', 'AND-19']),
  'cueva-de-las-manos': G('Cueva de las Manos y la Ruta 40', 'De Los Antiguos al Parque Nacional Perito Moreno.', 'AUS-03', 'patagonia', rango('AUS-', 1, 5),
    [['pin', 'El camino', 'Ripio, distancias y dónde cargar nafta'], ['historia', 'Historia', 'Pinturas de hace unos 9.300 años']], ['AUS-01', 'AUS-02', 'AUS-03', 'AUS-05'], { creditos: 'Foto: Servalenthusiast, CC BY-SA 4.0' }),
  valdes: G('Península Valdés y Punta Tombo', 'Puerto Madryn, ballenas, pingüinos y la costa de Chubut.', 'AUS-14', 'patagonia', rango('AUS-', 13, 17),
    [['reloj', 'Cuándo ir', 'La época de ballenas, orcas y pingüinos'], ['pin', 'El camino', 'Desvíos, ripio y distancias']], ['AUS-13', 'AUS-14', 'AUS-15', 'AUS-16']),
  'tierra-del-fuego': G('Tierra del Fuego', 'Tolhuin, Ushuaia y el final de la Ruta 3.', 'AUS-25', 'patagonia', rango('AUS-', 22, 26),
    [['bota', 'Para caminar', 'El parque nacional y los lagos'], ['pata', 'Qué se ve', 'Castores, pingüinos y aves del canal']], ['AUS-22', 'AUS-23', 'AUS-25', 'AUS-26']),
  misiones: G('Iberá, Iguazú y los saltos', 'De los esteros a las cataratas, y la vuelta por el Moconá.', 'LIT-06', 'litoral', rango('LIT-', 4, 8),
    [['pata', 'Naturaleza', 'Qué se ve y dónde'], ['historia', 'Historia', 'Las misiones jesuíticas']], ['LIT-04', 'LIT-05', 'LIT-06', 'LIT-07']),
  mendoza: G('Mendoza, alta montaña y bodegas', 'La ciudad, Uspallata, el Aconcagua y el Valle de Uco.', 'CUY-13', 'cuyo', ['CUY-14', 'CUY-11', 'CUY-12', 'CUY-13', 'CUY-15'],
    [['copa', 'Bodegas', 'Luján de Cuyo y el Valle de Uco'], ['montana', 'Alta montaña', 'Uspallata, Puente del Inca y el Aconcagua']], ['CUY-14', 'CUY-11', 'CUY-13', 'CUY-15']),
  malargue: G('San Rafael y Malargüe', 'El Cañón del Atuel, cavernas y volcanes del sur de Mendoza.', 'CUY-21', 'cuyo', rango('CUY-', 16, 21),
    [['montana', 'Volcanes', 'La Payunia y Pincheira'], ['agua', 'Ríos y lagunas', 'El Atuel y Llancanelo']], ['CUY-16', 'CUY-17', 'CUY-20', 'CUY-21']),
  talampaya: G('Valle de la Luna y Talampaya', 'Ischigualasto, Talampaya, la Cuesta de Miranda y Laguna Brava.', 'CUY-04', 'cuyo', rango('CUY-', 3, 6),
    [['historia', 'Historia', 'Dinosaurios y rocas de 230 millones de años'], ['pin', 'El camino', 'Qué se visita con guía y qué por tu cuenta']], ['CUY-03', 'CUY-04', 'CUY-05', 'CUY-06']),
  cordoba: G('Sierras de Córdoba', 'De Jesús María a Mina Clavero, por Punilla y Calamuchita.', 'COR-04', 'cordoba', ['COR-02', 'COR-04', 'COR-05', 'COR-08', 'COR-07', 'COR-06', 'COR-09', 'COR-10', 'COR-11', 'COR-12', 'COR-13', 'COR-14', 'COR-15'],
    [['bota', 'Para caminar', 'Cerros, quebradas y ríos'], ['historia', 'Historia', 'Estancias jesuíticas y pueblos serranos']], ['COR-05', 'COR-09', 'COR-11', 'COR-15']),
};
