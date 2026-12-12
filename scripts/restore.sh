#!/usr/bin/env bash
# Restaura un respaldo cifrado (ver backup.sh) en una base de datos y, opcionalmente, los adjuntos.
# Uso:  scripts/restore.sh <vantia-db-....dump.enc> [<vantia-uploads-....tar.enc>]
#
# Variables: TARGET_DATABASE_URL (obligatoria: a dónde restaurar), BACKUP_PASSPHRASE (obligatoria),
# UPLOADS_DIR (./uploads; solo si se pasa el archivo de adjuntos).
#
# SEGURIDAD: restaura SOBRE la base indicada y reemplaza su contenido (--clean). Para ensayar, usa una base aparte.
# Por eso exige CONFIRM_RESTORE=yes.
set -euo pipefail

db_file="${1:?Uso: restore.sh <respaldo-db.dump.enc> [<respaldo-adjuntos.tar.enc>]}"
up_file="${2:-}"
: "${TARGET_DATABASE_URL:?Falta TARGET_DATABASE_URL (la base donde restaurar)}"
: "${BACKUP_PASSPHRASE:?Falta BACKUP_PASSPHRASE}"
UPLOADS_DIR="${UPLOADS_DIR:-./uploads}"

if [[ "${CONFIRM_RESTORE:-}" != "yes" ]]; then
  echo "Esto reemplaza el contenido de la base destino. Repite con CONFIRM_RESTORE=yes para continuar." >&2
  exit 1
fi

decrypt() {
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE
}

PG_URL="${TARGET_DATABASE_URL%%\?*}"

decrypt <"$db_file" | pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --dbname="$PG_URL"
echo "Base de datos restaurada desde $db_file"

if [[ -n "$up_file" ]]; then
  mkdir -p "$UPLOADS_DIR"
  decrypt <"$up_file" | tar -C "$UPLOADS_DIR" -xf -
  echo "Adjuntos restaurados en $UPLOADS_DIR"
fi
