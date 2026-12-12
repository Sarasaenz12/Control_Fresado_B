#!/bin/sh
# Arranque de la imagen: aplica las migraciones pendientes y levanta la API.
# RUN_MIGRATIONS=false lo omite (por ejemplo si las migraciones corren como un paso previo del despliegue).
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "Aplicando migraciones..."
  npx prisma migrate deploy
fi

exec node dist/main.js
