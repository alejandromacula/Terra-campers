# Se construye desde la raíz del repositorio (necesita la guía en guia-camper-argentina/diseno):
#   docker compose build    (desde guia-app/)

# 1) Arma guia.json, las fotos en webp y los íconos a partir de la guía.
FROM node:22-bookworm-slim AS datos
WORKDIR /src/guia-app
COPY guia-app/package.json guia-app/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY guia-camper-argentina/diseno/paginas.json guia-camper-argentina/diseno/creditos.json /src/guia-camper-argentina/diseno/
COPY guia-camper-argentina/diseno/datos /src/guia-camper-argentina/diseno/datos
COPY guia-camper-argentina/diseno/marca /src/guia-camper-argentina/diseno/marca
COPY guia-camper-argentina/diseno/img /src/guia-camper-argentina/diseno/img
COPY guia-app/scripts scripts
COPY guia-app/public public
RUN node scripts/armar-datos.mjs

# 2) Servidor liviano.
FROM node:22-alpine
ENV NODE_ENV=production PORT=3000
WORKDIR /app/server
COPY guia-app/server/package.json guia-app/server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY guia-app/server/src src
COPY guia-app/server/plantilla plantilla
COPY --from=datos /src/guia-app/public /app/public
COPY guia-app/guias /app/guias
RUN mkdir -p /app/subidas && chown node:node /app/subidas
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD wget -qO- http://127.0.0.1:3000/api/salud >/dev/null || exit 1
CMD ["node", "src/index.js"]
