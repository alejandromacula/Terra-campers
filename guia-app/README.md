# Guía de Ruta · Terra Campers (PWA)

Web responsive que se instala en el teléfono como app ("Agregar a inicio"). La guía es gratis a cambio del mail.

- **Registro con mail y contraseña:** se entra en el momento. No depende de ningún servicio de mail; si se configura uno, suma confirmación y "Olvidé mi contraseña".
- **Se guarda de cada usuario:** mail, nombre, apellido, si confirmó el mail (y cuándo), si acepta promos, zona de interés, de dónde vino (`?origen=instagram`), último ingreso, fecha de alta y rol (`viajero`, `operador`, `admin`).
- **Guía:** explorar por región, buscador, filtro "se puede dormir" y ficha completa de los 154 lugares.
- **Armá tu ruta:** elegís desde y hasta dónde y sugiere las paradas del medio. Un botón agrega cada lugar al viaje.
- **Mi viaje:** ordenar, quitar, compartir y **Descargar para usar sin señal**, que guarda solo las fotos y textos de ese itinerario, no toda la región. Se sincroniza con la cuenta.
- **Reservas:** calendario con fechas libres, precio y todos los datos para el contrato (cliente y conductores). El pedido queda por confirmar.
- **Contrato:** PDF para imprimir y firmar en papel. Antes de generarlo se elige qué datos salen completos; el resto, el acta y las firmas se completan a mano.
- **Administración** (rol `admin`): inicio con pendientes, reservas y contratos, disponibilidad (abrir, cerrar y bloquear fechas), seguro, datos y precios, y usuarios con exportación a CSV. El rol `operador` ve reservas y disponibilidad.

## Estructura

```
guia-app/
  server/            Node 22 + Express + MySQL (mysql2) + nodemailer
  public/            la app (HTML, CSS, JS sin frameworks, service worker)
  scripts/armar-datos.mjs   arma guia.json, fotos webp e íconos desde ../guia-camper-argentina/diseno
  Dockerfile         imagen única (arma los datos y sirve la app)
  docker-compose.yml app + MySQL 8.4 (+ Caddy opcional para HTTPS)
```

## Instalar en tu servidor (Docker)

Necesitás Docker con el plugin compose y un dominio o subdominio que apunte al servidor (por ejemplo `guia.terracampers.com.ar`).

```bash
git clone <este repositorio> terra-campers && cd terra-campers/guia-app
cp .env.example .env
nano .env            # BASE_URL, claves de la base, SMTP y ADMIN_EMAILS
```

**Opción A: el servidor ya tiene nginx, Caddy o Traefik.**

```bash
docker compose up -d --build
```

La app queda en `127.0.0.1:3000` (o en `PUERTO_APP`). En tu proxy apuntá el dominio a ese puerto. Ejemplo para nginx:

```nginx
location / { proxy_pass http://127.0.0.1:3000; proxy_set_header Host $host;
             proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme; }
```

**Opción B: el servidor no tiene nada en los puertos 80 y 443.** Caddy saca el certificado HTTPS solo:

```bash
docker compose --profile https up -d --build
```

**Verificar:**

```bash
docker compose ps
curl -s localhost:3000/api/salud
docker compose logs -f app
```

**Primer admin y datos iniciales:** copiá `inicial.json` en `guia-app/privado/` antes de arrancar. Crea la cuenta de administrador y carga el locador, la camioneta y la póliza. Solo completa lo que todavía no existe, nunca pisa lo cargado desde el panel. La carpeta está en `.gitignore`: tiene datos personales y no va a GitHub.

**Póliza:** cada contrato toma sola la que cubre sus fechas. El panel avisa si falta o si no está marcada la confirmación escrita de la aseguradora.

### Mails

Gmail se conecta desde **Admin > Mail** con una contraseña de aplicación: se prueba en el momento y se guarda cifrada con una clave derivada de `DB_PASSWORD` (si cambia, hay que conectarla de nuevo). El servidor tiene que poder salir por el puerto 465.

También sirve cualquier otro SMTP con las variables `SMTP_*`. Si usás un dominio propio, para que no caigan en Spam:

- Configurá **SPF y DKIM** del dominio que va en `MAIL_FROM`; tu proveedor de SMTP te da los registros DNS.

### Actualizar

```bash
git pull && docker compose up -d --build
```

La base vive en el volumen `mysql` y no se borra al actualizar.

**Copia de seguridad:**

```bash
docker compose exec db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" guia' > backup-$(date +%F).sql
```

## Desarrollo local

```bash
npm install && node scripts/armar-datos.mjs      # datos y fotos en public/
cd server && npm install
docker run -d --name guia-db -p 3306:3306 -e MYSQL_DATABASE=guia -e MYSQL_USER=guia -e MYSQL_PASSWORD=guia -e MYSQL_ROOT_PASSWORD=root mysql:8.4
DB_PASSWORD=guia DB_PUBLIC_KEY_RETRIEVAL=true node src/index.js   # http://localhost:3000
```

Las tablas se crean solas al arrancar.

Si cambian textos o fotos de la guía, volvé a correr `armar-datos.mjs`: solo procesa las fotos nuevas o modificadas.

Si cambia algo de `public/`, subí `VERSION` en `public/sw.js` para que los teléfonos tomen la versión nueva.
