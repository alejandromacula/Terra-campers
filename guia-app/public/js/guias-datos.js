// Las guías que se bajan. Cada una es un viaje que se puede hacer de corrido: lugares cercanos, en el orden de la ruta.
// Lo usan la app, el servidor y el armado de los PDF (guia-camper-argentina/diseno/armar-guias.cjs).
const rango = (p, a, b) => Array.from({ length: b - a + 1 }, (_, i) => `${p}${String(a + i).padStart(2, '0')}`);
const DORMIR = ['camper', 'Si vas en casa rodante', 'Dónde se puede dormir y dónde cargar nafta'];
const G = (nombre, texto, foto, zona, codigos, trae, muestra, mas = {}) => ({ nombre, texto, foto: `${foto}-principal`, zona, codigos, trae: [...trae, DORMIR], muestra, creditos: '', escapadas: null, ...mas });

// "de" es el nombre dentro de una frase: "tiene 15 lugares de la Ruta 3".
// Foto de la tapa del PDF. Va recortada en vertical, con el título arriba.
export const TAPAS = {
  'siete-lagos': 'AND-12',
  esquel: 'AND-17',
  glaciares: 'AUS-10',
  norte: 'NOR-11',
  pueblos: 'BSA-P02',
  playas: 'BSA-05',
  'sierra-de-la-ventana': 'BSA-12',
  'ruta-3': 'AUS-26',
  iguazu: 'LIT-06',
  mendoza: 'CUY-15',
  'valle-de-la-luna': 'CUY-04',
  cordoba: 'COR-15',
};

export const GUIAS = {
  'siete-lagos': G('Bariloche y los 7 Lagos', 'San Martín de los Andes, Villa Traful, Villa La Angostura, Bariloche y El Bolsón.', 'AND-12', 'patagonia', rango('AND-', 6, 15),
    [['agua', 'Los lagos', 'Dónde parar en cada uno'], ['bota', 'Para caminar', 'Bosques, miradores y cascadas']], ['AND-12', 'AND-09', 'AND-08', 'AND-11']),
  esquel: G('Esquel, Trevelin y Los Alerces', 'La cordillera de Chubut, de El Bolsón a Trevelin.', 'AND-17', 'patagonia', rango('AND-', 14, 19),
    [['arbol', 'Bosques', 'Alerces de hasta 2.600 años'], ['historia', 'Historia', 'La Trochita, los galeses y Butch Cassidy']], ['AND-17', 'AND-18', 'AND-19', 'AND-16']),
  glaciares: G('Glaciar Perito Moreno y Fitz Roy', 'El Calafate, El Chaltén y la Ruta 40 desde la Cueva de las Manos.', 'AUS-10', 'patagonia', ['AUS-01', 'AUS-02', 'AUS-03', 'AUS-04', 'AUS-05', 'AUS-08', 'AUS-06', 'AUS-07', 'AUS-09', 'AUS-10', 'AUS-11'],
    [['bota', 'Para caminar', 'Laguna de los Tres, Laguna Torre y más'], ['pin', 'El camino', 'Ripio, distancias y dónde cargar nafta']], ['AUS-10', 'AUS-06', 'AUS-07', 'AUS-03'], { de: 'El Calafate, El Chaltén y la Ruta 40' }),
  norte: G('Norte Argentino', 'Salta, Jujuy y los Valles Calchaquíes, de Tafí del Valle a Iruya.', 'NOR-11', 'norte', rango('NOR-', 2, 14),
    [['montana', 'La altura', 'A qué altura está cada lugar'], ['casa', 'Los pueblos', 'Cachi, Purmamarca, Tilcara, Iruya']], ['NOR-04', 'NOR-08', 'NOR-11', 'NOR-14'], { de: 'el Norte Argentino' }),
  pueblos: G('Pueblitos de Buenos Aires', '25 pueblitos agrupados por zona, para una escapada de uno a tres días.', 'BSA-P22', 'pueblos', rango('BSA-P', 1, 25),
    [['comer', 'Dónde comer', 'Pulperías, parrillas y bodegones'], ['pin', 'Cómo llegar', 'Rutas, kilómetros y caminos rurales']], ['BSA-P02', 'BSA-P05', 'BSA-P22', 'BSA-P25'], {
      foto: 'BSA-P22-matadero', creditos: 'Foto: Mauricio V. Genta, CC BY-SA 4.0', de: 'la provincia de Buenos Aires',
      escapadas: [['Por la Ruta 8 y la 9', [1, 2, 3, 4]], ['Pueblos de estación', [5, 6, 7, 8]], ['Mercedes y Navarro', [9, 10, 11]], ['Lobos y Cañuelas', [12, 13, 14]], ['Por la Ruta 2', [15, 16, 17]], ['Azul y Las Flores', [18, 19, 20]], ['Epecuén y las sierras', [22, 23, 24, 25]], ['La ruta de Salamone', [21]]],
    }),
  playas: G('Playas de Buenos Aires', 'De los médanos de Pinamar a Necochea, por Villa Gesell y Mar del Plata.', 'BSA-06', 'pueblos', ['BSA-04', 'BSA-05', 'BSA-06', 'BSA-07', 'BSA-08', 'BSA-10'],
    [['agua', 'Las playas', 'Médanos, bosques y faros'], ['pata', 'Qué se ve', 'Lobos marinos, flamencos y venados']], ['BSA-05', 'BSA-06', 'BSA-07', 'BSA-08'], { de: 'la costa de Buenos Aires' }),
  'sierra-de-la-ventana': G('Sierra de la Ventana y Epecuén', 'Las sierras, las ruinas de Epecuén y el final en el mar, en Monte Hermoso.', 'BSA-12', 'pueblos', ['BSA-P22', 'BSA-P23', 'BSA-P24', 'BSA-13', 'BSA-12', 'BSA-P25', 'BSA-11'],
    [['bota', 'Para caminar', 'Las sierras de Ventania'], ['historia', 'Historia', 'Un pueblo bajo el agua y las obras de Salamone']], ['BSA-12', 'BSA-13', 'BSA-P22', 'BSA-11'], { de: 'el sudoeste de Buenos Aires' }),
  'ruta-3': G('Ruta 3 hasta Ushuaia', 'Ballenas, pingüinos y el fin del mundo, desde Las Grutas.', 'AUS-14', 'patagonia', rango('AUS-', 12, 26),
    [['reloj', 'Cuándo ir', 'La época de ballenas, orcas y pingüinos'], ['pin', 'El camino', 'Desvíos, ripio y distancias']], ['AUS-14', 'AUS-16', 'AUS-19', 'AUS-25'], { de: 'la Ruta 3', nota: 'Para llegar a Tierra del Fuego por tierra se cruza por Chile: llevá documento y los papeles del vehículo.' }),
  iguazu: G('Cataratas del Iguazú y el Litoral', 'De Gualeguaychú a Misiones, por El Palmar y los Esteros del Iberá.', 'LIT-06', 'litoral', rango('LIT-', 1, 8),
    [['pata', 'Naturaleza', 'Qué se ve y dónde'], ['historia', 'Historia', 'Las misiones jesuíticas']], ['LIT-06', 'LIT-04', 'LIT-05', 'LIT-07'], { de: 'el Litoral' }),
  mendoza: G('Mendoza, vinos y montañas', 'De las bodegas y el Aconcagua a los volcanes de Malargüe.', 'CUY-13', 'cuyo', ['CUY-14', 'CUY-11', 'CUY-12', 'CUY-13', 'CUY-15', 'CUY-16', 'CUY-17', 'CUY-19', 'CUY-18', 'CUY-20', 'CUY-21'],
    [['copa', 'Bodegas', 'Luján de Cuyo y el Valle de Uco'], ['montana', 'Montañas', 'El Aconcagua, cavernas y volcanes']], ['CUY-13', 'CUY-14', 'CUY-16', 'CUY-21'], { de: 'Mendoza' }),
  'valle-de-la-luna': G('Valle de la Luna y Talampaya', 'San Juan y La Rioja, de Barreal a Laguna Brava.', 'CUY-04', 'cuyo', ['CUY-10', 'CUY-09', 'CUY-08', 'CUY-03', 'CUY-04', 'CUY-05', 'CUY-06'],
    [['historia', 'Historia', 'Dinosaurios y rocas de 230 millones de años'], ['pin', 'El camino', 'Qué se visita con guía y qué por tu cuenta']], ['CUY-03', 'CUY-04', 'CUY-06', 'CUY-09'], { de: 'San Juan y La Rioja' }),
  cordoba: G('Sierras de Córdoba', 'Ongamira, La Cumbrecita, las Altas Cumbres y Mina Clavero.', 'COR-04', 'cordoba', ['COR-02', 'COR-04', 'COR-05', 'COR-08', 'COR-07', 'COR-06', 'COR-09', 'COR-10', 'COR-11', 'COR-12', 'COR-13', 'COR-14', 'COR-15'],
    [['bota', 'Para caminar', 'Cerros, quebradas y ríos'], ['historia', 'Historia', 'Estancias jesuíticas y pueblos serranos']], ['COR-05', 'COR-09', 'COR-11', 'COR-15'], { de: 'las Sierras de Córdoba' }),
};
