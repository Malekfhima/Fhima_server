#!/usr/bin/env bash
# Prépare /var/lib/sentinel, copie la base si une migration est nécessaire, puis migre.
# Lancé en root par le service « init », avant le backend.
set -euo pipefail

DATA=/var/lib/sentinel
DB="$DATA/dashboard.db"
as_app() { runuser -u dashboard -- "$@"; }

mkdir -p "$DATA/backups"
chown dashboard:dashboard "$DATA"
chmod 0700 "$DATA"
find "$DATA" -maxdepth 1 -type f -name 'dashboard.db*' -exec chown dashboard:dashboard {} +

if [[ -s "$DB" ]] && ! as_app alembic current | grep -q '(head)'; then
  copy="$DB.bak-$(date +%F-%H%M%S)"
  as_app python -c 'import sqlite3, sys
src, dst = map(sqlite3.connect, sys.argv[1:3])
src.backup(dst)' "$DB" "$copy"
  echo "Copie avant migration : $copy"
fi
as_app alembic upgrade head
echo "Base prête."
