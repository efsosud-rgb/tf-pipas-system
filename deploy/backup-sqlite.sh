#!/usr/bin/env bash
# Backup do banco SQLite do TF Pipas System.
# Uso manual:  sudo /opt/tfpipas/app/deploy/backup-sqlite.sh
# Cron (todo dia às 03:00):  0 3 * * * /opt/tfpipas/app/deploy/backup-sqlite.sh >> /var/log/tfpipas-backup.log 2>&1
set -euo pipefail

SRC="/opt/tfpipas/app/backend/database/database.sqlite"
DEST_DIR="/var/backups/tfpipas"
KEEP_DAYS=30

if [ ! -f "$SRC" ]; then
  echo "[backup] ERRO: banco não encontrado em $SRC" >&2
  exit 1
fi

mkdir -p "$DEST_DIR"
STAMP="$(date +%F-%H%M%S)"
cp "$SRC" "$DEST_DIR/database-$STAMP.sqlite"
echo "[backup] OK: $DEST_DIR/database-$STAMP.sqlite"

# Remove backups com mais de KEEP_DAYS dias
find "$DEST_DIR" -name 'database-*.sqlite' -mtime +"$KEEP_DAYS" -delete
