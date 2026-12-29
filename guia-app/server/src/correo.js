// Solo se aceptan mails de proveedores conocidos: así no entran los temporales (yopmail y parecidos) ni los inventados.
// Para sumar un proveedor, agregar su dominio acá.
const CONOCIDOS = new Set(`
gmail.com googlemail.com
hotmail.com hotmail.com.ar hotmail.es hotmail.com.br hotmail.cl hotmail.com.mx hotmail.co.uk hotmail.fr hotmail.it hotmail.de
outlook.com outlook.com.ar outlook.es outlook.cl outlook.com.br outlook.fr outlook.it outlook.de outlook.pt
live.com live.com.ar live.com.mx live.cl live.co.uk live.fr live.it live.de msn.com
yahoo.com yahoo.com.ar yahoo.es yahoo.com.mx yahoo.com.br yahoo.cl yahoo.com.co yahoo.com.pe yahoo.co.uk yahoo.fr yahoo.it yahoo.de ymail.com rocketmail.com
icloud.com me.com mac.com
proton.me protonmail.com pm.me aol.com zoho.com fastmail.com hey.com tutanota.com tuta.com gmx.com gmx.net gmx.es gmx.de web.de
fibertel.com.ar speedy.com.ar arnet.com.ar ciudad.com.ar telecentro.com.ar uolsinectis.com.ar sinectis.com.ar uol.com.ar infovia.com.ar netizen.com.ar
uol.com.br bol.com.br terra.com.br adinet.com.uy vera.com.uy montevideo.com.uy vtr.net
orange.fr free.fr laposte.net libero.it t-online.de btinternet.com comcast.net
terracampers.com.ar
`.trim().split(/\s+/));
const FORMA = /^[^\s@]{1,64}@[^\s@]{1,180}\.[^\s@]{2,}$/;

/* Devuelve el motivo por el que no sirve, o '' si está bien. */
export function problemaDelMail(email) {
  if (!FORMA.test(email)) return 'Revisá el mail, parece que falta algo.';
  return CONOCIDOS.has(email.slice(email.lastIndexOf('@') + 1).toLowerCase()) ? '' : 'Usá un mail de Gmail, Hotmail, Outlook, Yahoo, iCloud u otro proveedor conocido.';
}
