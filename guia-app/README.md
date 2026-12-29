# Terra Campers (web instalable)

Web que se instala en el teléfono como app ("Agregar a inicio"). Se usa sin cuenta; para guardar algo pide registrarse.

- **Explorar** (`#/explorar`): 154 lugares por zona, buscador, mapa y un lugar al azar.
- **Ficha de cada lugar** (`#/lugar/AUS-06`): historia, qué hacer, senderos y consejos en carruseles, apartado para casa rodante, mapas, lugares cercanos con kilómetros por ruta y comentarios de la gente (se publican al aprobarlos en el panel).
- **Mi viaje** (`#/viaje`): se marca la salida en el mapa y se suman lugares cercanos. Funciona sin cuenta; para guardarlo o verlo sin señal hay que registrarse.
- **Landings de guías** (`#/guia/siete-lagos`): piden el mail y entregan el PDF. Una por guía.
- **Reservar** (`#/reservar`): se piden las fechas con nombre, WhatsApp y mail, sin cuenta. Los datos del contrato se completan después, con un link personal.
- **Recorrido guiado** la primera vez que se abre. Se repite desde Perfil.
- **Administración** (`#/admin`): reservas y contratos en PDF (solo se bajan desde acá), disponibilidad, seguro, datos y precios, estadísticas, comentarios, usuarios y mail.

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

### Descarga de las guías

Solo se aceptan mails de los proveedores de `server/src/correo.js`. No hay una dirección fija: cada persona deja el mail y recibe un link propio (24 horas y 5 usos en la web; 30 días y 10 usos por mail). Arrancan todas **sin publicar**: se prenden en Admin > Guías. `/api/guias/<id>.pdf` es solo para el administrador.

### Fotos de la gente

Se suben con los comentarios (hasta 5, achicadas en el teléfono y sin datos de ubicación) y se guardan en `guia-app/subidas/`. **Esa carpeta no va a GitHub: incluila en la copia de seguridad junto con la base.** Se ven solo en el panel hasta prender "Mostrar las fotos de la gente en la web" en Admin > Comentarios.

### Guías en PDF

Los PDF van en `guia-app/guias/<id>.pdf`. Si falta uno, su landing muestra "Ver los lugares" en vez del formulario. Se arman con `node guia-camper-argentina/diseno/armar-guias.cjs [id ...]` (necesita Playwright y `npm install` en `guia-app/`). El texto de presentación está en ese archivo. Qué lugares lleva cada guía y en qué orden se define en `public/js/guias-datos.js`: cada una es un viaje que se puede hacer de corrido.

### Estadísticas

La medición es propia (`public/js/medir.js`): pantallas, tiempo a la vista, hasta dónde se baja y acciones. Usa un número al azar por teléfono, no guarda la IP, no cuenta a administradores y borra lo que tiene más de 24 meses. Para distinguir publicaciones se crean links cortos (`/g/<codigo>`) desde Estadísticas: el nombre se ve solo en el panel y la dirección queda limpia al entrar.

Se filtra por día, semana, mes o histórico, y por origen. Un mail de guía cuenta como confirmado cuando se abre el link que le llegó a esa persona (hace falta Gmail conectado).

### Mapas y textos de la app

- `public/mapa/`: contorno, lagos, ríos y rutas (Instituto Geográfico Nacional, Natural Earth y GeoNames). `red.json` es la red para calcular recorridos sin conexión.
- `public/extra/lugares.json`: textos largos que no están en el PDF. Se arma con `python3 scripts/armar-extra.py` desde `guia-camper-argentina/texto`; lo marcado [VERIFICAR] queda afuera.
- `public/extra/senderos.json` y `planos.json`: senderos y paradas de los pueblos. Se editan a mano.

## Desarrollo local

```bash
npm install && node scripts/armar-datos.mjs      # datos y fotos en public/
cd server && npm install
docker run -d --name guia-db -p 3306:3306 -e MYSQL_DATABASE=guia -e MYSQL_USER=guia -e MYSQL_PASSWORD=guia -e MYSQL_ROOT_PASSWORD=root mysql:8.4
DB_PASSWORD=guia DB_PUBLIC_KEY_RETRIEVAL=true node src/index.js   # http://localhost:3000
```

Las tablas se crean solas al arrancar.

Si cambian textos o fotos de la guía, volvé a correr `armar-datos.mjs`: solo procesa las fotos nuevas o modificadas.

La versión de la app se calcula sola al arrancar, a partir de los archivos de `public/`. Cada vez que alguien abre la app o vuelve a ella, se compara con la del servidor y se recarga si hay una nueva (`public/js/version.js`). Después de cambiar algo de `public/` alcanza con reiniciar el servidor.

### Versión de MySQL

El servidor usa **MySQL 5.7**: las consultas no pueden usar funciones de ventana (`OVER`), `WITH` ni `LATERAL`. Probar los cambios contra `mysql:5.7`, no solo contra versiones nuevas.
