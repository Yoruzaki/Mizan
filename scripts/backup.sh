#!/bin/sh
set -eu
umask 077
while :; do
  node /scripts/archive.cjs backup "/backups/$(date -u +%Y%m%dT%H%M%SZ).dump.enc"
  if [ -n "${BACKUP_DAYS:-}" ] && [ "$BACKUP_DAYS" -gt 0 ]; then
    find /backups -maxdepth 1 -type f -name '20??????T??????Z.dump.enc' -mtime "+$BACKUP_DAYS" -delete
  fi
  sleep 86400
done
