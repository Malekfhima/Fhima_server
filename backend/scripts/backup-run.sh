#!/usr/bin/env bash
# Lance une sauvegarde restic pour un dépôt configuré dans /etc/sentinel/backup.d/<repo>.conf.
# Installé root:root 0750 dans /opt/sentinel/scripts.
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
#   RESTIC_REPOSITORY="/srv/backups/restic-nas"
#   RESTIC_PASSWORD_FILE="/etc/sentinel/restic-password"
#   BACKUP_PATHS=(/etc /srv/uploads /opt/sentinel/stacks)
# shellcheck disable=SC1090
source "$CONF_FILE"

if [[ -z "${RESTIC_REPOSITORY:-}" || -z "${RESTIC_PASSWORD_FILE:-}" ]]; then
  echo "configuration incomplète : $CONF_FILE" >&2
  exit 78
fi
export RESTIC_REPOSITORY RESTIC_PASSWORD_FILE

restic backup --tag sentinel "${BACKUP_PATHS[@]}"
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
echo "sauvegarde $REPO_NAME terminée"
