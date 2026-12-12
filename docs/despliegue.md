# Despliegue con Docker

La API se entrega como una imagen Docker de producción (`Dockerfile`, multi-etapa, usuario sin privilegios, Node 22). Arranca **solo con variables de entorno**.

## Qué hace la imagen

1. Compila el TypeScript y deja solo las dependencias de producción (sin herramientas de desarrollo).
2. Al arrancar (`docker/entrypoint.sh`) corre `prisma migrate deploy`: aplica las migraciones pendientes (en una base nueva, todas) y luego levanta la API. Con `RUN_MIGRATIONS=false` se omite, por si las migraciones se corren como un paso previo del despliegue.
3. Escucha en `PORT` (3000). El `HEALTHCHECK` consulta `/api/health/ready`, que comprueba también la base de datos.
4. Los adjuntos van a `/data/uploads` (declarado como volumen: móntalo en almacenamiento persistente).

## Variables de entorno

Obligatorias: `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (32+ caracteres, distintos; `openssl rand -hex 32`) y, en la práctica, `CORS_ORIGIN` (dominio del frontend). El resto tiene valor por defecto: la lista completa y comentada está en `.env.example`. Las credenciales de Google solo por entorno, nunca en el repo.

Detrás de un balanceador o proxy de confianza, pon `TRUST_PROXY=true` (ver `seguridad.md`).

## Probarlo con Docker Compose

`docker-compose.prod.yml` levanta API + PostgreSQL de ejemplo:

```bash
# Define POSTGRES_PASSWORD, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET y CORS_ORIGIN en tu entorno o en un .env (no se sube)
docker compose -f docker-compose.prod.yml up -d --build
curl http://localhost:3000/api/health/ready      # {"status":"ok","database":"up"}
```

Comprobado el 12-dic-2026: con una base vacía la imagen aplica las 25 migraciones, queda `healthy` y corre como usuario `node`.

## Usuarios iniciales

El seed de demo (`npm run prisma:seed`) no viaja en la imagen: es solo para desarrollo. En producción se crea el primer ADMIN fuera de la imagen (por ejemplo, ejecutando el seed desde un equipo con acceso a la base, o insertando el usuario con la contraseña cifrada con bcrypt). Cambia la contraseña de inmediato.

## Actualizar

Construir la imagen nueva y reiniciar el servicio: las migraciones nuevas se aplican solas al arrancar. Antes de actualizar, haz un respaldo de la base (ver `respaldo.md` cuando exista, issue #44).

## Plataforma

La plataforma de alojamiento sigue por decidir (propuesta de arquitectura). La imagen no depende de ninguna: sirve en cualquier servicio que ejecute contenedores y ofrezca PostgreSQL 16 gestionado o propio.
