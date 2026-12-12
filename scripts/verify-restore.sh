#!/usr/bin/env bash
# Ensayo de restauración: respalda la base indicada, restaura el respaldo en una base NUEVA y compara los datos.
# Usa datos sintéticos que él mismo inserta y borra; sirve para el CI y para ensayar antes de actualizar.
# Variables: DATABASE_URL (base de origen, con las migraciones ya aplicadas; debe poder crear bases).
set -euo pipefail

: "${DATABASE_URL:?Falta DATABASE_URL}"
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
scratch="vantia_restore_check_$$"
src_url="${DATABASE_URL%%\?*}"
admin_url="${src_url%/*}/postgres"
scratch_url="${src_url%/*}/$scratch"

cleanup() {
  psql "$admin_url" -qc "DROP DATABASE IF EXISTS \"$scratch\"" >/dev/null 2>&1 || true
  psql "$src_url" -qc "DELETE FROM \"User\" WHERE email = 'respaldo-ensayo@test.lab'" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

export BACKUP_PASSPHRASE="${BACKUP_PASSPHRASE:-ensayo-$(openssl rand -hex 8)}"
export BACKUP_DIR="$work/backups" UPLOADS_DIR="$work/uploads-src" RETENTION_DAYS=14
mkdir -p "$UPLOADS_DIR"
echo "adjunto sintetico" >"$UPLOADS_DIR/prueba.txt"

psql "$src_url" -qc "INSERT INTO \"User\" (id, email, name, role, \"passwordHash\", active, \"createdAt\", \"updatedAt\")
  VALUES (gen_random_uuid(), 'respaldo-ensayo@test.lab', 'Ensayo', 'TECHNICIAN', 'hash-sintetico', true, now(), now())"
expected="$(psql "$src_url" -Atc 'SELECT count(*) FROM "User"')"

"$here/backup.sh"
db_file="$(ls "$BACKUP_DIR"/vantia-db-*.enc)"
up_file="$(ls "$BACKUP_DIR"/vantia-uploads-*.enc)"

# El respaldo no debe contener texto legible de la base.
if grep -aq "respaldo-ensayo@test.lab" "$db_file"; then
  echo "FALLO: el respaldo no está cifrado" >&2
  exit 1
fi

psql "$admin_url" -qc "CREATE DATABASE \"$scratch\""
UPLOADS_DIR="$work/uploads-restored" TARGET_DATABASE_URL="$scratch_url" CONFIRM_RESTORE=yes \
  "$here/restore.sh" "$db_file" "$up_file"

actual="$(psql "$scratch_url" -Atc 'SELECT count(*) FROM "User"')"
found="$(psql "$scratch_url" -Atc "SELECT count(*) FROM \"User\" WHERE email = 'respaldo-ensayo@test.lab'")"
if [[ "$expected" != "$actual" ]] || [[ "$found" != "1" ]]; then
  echo "FALLO: usuarios esperados=$expected restaurados=$actual (dato de prueba: $found)" >&2
  exit 1
fi
cmp "$work/uploads-src/prueba.txt" "$work/uploads-restored/prueba.txt"

# Con otra frase la restauración debe fallar (no se puede abrir sin la clave).
wrong_key="$(openssl rand -hex 8)"
if BACKUP_PASSPHRASE="$wrong_key" TARGET_DATABASE_URL="$scratch_url" CONFIRM_RESTORE=yes \
  "$here/restore.sh" "$db_file" >/dev/null 2>&1; then
  echo "FALLO: se restauró con una frase incorrecta" >&2
  exit 1
fi
echo "OK: respaldo cifrado, restauración en una base nueva y datos idénticos ($actual usuarios, adjuntos iguales)."
