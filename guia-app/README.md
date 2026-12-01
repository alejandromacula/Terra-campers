# Guía de Ruta · Terra Campers (PWA)

Web responsive que se instala en el teléfono como app ("Agregar a inicio"). La guía es gratis a cambio del mail.

- **Registro sin contraseña:** nombre, apellido, mail y (opcional) promos y zona de interés. Llega un mail con **Confirmar mi mail**; recién ahí se accede a la guía. Después se entra siempre con un link al mail.
- **Se guarda de cada usuario:** mail, nombre, apellido, si confirmó el mail (y cuándo), si acepta promos, zona de interés, de dónde vino (`?origen=instagram`), último ingreso, fecha de alta y rol (`viajero`, `operador`, `admin`).
- **Guía:** explorar por región, buscador, filtro "se puede dormir" y ficha completa de los 154 lugares.
- **Armá tu ruta:** elegís desde y hasta dónde y sugiere las paradas del medio. Un botón agrega cada lugar al viaje.
- **Mi viaje:** ordenar, quitar, compartir y **Descargar para usar sin señal**, que guarda solo las fotos y textos de ese itinerario, no toda la región. Se sincroniza con la cuenta.
- **Administración** (rol `admin`): totales, buscador, cambio de rol y exportación a CSV de los registrados.
- **Reservas de campers:** pantalla "muy pronto". Los roles ya están listos para sumarlas.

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

**Primer admin:** poné tu mail en `ADMIN_EMAILS`, registrate en la web y confirmá el mail. Vas a ver *Panel de administración* en Perfil.

### Mails

Cualquier SMTP sirve: Brevo (gratis hasta 300 mails por día), Google Workspace con clave de aplicación, Mailgun o Amazon SES. Para que no caigan en Spam:

- Configurá **SPF y DKIM** del dominio que va en `MAIL_FROM`; tu proveedor de SMTP te da los registros DNS.
- Sin `SMTP_HOST`, los links se escriben en `docker compose logs app`. Sirve solo para probar.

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
