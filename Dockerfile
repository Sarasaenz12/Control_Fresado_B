# Imagen de producción del backend de Vantia (multi-etapa).
# Solo necesita variables de entorno para arrancar (ver .env.example y docs/despliegue.md).

# ---- 1. Dependencias completas + compilado ----
FROM node:22-slim AS build
WORKDIR /app
# openssl: lo necesita el motor de Prisma
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json .npmrc ./
COPY prisma ./prisma
RUN npm ci
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# ---- 2. Solo dependencias de producción ----
FROM node:22-slim AS deps
WORKDIR /app
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json .npmrc ./
COPY prisma ./prisma
# El postinstall genera el cliente de Prisma; las herramientas de desarrollo no entran.
RUN npm ci --omit=dev && npm cache clean --force

# ---- 3. Imagen final ----
FROM node:22-slim AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    UPLOADS_DIR=/data/uploads
WORKDIR /app
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /data/uploads && chown -R node:node /data /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node docker/entrypoint.sh ./entrypoint.sh
RUN chmod +x entrypoint.sh
USER node
VOLUME ["/data/uploads"]
EXPOSE 3000
# /api/health/ready comprueba también la base de datos.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["./entrypoint.sh"]
