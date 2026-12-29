// Íconos de trazo (mismo dibujo que la guía impresa y el diseño de la app).
const svg = (cuerpo, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${cuerpo}</svg>`;

export const ico = {
  inicio: svg('<path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/>'),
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
