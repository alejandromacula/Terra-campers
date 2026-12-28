// Contraseñas con scrypt (incluido en Node). En la base solo se guarda sal + hash.
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
export const CLAVE_MINIMA = 8;

export async function cifrarClave(clave) {
  const sal = crypto.randomBytes(16);
  return `s1$${sal.toString('base64url')}$${(await scrypt(clave, sal, 32)).toString('base64url')}`;
}
export async function claveCorrecta(clave, guardada) {
  // Sin clave guardada igual se calcula, para que la demora no revele si la cuenta existe.
  const [, sal, hash] = (guardada || 's1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA').split('$');
  const esperado = Buffer.from(hash, 'base64url');
  const real = await scrypt(String(clave || ''), Buffer.from(sal, 'base64url'), 32);
  return !!guardada && esperado.length === real.length && crypto.timingSafeEqual(esperado, real);
}
export const claveValida = (c) => typeof c === 'string' && c.length >= CLAVE_MINIMA && c.length <= 200;
