#!/usr/bin/env bash
# Teste la restauration d'un fichier témoin d'un dépôt restic dans un dossier temporaire.
# Le dossier temporaire est supprimé à la fin (succès ou échec).
# Installé root:root 0750 dans /opt/sentinel/scripts.
set -euo pipefail
umask 077

if [[ $# -ne 1 ]]; then
  echo "usage: backup-restore-test.sh <repo>" >&2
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
#   RESTORE_WITNESS="/home/fhima/sentinel-witness.txt"
# shellcheck disable=SC1090
source "$CONF_FILE"

if [[ -z "${RESTIC_REPOSITORY:-}" || -z "${RESTIC_PASSWORD_FILE:-}" ]]; then
  echo "configuration incomplète : $CONF_FILE" >&2
  exit 78
fi
if [[ -z "${RESTORE_WITNESS:-}" || "$RESTORE_WITNESS" != /* ]]; then
  echo "RESTORE_WITNESS doit être un chemin absolu dans $CONF_FILE" >&2
  exit 78
fi
if [[ ! -f "$RESTIC_PASSWORD_FILE" ]]; then
  echo "fichier de mot de passe restic absent : $RESTIC_PASSWORD_FILE" >&2
  exit 78
fi
PASSWORD_STATE="$(stat -c '%u %a' "$RESTIC_PASSWORD_FILE")"
if [[ "$PASSWORD_STATE" != "0 600" ]]; then
  echo "mot de passe restic : root 0600 requis (état actuel : $PASSWORD_STATE)" >&2
  exit 77
fi

export RESTIC_REPOSITORY RESTIC_PASSWORD_FILE

TMP_DIR="$(mktemp -d /tmp/sentinel-restore-test.XXXXXX)"
cleanup() {
  rm -rf -- "$TMP_DIR"
}
trap cleanup EXIT

if ! restic restore latest --target "$TMP_DIR" --include "$RESTORE_WITNESS" >/dev/null; then
  echo "échec de la restauration du fichier témoin" >&2
  exit 70
fi

RESTORED="$TMP_DIR$RESTORE_WITNESS"
if [[ ! -s "$RESTORED" ]]; then
  echo "fichier témoin absent ou vide après restauration : $RESTORE_WITNESS" >&2
  exit 71
fi
if [[ -f "$RESTORE_WITNESS" ]] && ! cmp -s -- "$RESTORE_WITNESS" "$RESTORED"; then
  echo "le fichier restauré diffère du fichier témoin actuel" >&2
  exit 72
fi

STATUS_DIR="${SENTINEL_BACKUP_STATUS_DIR:-/var/lib/sentinel/backups}"
mkdir -p "$STATUS_DIR"
chmod 0755 "$STATUS_DIR"
date -u +%s > "$STATUS_DIR/$REPO_NAME.last-restore-test"
chmod 0644 "$STATUS_DIR/$REPO_NAME.last-restore-test"

echo "restauration OK : $RESTORE_WITNESS"
