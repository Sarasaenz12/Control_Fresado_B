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
RUN npm ci --ignore-scripts && node_modules/.bin/prisma generate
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
# Sin scripts de instalación (más seguro). Se agrega solo el CLI de Prisma, en la misma versión que el proyecto, para
# migrar al arrancar; el resto de herramientas de desarrollo no entra. Después se genera el cliente.
RUN npm ci --omit=dev --ignore-scripts \
  && npm install --no-save --no-package-lock --ignore-scripts \
     "prisma@$(node -p "require('./package.json').devDependencies.prisma")" \
  && node_modules/.bin/prisma generate \
  && npm cache clean --force

# ---- 3. Imagen final ----
FROM node:22-slim AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    UPLOADS_DIR=/data/uploads
WORKDIR /app
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /data/uploads && chown node:node /data/uploads
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY prisma ./prisma
COPY docker/entrypoint.sh ./entrypoint.sh
RUN chmod +x entrypoint.sh
# El código queda de solo lectura para el usuario node; solo /data/uploads es escribible.
USER node
VOLUME ["/data/uploads"]
EXPOSE 3000
# /api/health/ready comprueba también la base de datos.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["./entrypoint.sh"]
