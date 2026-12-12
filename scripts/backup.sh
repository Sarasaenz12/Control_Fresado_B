#!/usr/bin/env bash
# Respaldo cifrado de la base de datos (pg_dump) y de los adjuntos (UPLOADS_DIR).
# Genera dos archivos en BACKUP_DIR (fuera del repo; backups/ está en .gitignore):
#   vantia-db-AAAAmmdd-HHMMSS.dump.enc       base de datos, formato custom de pg_dump, cifrada
#   vantia-uploads-AAAAmmdd-HHMMSS.tar.enc   adjuntos (facturas y PDF de órdenes), cifrados
# Cifrado: AES-256-CBC con clave derivada de BACKUP_PASSPHRASE (PBKDF2). Guarda la frase en un gestor de secretos:
# sin ella los respaldos no se pueden abrir.
#
# Variables: DATABASE_URL, BACKUP_PASSPHRASE (obligatorias); BACKUP_DIR (./backups), UPLOADS_DIR (./uploads),
# RETENTION_DAYS (14: se borran los respaldos más viejos).
set -euo pipefail

: "${DATABASE_URL:?Falta DATABASE_URL}"
: "${BACKUP_PASSPHRASE:?Falta BACKUP_PASSPHRASE}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
UPLOADS_DIR="${UPLOADS_DIR:-./uploads}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"

# pg_dump no entiende el parámetro ?schema= de la URL de Prisma.
PG_URL="${DATABASE_URL%%\?*}"

encrypt() {
  openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE
}

mkdir -p "$BACKUP_DIR"
umask 077

db_file="$BACKUP_DIR/vantia-db-$STAMP.dump.enc"
pg_dump --format=custom --no-owner --no-privileges "$PG_URL" | encrypt >"$db_file.tmp"
mv "$db_file.tmp" "$db_file"
echo "Base de datos respaldada en $db_file"

if [[ -d "$UPLOADS_DIR" ]]; then
  up_file="$BACKUP_DIR/vantia-uploads-$STAMP.tar.enc"
  tar -C "$UPLOADS_DIR" -cf - . | encrypt >"$up_file.tmp"
  mv "$up_file.tmp" "$up_file"
  echo "Adjuntos respaldados en $up_file"
fi

# Retención: borra solo archivos de respaldo con nuestro nombre y más viejos que RETENTION_DAYS.
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'vantia-db-*.enc' -o -name 'vantia-uploads-*.enc' \) \
  -mtime "+$RETENTION_DAYS" -print -delete | sed 's/^/Borrado por retención: /'
