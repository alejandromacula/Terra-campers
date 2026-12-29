// Configuración desde variables de entorno (ver .env.example).
const env = process.env;

export const config = {
  port: Number(env.PORT || 3000),
  // URL pública, sin barra final: se usa en los links de los mails.
  baseUrl: (env.BASE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  produccion: env.NODE_ENV === 'production',
  db: {
    host: env.DB_HOST || 'localhost',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'guia',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'guia',
    // MySQL 8 pide la clave pública del servidor al conectar sin TLS. Solo activarlo si la base
    // está en una red privada (como la red interna de docker compose).
    allowPublicKeyRetrieval: env.DB_PUBLIC_KEY_RETRIEVAL === 'true',
  },
  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER || '',
    password: env.SMTP_PASSWORD || '',
    from: env.MAIL_FROM || 'Terra Campers <no-responder@localhost>',
  },
  // Solo para recuperar el acceso: si está, los ADMIN_EMAILS pasan a tener esta contraseña en cada arranque.
  adminClave: env.ADMIN_CLAVE || '',
  // Datos iniciales privados (cuenta de administrador, locador, camioneta y póliza). Ver README.
  archivoInicial: env.ARCHIVO_INICIAL || new URL('../../privado/inicial.json', import.meta.url).pathname,
  // Fotos que sube la gente con sus comentarios. Es una carpeta de datos: no va a GitHub y hay que incluirla en la copia de seguridad.
  carpetaFotos: env.CARPETA_FOTOS || new URL('../../subidas', import.meta.url).pathname,
  // PDF de cada guía: <id>.pdf (ver public/js/guias.js). Si falta el archivo, su landing no lo ofrece.
  carpetaGuias: env.CARPETA_GUIAS || new URL('../../guias', import.meta.url).pathname,
  // Mails que al confirmar su cuenta quedan con rol admin (separados por coma).
  adminEmails: (env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  sesionDias: Number(env.SESION_DIAS || 60),
  linkHoras: Number(env.LINK_HORAS || 48),
};
