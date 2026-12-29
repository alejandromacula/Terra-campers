// Íconos de trazo (mismo dibujo que la guía impresa y el diseño de la app).
const svg = (cuerpo, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${cuerpo}</svg>`;

export const ico = {
  camara: svg('<path d="M4 8h3l1.500-2.500h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>'),
  fiesta: svg('<path d="m5 20 4-11 6 6zM14 5c1 1 1 2 0 3M18 9c1-1 2-1 3 0M17 4l1-1"/>'),
  historia: svg('<path d="M4 9h16M5 20h14M6.500 9v11M17.500 9v11M12 9v11M12 3 4 9h16z"/>'),
  pata: svg('<circle cx="7" cy="10" r="1.700"/><circle cx="12" cy="7.500" r="1.700"/><circle cx="17" cy="10" r="1.700"/><path d="M12 12c-3 0-5 3-5 5s2 2.500 5 2.500 5-.500 5-2.500-2-5-5-5z"/>'),
  bota: svg('<path d="M7 4v9l-1 4h13c0-3-4-3-5.500-5V4zM6 20h13"/>'),
  dado: svg('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.500 8.500h.010M15.500 8.500h.010M12 12h.010M8.500 15.500h.010M15.500 15.500h.010" stroke-width="2.400"/>'),
  casa: svg('<path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>'),
  montana: svg('<path d="M2.5 19 9 7l4 7 2.500-4 6 9z"/><path d="m7 10.700 2 1.300 1.700-1.500"/>'),
  sol: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400"/>'),
  agua: svg('<path d="M12 3.500s6 6.500 6 10.800a6 6 0 0 1-12 0C6 10 12 3.500 12 3.500z"/>'),
  copa: svg('<path d="M7.500 4h9l-.700 5a3.900 3.900 0 0 1-7.600 0z"/><path d="M12 12.500V20M8.500 20h7"/>'),
  arbol: svg('<path d="M12 3 6.500 10.500h2.500L5 16h14l-4-5.500h2.500z"/><path d="M12 16v5"/>'),
  ola: svg('<path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>'),
  corazon: svg('<path d="M12 20S4 15 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300C20 15 12 20 12 20z"/>'),
  luna: svg('<path d="M20 14.500A8 8 0 1 1 9.500 4 6.500 6.500 0 0 0 20 14.500z"/>'),
  pin: svg('<path d="M12 21s7-6 7-11.500a7 7 0 0 0-14 0C5 15 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>'),
  comer: svg('<path d="M4.500 3v5a2.500 2.500 0 0 0 5 0V3M7 3v18M17 3c-2 1.500-3 4-3 7h3zM17 3v18"/>'),
  reloj: svg('<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>'),
  instagram: svg('<rect x="4" y="4" width="16" height="16" rx="4.500"/><circle cx="12" cy="12" r="3.700"/><path d="M16.700 7.300h.010"/>'),
  explorar: svg('<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>'),
  ruta: svg('<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>'),
  viaje: svg('<path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>'),
  camper: svg('<rect x="2" y="7" width="15" height="9" rx="1.5"/><path d="M17 10h3l2 3v3h-5"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="18" cy="17.5" r="1.8"/>'),
  perfil: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  admin: svg('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
  volver: svg('<path d="M15 5l-7 7 7 7"/>', 'width="20" height="20"'),
  compartir: svg('<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6h14v-6"/>', 'width="19" height="19"'),
  bajar: svg('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>', 'width="19" height="19"'),
  mas: svg('<path d="M12 5v14M5 12h14"/>', 'width="18" height="18"'),
  listo: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 'width="18" height="18"'),
  arriba: svg('<path d="M6 15l6-6 6 6"/>', 'width="16" height="16"'),
  abajo: svg('<path d="M6 9l6 6 6-6"/>', 'width="16" height="16"'),
  cruz: svg('<path d="M6 6l12 12M18 6 6 18"/>', 'width="16" height="16"'),
  buscar: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 'width="18" height="18"'),
  flecha: svg('<path d="M9 5l7 7-7 7"/>', 'width="18" height="18"'),
  // íconos de datos de la guía
  pernocte: svg('<rect x="2" y="7" width="15" height="9" rx="1.5"/><path d="M17 10h3l2 3v3h-5"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="18" cy="17.5" r="1.8"/>'),
  combustible: svg('<rect x="4" y="4" width="10" height="16" rx="1.5"/><path d="M4 10h10"/><path d="M14 8l4 3v7a1.5 1.5 0 0 0 3 0v-8l-3-3"/>'),
  camino: svg('<path d="M8 21 10 3"/><path d="M16 21 14 3"/><path d="M12 6v2M12 11v2M12 16v2"/>'),
  altura: svg('<path d="M2 20 9 8l4 6 3-4 6 10z"/><path d="M7.5 10.5 9 8l1.5 2.3"/>'),
};

export function icoDato(tipo, estadoDato) {
  const base = ico[tipo] || ico.camino;
  return estadoDato === 'no' ? base.replace('</svg>', '<path d="M3 3 21 21" stroke-width="2"/></svg>') : base;
}
