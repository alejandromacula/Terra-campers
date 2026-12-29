#!/usr/bin/env bash
# Configura la Guía de Ruta en el servidor: dominio, envío de mails y administrador.
# Uso: bash scripts/configurar.sh   (desde guia-app/, o desde cualquier lado: la busca sola)
# Se puede correr las veces que haga falta: no toca las claves de la base de datos si ya existen.
set -uo pipefail

azul() { printf '\n\033[1;36m%s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
ojo()  { printf '\033[1;33m! %s\033[0m\n' "$*"; }
mal()  { printf '\033[1;31m✘ %s\033[0m\n' "$*"; }
preguntar() { # preguntar VARIABLE "Texto" "valor por defecto"
  local r; read -r -p "$2${3:+ [$3]}: " r </dev/tty; printf -v "$1" '%s' "${r:-${3:-}}"; }
preguntar_clave() { local r; read -r -s -p "$2: " r </dev/tty; echo; printf -v "$1" '%s' "$r"; }

# ---------- 1. Encontrar la carpeta de la app ----------
azul "1/6 Buscando la instalación de la Guía de Ruta…"
DIR=""
for d in "$PWD" "$PWD/guia-app" "$(dirname "$(readlink -f "$0" 2>/dev/null || echo .)")/.."; do
  [ -f "$d/docker-compose.yml" ] && grep -q "Guía de Ruta" "$d/docker-compose.yml" 2>/dev/null && { DIR="$(cd "$d" && pwd)"; break; }
done
if [ -z "$DIR" ]; then
  DIR="$(find "$HOME" /root /opt /srv /var/www /home -maxdepth 5 -type f -name docker-compose.yml -path '*guia-app*' 2>/dev/null | head -1 | xargs -r dirname)"
fi
if [ -z "$DIR" ]; then
  preguntar DIR "No la encontré. Escribí la ruta de la carpeta guia-app"
fi
[ -f "$DIR/docker-compose.yml" ] || { mal "No existe $DIR/docker-compose.yml"; exit 1; }
cd "$DIR" || exit 1
ok "Instalación en $DIR"

# Docker compose (con sudo si hace falta).
SUDO=""; docker info >/dev/null 2>&1 || SUDO="sudo"
if $SUDO docker compose version >/dev/null 2>&1; then DC="$SUDO docker compose"
elif command -v docker-compose >/dev/null; then DC="$SUDO docker-compose"
else mal "No encuentro docker compose."; exit 1; fi

# ---------- 2. Traer la última versión ----------
azul "2/6 Actualizando el código…"
RECONSTRUIR=0
if git -C .. rev-parse --git-dir >/dev/null 2>&1; then
  ANTES="$(git -C .. rev-parse HEAD 2>/dev/null)"
  if git -C .. pull --ff-only -q 2>/dev/null; then
    [ "$ANTES" != "$(git -C .. rev-parse HEAD 2>/dev/null)" ] && RECONSTRUIR=1 && ok "Había cambios nuevos: se van a instalar." || ok "Ya estaba al día."
  else
    ojo "No pude actualizar con git pull (¿cambios locales?). Sigo con la versión instalada."
  fi
else
  ojo "La carpeta no es un repositorio git: sigo con la versión instalada."
fi

# ---------- 3. Archivo .env ----------
azul "3/6 Configuración (.env)"
leer_env() { grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2-; }
poner_env() { # poner_env CLAVE VALOR  (reemplaza o agrega, sin problemas con / & ni espacios)
  CLAVE="$1" VALOR="$2" awk 'BEGIN{k=ENVIRON["CLAVE"]; v=ENVIRON["VALOR"]; hecho=0}
    index($0, k"=")==1 {print k"="v; hecho=1; next} {print} END{if(!hecho) print k"="v}' .env > .env.tmp && mv .env.tmp .env; }
clave_al_azar() { openssl rand -hex 24 2>/dev/null || head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'; }

if [ -f .env ]; then
  cp .env ".env.respaldo-$(date +%Y%m%d-%H%M%S)"; ok "Respaldé el .env actual."
else
  cp .env.example .env
  poner_env DB_PASSWORD "$(clave_al_azar)"; poner_env DB_ROOT_PASSWORD "$(clave_al_azar)"
  ok "Creé el .env con claves nuevas para la base de datos."
fi
chmod 600 .env
if leer_env DB_PASSWORD | grep -q "^cambiar-por"; then
  ojo "La base usa la clave de ejemplo del .env. Funciona, pero cambiarla ahora rompería la base existente: lo dejo así."
fi

DOM_ACTUAL="$(leer_env DOMINIO)"; [ -z "$DOM_ACTUAL" ] || [ "$DOM_ACTUAL" = "guia.terracampers.com.ar" ] && DOM_ACTUAL="terracampers.com.ar"
preguntar DOMINIO "Dominio donde está la guía (sin https://)" "$DOM_ACTUAL"
DOMINIO="${DOMINIO#https://}"; DOMINIO="${DOMINIO#http://}"; DOMINIO="${DOMINIO%%/*}"
poner_env DOMINIO "$DOMINIO"
poner_env BASE_URL "https://$DOMINIO"

ADM_ACTUAL="$(leer_env ADMIN_EMAILS)"
preguntar ADMIN "Tu mail de administrador (podés poner varios separados por coma)" "$ADM_ACTUAL"
poner_env ADMIN_EMAILS "$(echo "$ADMIN" | tr -d ' ' | tr 'A-Z' 'a-z')"
PRIMER_ADMIN="$(echo "$ADMIN" | cut -d, -f1 | tr -d ' ' | tr 'A-Z' 'a-z')"

# ---------- 4. Mails ----------
azul "4/6 Envío de mails"
echo "  1) Gmail (lo más rápido: necesitás una clave de aplicación de Google)"
echo "  2) Resend (requiere verificar el dominio $DOMINIO en resend.com)"
echo "  3) Mailjet (requiere verificar el dominio $DOMINIO en mailjet.com)"
echo "  4) Dejar como está"
echo "  5) Sin mails (los links aparecen en el log; solo para probar)"
preguntar OPCION "Elegí una opción" "1"
case "$OPCION" in
  1)
    echo "  Clave de aplicación: https://myaccount.google.com/apppasswords"
    echo "  (antes hay que activar la Verificación en 2 pasos en esa cuenta de Google)"
    preguntar GMAIL "Dirección de Gmail que va a enviar" "$(leer_env SMTP_USER | grep -i gmail)"
    preguntar_clave CLAVE "Clave de aplicación de 16 letras (no se ve al escribir)"
    poner_env SMTP_HOST smtp.gmail.com; poner_env SMTP_PORT 465; poner_env SMTP_SECURE true
    poner_env SMTP_USER "$GMAIL"; poner_env SMTP_PASSWORD "$(echo "$CLAVE" | tr -d ' ')"
    poner_env MAIL_FROM "Terra Campers <$GMAIL>" ;;
  2)
    preguntar_clave CLAVE "API key de Resend (empieza con re_; no se ve al escribir)"
    preguntar REMITENTE "Dirección que envía" "guia@$DOMINIO"
    poner_env SMTP_HOST smtp.resend.com; poner_env SMTP_PORT 465; poner_env SMTP_SECURE true
    poner_env SMTP_USER resend; poner_env SMTP_PASSWORD "$CLAVE"
    poner_env MAIL_FROM "Terra Campers <$REMITENTE>" ;;
  3)
    preguntar USUARIO "API key de Mailjet"
    preguntar_clave CLAVE "Secret key de Mailjet (no se ve al escribir)"
    preguntar REMITENTE "Dirección que envía" "guia@$DOMINIO"
    poner_env SMTP_HOST in-v3.mailjet.com; poner_env SMTP_PORT 587; poner_env SMTP_SECURE false
    poner_env SMTP_USER "$USUARIO"; poner_env SMTP_PASSWORD "$CLAVE"
    poner_env MAIL_FROM "Terra Campers <$REMITENTE>" ;;
  5) poner_env SMTP_HOST "" ;;
  *) ok "Dejo la configuración de mails como estaba." ;;
esac

# ---------- 5. Aplicar ----------
azul "5/6 Reiniciando la app…"
$DC up -d db >/dev/null
if [ "$RECONSTRUIR" = 1 ] || ! $DC images -q app 2>/dev/null | grep -q .; then
  echo "  Construyendo la imagen (la primera vez tarda varios minutos por las fotos)…"
  $DC up -d --build app || { mal "Falló la construcción. Mirá el error de arriba."; exit 1; }
else
  $DC up -d --force-recreate --no-deps app >/dev/null
fi
for i in $(seq 1 40); do
  $DC exec -T app wget -qO- http://127.0.0.1:3000/api/salud >/dev/null 2>&1 && break; sleep 3
done
if $DC exec -T app wget -qO- http://127.0.0.1:3000/api/salud >/dev/null 2>&1; then ok "La app está funcionando."
else mal "La app no responde. Últimas líneas del log:"; $DC logs --tail 30 app; exit 1; fi

# ---------- 6. Pruebas ----------
azul "6/6 Pruebas"
if [ -n "$(leer_env SMTP_HOST)" ] && [ -n "$PRIMER_ADMIN" ]; then
  echo "  Mandando un mail de prueba a $PRIMER_ADMIN…"
  if $DC exec -T -e PARA="$PRIMER_ADMIN" app node -e '
    const n = require("nodemailer"); const e = process.env;
    const t = n.createTransport({ host: e.SMTP_HOST, port: Number(e.SMTP_PORT) || 587, secure: e.SMTP_SECURE === "true",
      auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASSWORD } : undefined });
    t.verify()
      .then(() => t.sendMail({ from: e.MAIL_FROM, to: e.PARA, subject: "Prueba · Guía de Ruta Terra Campers",
        text: "Si te llegó este mail, el envío de la Guía de Ruta funciona." }))
      .then(() => console.log("enviado"))
      .catch((er) => { console.error(er.message); process.exit(1); });'; then
    ok "Mail de prueba enviado. Revisá la bandeja (y Spam) de $PRIMER_ADMIN."
  else
    mal "No se pudo enviar. Causas comunes:"
    echo "   · Gmail: clave de aplicación mal copiada, o falta la Verificación en 2 pasos."
    echo "   · Resend/Mailjet: el dominio todavía no está verificado en su panel."
    echo "   · Timeout/conexión: tu proveedor de servidor bloquea el envío de mails. Pedí que lo habiliten."
    echo "   Para reintentar: bash $DIR/scripts/configurar.sh"
  fi
else
  ojo "Sin SMTP: los links de ingreso aparecen con: $DC logs app | grep -A3 'mail sin SMTP'"
fi

CODIGO="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "https://$DOMINIO/api/salud" || true)"
if [ "$CODIGO" = "200" ]; then
  ok "https://$DOMINIO responde bien."
else
  mal "https://$DOMINIO no llega a la app (respuesta: ${CODIGO:-sin conexión})."
  if ! (ss -ltn 2>/dev/null || netstat -ltn 2>/dev/null) | grep -qE '[:.](80|443)[[:space:]]'; then
    preguntar CADDY "Los puertos 80 y 443 están libres. ¿Activo el HTTPS automático (Caddy)? (s/n)" "s"
    if [ "$CADDY" = "s" ]; then
      $DC --profile https up -d caddy && ok "Caddy activado: el certificado tarda 1 o 2 minutos. El dominio tiene que apuntar a este servidor."
    fi
  else
    echo "   Ya hay un programa en los puertos 80/443 (nginx, Apache, otro Caddy…)."
    echo "   Configurá ahí que $DOMINIO apunte a http://127.0.0.1:$(leer_env PUERTO_APP | grep . || echo 3000)"
    echo "   (en el README de guia-app está el ejemplo para nginx)."
  fi
fi

azul "Listo"
echo "  Entrá a https://$DOMINIO, registrate con $PRIMER_ADMIN y confirmá el mail:"
echo "  en Perfil vas a ver el Panel de administración."
