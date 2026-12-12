# Imagen del respaldo diario: pg_dump 16 + openssl + el script de respaldo. Ver docs/respaldo.md.
FROM postgres:16
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /backups && chown postgres:postgres /backups
COPY scripts/backup.sh /usr/local/bin/backup.sh
COPY docker/backup-loop.sh /usr/local/bin/backup-loop.sh
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/backup-loop.sh
USER postgres
ENV BACKUP_DIR=/backups UPLOADS_DIR=/data/uploads
ENTRYPOINT ["backup-loop.sh"]
