# Respaldo y restauración de PostgreSQL

## Qué se respalda

| Archivo | Contenido |
|---|---|
| `vantia-db-AAAAmmdd-HHMMSS.dump.enc` | toda la base de datos (formato custom de `pg_dump`), cifrada |
| `vantia-uploads-AAAAmmdd-HHMMSS.tar.enc` | los adjuntos (facturas y PDF de órdenes en `UPLOADS_DIR`), cifrados |

Los dos hacen falta: la base guarda la ruta de cada adjunto, y el archivo vive en disco.

- **Cifrado:** AES-256-CBC con clave derivada de `BACKUP_PASSPHRASE` (PBKDF2, 600 000 iteraciones). Sin la frase el respaldo no se abre: guárdala en un gestor de secretos, aparte de los respaldos. Nunca en el repo.
- **Fuera del repo:** van a `BACKUP_DIR` (`./backups` por defecto; `backups/`, `*.dump` y `uploads/` están en `.gitignore`). En Docker Compose, al volumen `vantia_backups`.
- **Retención:** se borran los respaldos con más de `RETENTION_DAYS` días (14 por defecto). Solo borra archivos con el nombre `vantia-db-*.enc` y `vantia-uploads-*.enc`.

## Automático y diario

En `docker-compose.prod.yml` el servicio `backup` respalda al arrancar y luego cada `BACKUP_INTERVAL_HOURS` (24). Si un respaldo falla, el contenedor termina con error y Docker lo reinicia, así que no falla en silencio: revisa `docker compose logs backup`.

Sin Docker, programa `scripts/backup.sh` con cron (necesita `pg_dump` 16 y `openssl`):

```cron
15 3 * * * cd /ruta/al/backend && DATABASE_URL=... BACKUP_PASSPHRASE=... scripts/backup.sh >> backup.log 2>&1
```

**Copia fuera del servidor (importante):** un respaldo en el mismo disco no sirve si el disco se pierde. Copia la carpeta de respaldos a otro lugar (otro equipo, almacenamiento en la nube) con la herramienta de tu proveedor; como ya están cifrados, pueden viajar así.

## Restaurar

```bash
export BACKUP_PASSPHRASE=...                       # la misma frase del respaldo
export TARGET_DATABASE_URL=postgresql://usuario:clave@host:5432/vantia_restaurada
export CONFIRM_RESTORE=yes                         # restaurar REEMPLAZA el contenido de la base destino
scripts/restore.sh backups/vantia-db-20261212-031500.dump.enc backups/vantia-uploads-20261212-031500.tar.enc
```

1. Crea una base vacía (o usa la que quieres reemplazar) y apunta `TARGET_DATABASE_URL` a ella.
2. Ejecuta `restore.sh` con el archivo de la base y, si quieres los adjuntos, el de adjuntos (`UPLOADS_DIR` indica dónde).
3. Apunta la API a esa base (`DATABASE_URL`) y reinicia: las migraciones pendientes se aplican solas al arrancar.
4. Comprueba `GET /api/health/ready` e inicia sesión.

## Probado

`scripts/verify-restore.sh` ensaya todo el ciclo con datos sintéticos: respalda una base con las migraciones aplicadas, comprueba que el archivo no contiene texto legible, restaura en una base **nueva**, compara los datos y los adjuntos, y comprueba que con otra frase no se puede restaurar. Corre en cada PR (job `respaldo` del CI). Puedes correrlo tú contra tu base de desarrollo:

```bash
DATABASE_URL=postgresql://... scripts/verify-restore.sh
```

El job `imagen` del CI además levanta el servicio `backup` y comprueba que genera su primer archivo cifrado.

## Cada cuánto ensayar

Antes de cada actualización importante y al menos una vez al mes, restaura el último respaldo en una base aparte y entra con la API. Un respaldo que nunca se restauró no es un respaldo.
