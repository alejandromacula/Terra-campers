import mysql from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
  timezone: 'Z',
  dateStrings: false,
});

// Tablas. Se crean al arrancar si no existen (migración simple e idempotente).
const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS usuarios (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(190) NOT NULL UNIQUE,
    nombre VARCHAR(80) NOT NULL,
    apellido VARCHAR(80) NOT NULL DEFAULT '',
    rol ENUM('viajero','operador','admin') NOT NULL DEFAULT 'viajero',
    email_confirmado TINYINT(1) NOT NULL DEFAULT 0,
    confirmado_en DATETIME NULL,
    acepta_promos TINYINT(1) NOT NULL DEFAULT 0,
    region_interes VARCHAR(40) NULL,
    origen VARCHAR(60) NULL,
    ultimo_login DATETIME NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (creado_en), INDEX (rol)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  // Links de un solo uso que llegan por mail: confirmar la cuenta o ingresar.
  `CREATE TABLE IF NOT EXISTS links_mail (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    tipo ENUM('confirmar','ingresar') NOT NULL,
    expira_en DATETIME NOT NULL,
    usado_en DATETIME NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS sesiones (
    id_hash CHAR(64) PRIMARY KEY,
    usuario_id INT UNSIGNED NOT NULL,
    creada_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expira_en DATETIME NOT NULL,
    user_agent VARCHAR(255) NULL,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    INDEX (expira_en)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // Itinerarios: lista ordenada de códigos de lugar (ej. ["NOR-02","NOR-04"]).
  `CREATE TABLE IF NOT EXISTS itinerarios (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT UNSIGNED NOT NULL,
    nombre VARCHAR(120) NOT NULL,
    lugares JSON NOT NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    INDEX (usuario_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  // Lugares guardados con corazón y lugares visitados.
  `CREATE TABLE IF NOT EXISTS marcas (
    usuario_id INT UNSIGNED NOT NULL,
    codigo VARCHAR(10) NOT NULL,
    tipo ENUM('guardado','visitado') NOT NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (usuario_id, tipo, codigo),
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // Medición de uso para las estadísticas del panel. visitante es un número al azar guardado en el teléfono; no se guarda la IP.
  `CREATE TABLE IF NOT EXISTS visitas (
    id CHAR(36) PRIMARY KEY,
    visitante CHAR(36) NOT NULL,
    usuario_id INT UNSIGNED NULL,
    origen VARCHAR(60) NOT NULL DEFAULT 'directo',
    dispositivo ENUM('iphone','android','compu','otro') NOT NULL DEFAULT 'otro',
    instalada TINYINT(1) NOT NULL DEFAULT 0,
    inicio DATETIME NOT NULL,
    fin DATETIME NOT NULL,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    INDEX (inicio), INDEX (visitante, inicio)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  // Teléfonos y computadoras de quien administra: sus visitas no entran en las estadísticas, ni siquiera sin la sesión abierta.
  `CREATE TABLE IF NOT EXISTS internos (
    visitante CHAR(36) PRIMARY KEY,
    creado_en DATETIME NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  // De quién es cada navegador: el último que entró con su cuenta o confirmó el mail de una guía.
  `CREATE TABLE IF NOT EXISTS navegadores (
    visitante CHAR(36) PRIMARY KEY,
    usuario_id INT UNSIGNED NOT NULL,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS eventos (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    visita_id CHAR(36) NOT NULL,
    tipo VARCHAR(20) NOT NULL,
    pantalla VARCHAR(20) NOT NULL DEFAULT '',
    detalle VARCHAR(60) NOT NULL DEFAULT '',
    segundos SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    scroll TINYINT UNSIGNED NOT NULL DEFAULT 0,
    creado_en DATETIME NOT NULL,
    FOREIGN KEY (visita_id) REFERENCES visitas(id) ON DELETE CASCADE,
    INDEX (creado_en, tipo), INDEX (visita_id, id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  // Comentarios de la gente en la ficha de cada lugar. Se publican cuando el administrador los aprueba.
  `CREATE TABLE IF NOT EXISTS comentarios (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT UNSIGNED NOT NULL,
    codigo VARCHAR(10) NOT NULL,
    texto VARCHAR(1000) NOT NULL,
    estado ENUM('pendiente','publicado','oculto') NOT NULL DEFAULT 'pendiente',
    creado_en DATETIME NOT NULL,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    INDEX (codigo, estado), INDEX (estado, creado_en)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  // Fotos de los comentarios. El archivo está en config.carpetaFotos.
  `CREATE TABLE IF NOT EXISTS fotos (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    comentario_id INT UNSIGNED NOT NULL,
    archivo CHAR(36) CHARACTER SET ascii NOT NULL UNIQUE,
    oculta TINYINT(1) NOT NULL DEFAULT 0,
    creado_en DATETIME NOT NULL,
    FOREIGN KEY (comentario_id) REFERENCES comentarios(id) ON DELETE CASCADE,
    INDEX (comentario_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  // Links cortos para publicaciones: terracampers.com.ar/g/<codigo>. El nombre solo se ve en el panel.
  `CREATE TABLE IF NOT EXISTS enlaces (
    codigo VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    nombre VARCHAR(80) NOT NULL,
    destino VARCHAR(80) NOT NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  // Cada pedido de una guía y si se abrió el link que llegó al mail (así se sabe que el mail es de verdad).
  `CREATE TABLE IF NOT EXISTS pedidos_guia (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT UNSIGNED NOT NULL,
    guia VARCHAR(30) NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    origen VARCHAR(60) NOT NULL DEFAULT 'directo',
    mail_enviado TINYINT(1) NOT NULL DEFAULT 0,
    pedido_en DATETIME NOT NULL,
    confirmado_en DATETIME NULL,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    INDEX (pedido_en)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  // ---- alquileres ----
  // Datos del locador, la camioneta y valores habituales (una sola fila).
  `CREATE TABLE IF NOT EXISTS configuracion (
    id TINYINT UNSIGNED PRIMARY KEY,
    datos JSON NOT NULL,
    actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS polizas (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    desde CHAR(10) NOT NULL,
    hasta CHAR(10) NOT NULL,
    datos JSON NOT NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (desde, hasta)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // Días en que la camioneta no se alquila (uso propio, service…). Los dos extremos incluidos.
  `CREATE TABLE IF NOT EXISTS bloqueos (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    desde CHAR(10) NOT NULL,
    hasta CHAR(10) NOT NULL,
    motivo VARCHAR(120) NOT NULL DEFAULT ''
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // inquilino: lo que completa quien alquila (al reservar o con el link que le manda el administrador).
  `CREATE TABLE IF NOT EXISTS reservas (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT UNSIGNED NULL,
    estado ENUM('pedida','confirmada','cancelada') NOT NULL DEFAULT 'confirmada',
    retiro_fecha CHAR(10) NOT NULL,
    devolucion_fecha CHAR(10) NOT NULL,
    datos JSON NOT NULL,
    inquilino JSON NOT NULL,
    link_hash CHAR(64) NULL UNIQUE,
    link_expira DATETIME NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    INDEX (retiro_fecha), INDEX (estado)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

// Columnas que se agregaron después a tablas que ya existían.
const COLUMNAS_NUEVAS = [
  ['pedidos_guia', 'visitante', 'CHAR(36) NULL'],
  // Link propio de descarga en la web (el del mail es token_hash) y cuántas veces se usó cada uno.
  ['pedidos_guia', 'baja_hash', 'CHAR(64) NULL UNIQUE'],
  ['pedidos_guia', 'bajadas_web', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0'],
  ['pedidos_guia', 'bajadas_mail', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0'],
  ['usuarios', 'clave_hash', 'VARCHAR(200) NULL'],
  // Último uso de la app con la sesión abierta (ultimo_login solo cambia al iniciar sesión).
  ['usuarios', 'ultima_actividad', 'DATETIME NULL'],
  // De dónde sale el viaje: { nombre, lat, lng }.
  ['itinerarios', 'inicio', 'JSON NULL'],
];

export async function migrar() {
  // MySQL puede tardar en aceptar conexiones cuando el contenedor recién arranca.
  for (let intento = 1; ; intento++) {
    try {
      for (const sql of ESQUEMA) await pool.query(sql);
      for (const [tabla, columna, tipo] of COLUMNAS_NUEVAS) {
        const hay = await uno('SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?', [tabla, columna]);
        if (!hay) await pool.query(`ALTER TABLE ${tabla} ADD COLUMN ${columna} ${tipo}`);
      }
      return;
    } catch (e) {
      if (intento >= 30) throw e;
      console.log(`Esperando a MySQL (${e.code || e.message})…`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

export async function uno(sql, params) {
  const [filas] = await pool.query(sql, params);
  return filas[0] || null;
}

// Las columnas JSON llegan como objeto en MySQL y como texto en MariaDB.
export const json = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
