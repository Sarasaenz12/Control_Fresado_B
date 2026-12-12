#!/bin/sh
# Corre el respaldo al arrancar y luego cada BACKUP_INTERVAL_HOURS (24 por defecto).
# Si un respaldo falla, el contenedor termina con error (y Docker lo reinicia): el fallo no pasa desapercibido.
set -e
while true; do
  backup.sh
  sleep "$(( ${BACKUP_INTERVAL_HOURS:-24} * 3600 ))"
done
