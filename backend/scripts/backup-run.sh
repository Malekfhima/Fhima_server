#!/usr/bin/env bash
# Lance une sauvegarde restic pour un dépôt configuré dans /etc/sentinel/backup.d/<repo>.conf.
# Installé root:root 0750 dans /opt/sentinel/scripts.
# Source recommandée : /home/fhima (définie dans BACKUP_PATHS du fichier de configuration).
# Rétention : 7 jours, 4 semaines, 6 mois.
set -euo pipefail
umask 077

if [[ $# -ne 1 ]]; then
  echo "usage: backup-run.sh <repo>" >&2
  exit 64
fi

REPO_NAME="$1"
if [[ ! "$REPO_NAME" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$ ]]; then
  echo "nom de dépôt invalide" >&2
  exit 64
fi

CONF_DIR="${SENTINEL_BACKUP_CONF:-/etc/sentinel/backup.d}"
CONF_FILE="$CONF_DIR/$REPO_NAME.conf"
if [[ ! -f "$CONF_FILE" ]]; then
  echo "dépôt inconnu : $REPO_NAME" >&2
  exit 66
fi

# Le fichier de configuration est root:root 0600. Il définit :
#   RESTIC_REPOSITORY="<destination restic>"
#   RESTIC_PASSWORD_FILE="/etc/sentinel/restic-password"
#   BACKUP_PATHS=(/home/fhima)
#   MONGO_CONTAINERS=(eduhub-mongo)   # facultatif : bases exportées avant la sauvegarde
#   MONGO_DUMP_DIR="/var/backups/sentinel"
MONGO_CONTAINERS=()
# shellcheck disable=SC1090
source "$CONF_FILE"

if [[ -z "${RESTIC_REPOSITORY:-}" || -z "${RESTIC_PASSWORD_FILE:-}" ]]; then
  echo "configuration incomplète : $CONF_FILE" >&2
  exit 78
fi
if [[ ! -f "$RESTIC_PASSWORD_FILE" ]]; then
  echo "fichier de mot de passe restic absent : $RESTIC_PASSWORD_FILE" >&2
  exit 78
fi
# Le mot de passe restic doit être un fichier root 0600, jamais dans le code.
PASSWORD_STATE="$(stat -c '%u %a' "$RESTIC_PASSWORD_FILE")"
if [[ "$PASSWORD_STATE" != "0 600" ]]; then
  echo "mot de passe restic : root 0600 requis (état actuel : $PASSWORD_STATE)" >&2
  exit 77
fi
if [[ ${#BACKUP_PATHS[@]} -eq 0 ]]; then
  echo "BACKUP_PATHS vide : $CONF_FILE" >&2
  exit 78
fi

export RESTIC_REPOSITORY RESTIC_PASSWORD_FILE

# Une base MongoDB vit dans un volume Docker, hors de BACKUP_PATHS, et copier ses
# fichiers en marche donnerait une copie incohérente : l'exporter avec mongodump.
if [[ ${#MONGO_CONTAINERS[@]} -gt 0 ]]; then
  DUMP_DIR="${MONGO_DUMP_DIR:-/var/backups/sentinel}"
  install -d -m 0700 "$DUMP_DIR"
  trap 'rm -f -- "$DUMP_DIR"/*.archive' EXIT
  for container in "${MONGO_CONTAINERS[@]}"; do
    if ! docker exec "$container" mongodump --quiet --archive > "$DUMP_DIR/$container.archive" \
      || [[ ! -s "$DUMP_DIR/$container.archive" ]]; then
      echo "export MongoDB impossible : $container" >&2
      exit 74
    fi
  done
  BACKUP_PATHS+=("$DUMP_DIR")
fi

restic backup --tag sentinel "${BACKUP_PATHS[@]}"
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune

# Marqueur lu par l'API pour connaître la dernière réussite du timer quotidien.
STATUS_DIR="${SENTINEL_BACKUP_STATUS_DIR:-/var/lib/sentinel/backups}"
mkdir -p "$STATUS_DIR"
chmod 0755 "$STATUS_DIR"
date -u +%s > "$STATUS_DIR/$REPO_NAME.last-success"
chmod 0644 "$STATUS_DIR/$REPO_NAME.last-success"

echo "sauvegarde $REPO_NAME terminée"
