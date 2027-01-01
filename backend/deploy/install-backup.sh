#!/usr/bin/env bash
# Configure la sauvegarde restic quotidienne « fhima », puis lance et vérifie la première.
# À lancer sur le serveur : sudo bash install-backup.sh
# Peut être relancé sans risque : mot de passe, configuration et dépôt existants sont conservés.
set -euo pipefail
umask 077

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS=/opt/sentinel/scripts
CONF=/etc/sentinel/backup.d/fhima.conf

fail() {
  echo "ERREUR : $*" >&2
  exit 1
}

[[ $EUID -eq 0 ]] || fail "à lancer avec sudo."
command -v restic >/dev/null || fail "restic n'est pas installé (apt install restic)."

install -d -o root -g root -m 0750 /etc/sentinel/backup.d
install -d -o root -g root -m 0755 "$SCRIPTS"
install -o root -g root -m 0750 "$HERE/../scripts/backup-run.sh" "$HERE/../scripts/backup-restore-test.sh" "$SCRIPTS/"
[[ -f "$CONF" ]] || install -o root -g root -m 0600 "$HERE/backup.d/fhima.conf.example" "$CONF"

# shellcheck disable=SC1090
source "$CONF"
export RESTIC_REPOSITORY RESTIC_PASSWORD_FILE
if [[ ! -s "$RESTIC_PASSWORD_FILE" ]]; then
  # Un nouveau mot de passe n'ouvrirait pas un dépôt déjà créé.
  [[ ! -e "$RESTIC_REPOSITORY/config" ]] || fail "dépôt existant mais mot de passe absent : $RESTIC_PASSWORD_FILE"
  head -c 32 /dev/urandom | base64 > "$RESTIC_PASSWORD_FILE"
fi
if [[ "$RESTIC_REPOSITORY" == /* && ! -e "$RESTIC_REPOSITORY/config" ]]; then
  install -d -o root -g root -m 0700 "$RESTIC_REPOSITORY"
  restic init
fi

"$SCRIPTS/backup-run.sh" fhima
"$SCRIPTS/backup-restore-test.sh" fhima

install -o root -g root -m 0644 "$HERE/sentinel-backup.service" "$HERE/sentinel-backup.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now sentinel-backup.timer

echo
echo "Sauvegarde quotidienne active (vers 02:30, heure du serveur). Dépôt : $RESTIC_REPOSITORY"
echo "Gardez une copie du mot de passe hors du serveur : sans lui, rien n'est récupérable."
echo "  sudo cat $RESTIC_PASSWORD_FILE"
