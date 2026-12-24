#!/usr/bin/env bash
# Met à jour le backend installé et répare Fail2ban, UFW, sauvegardes et terminal.
# À lancer sur le serveur, depuis une copie du projet : sudo bash backend/deploy/update-server.sh
# Peut être relancé : mots de passe, dépôts et réglages existants sont conservés.
# Destination des sauvegardes : BACKUP_DEST=/chemin (défaut : /srv/backups/restic-fhima).
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP=/opt/sentinel/backend
SCRIPTS=/opt/sentinel/scripts
ENV_FILE=/etc/sentinel/backend.env
CONF=/etc/sentinel/backup.d/fhima.conf
PASSWORD_FILE=/etc/sentinel/restic-password
WITNESS=/home/fhima/sentinel-witness.txt
DEST="${BACKUP_DEST:-/srv/backups/restic-fhima}"
STAMP="$(date +%F-%H%M%S)"
PROBLEMS=()

step() { printf '\n== %s\n' "$*"; }
problem() {
  PROBLEMS+=("$*")
  echo "ATTENTION : $*" >&2
}
fail() {
  echo "ERREUR : $*" >&2
  exit 1
}
api_ready() {
  local code
  for _ in {1..30}; do
    # 401 : l'API répond et demande une session.
    code="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8000/api/v1/health || true)"
    [[ "$code" == 401 ]] && return 0
    sleep 1
  done
  return 1
}

[[ $EUID -eq 0 ]] || fail "à lancer avec sudo."
[[ -d "$APP" && -f "$ENV_FILE" ]] || fail "installation Sentinel introuvable ($APP, $ENV_FILE)."
[[ "$SRC" != "$APP" ]] || fail "à lancer depuis une copie du projet, pas depuis $APP."
[[ -d /home/fhima ]] || fail "/home/fhima n'existe pas."
id dashboard >/dev/null || fail "utilisateur dashboard absent."

step "Paquets"
MISSING=()
command -v fail2ban-client >/dev/null || MISSING+=(fail2ban)
[[ -x /usr/sbin/ufw ]] || MISSING+=(ufw)
command -v restic >/dev/null || MISSING+=(restic)
command -v curl >/dev/null || MISSING+=(curl)
if [[ ${#MISSING[@]} -gt 0 ]]; then
  apt-get update
  apt-get install -y "${MISSING[@]}"
fi
systemctl enable --now fail2ban || problem "Fail2ban ne démarre pas (journalctl -u fail2ban)."

step "Scripts et droits"
install -o root -g root -m 0750 "$SRC"/scripts/*.sh "$SCRIPTS/"
visudo -cf "$SRC/deploy/sudoers.sentinel-status"
install -o root -g root -m 0440 "$SRC/deploy/sudoers.sentinel-status" /etc/sudoers.d/sentinel-status
# Sans AF_NETLINK, UFW ne peut pas lire ses règles.
# Avec ProtectHome=yes, une sauvegarde lancée depuis l'interface verrait /home vide.
install -d -m 0755 /etc/systemd/system/sentinel-backend.service.d
printf '[Service]\nProtectHome=false\nRestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK\n' \
  > /etc/systemd/system/sentinel-backend.service.d/10-sentinel.conf

step "Sauvegardes"
if [[ ! -f "$PASSWORD_FILE" ]]; then
  (umask 077 && head -c 32 /dev/urandom | base64 > "$PASSWORD_FILE")
fi
chown root:root "$PASSWORD_FILE"
chmod 0600 "$PASSWORD_FILE"
if [[ ! -f "$CONF" ]]; then
  install -d -o root -g root -m 0750 /etc/sentinel/backup.d
  (umask 077 && cat > "$CONF" <<CONF_END
RESTIC_REPOSITORY="$DEST"
RESTIC_PASSWORD_FILE="$PASSWORD_FILE"
BACKUP_PATHS=(/home/fhima)
RESTORE_WITNESS="$WITNESS"
CONF_END
  )
fi
if [[ ! -s "$WITNESS" ]]; then
  printf 'temoin sentinel %s\n' "$(date -u +%FT%TZ)" > "$WITNESS"
  chown --reference=/home/fhima "$WITNESS"
fi

BACKUP_READY=1
REPOSITORY="$(sed -n 's/^RESTIC_REPOSITORY=//p' "$CONF" | tail -1 | tr -d "\"'")"
if [[ "$REPOSITORY" == /* && ! -f "$REPOSITORY/config" ]]; then
  install -d -o root -g root -m 0700 "$REPOSITORY"
  NEED="$(du -skx /home/fhima | cut -f1)"
  FREE="$(df -Pk "$REPOSITORY" | awk 'NR==2 {print $4}')"
  if ((FREE < NEED + NEED / 10)); then
    BACKUP_READY=0
    problem "Espace insuffisant dans $REPOSITORY : $((NEED / 1048576)) Go à sauvegarder, $((FREE / 1048576)) Go libres."
  else
    RESTIC_REPOSITORY="$REPOSITORY" RESTIC_PASSWORD_FILE="$PASSWORD_FILE" restic init
  fi
fi

# Ne garde que les dépôts réellement configurés, puis ajoute fhima.
CURRENT="$(sed -n 's/^BACKUP_REPOS=//p' "$ENV_FILE" | tail -1 | tr -d "\"' ")"
KEPT=()
IFS=',' read -r -a NAMES <<<"$CURRENT"
for name in "${NAMES[@]}"; do
  if [[ -n "$name" && "$name" != fhima && -f "/etc/sentinel/backup.d/$name.conf" ]]; then
    KEPT+=("$name")
  fi
done
KEPT+=(fhima)
NEW="$(IFS=,; echo "${KEPT[*]}")"
if [[ "$CURRENT" != "$NEW" ]]; then
  cp -a "$ENV_FILE" "$ENV_FILE.bak-$STAMP"
  if grep -q '^BACKUP_REPOS=' "$ENV_FILE"; then
    sed -i "s/^BACKUP_REPOS=.*/BACKUP_REPOS=$NEW/" "$ENV_FILE"
  else
    printf '\nBACKUP_REPOS=%s\n' "$NEW" >> "$ENV_FILE"
  fi
  echo "BACKUP_REPOS : ${CURRENT:-vide} -> $NEW"
fi

step "Backend"
rm -rf "$APP.new"
mkdir "$APP.new"
tar -C "$SRC" --exclude=.venv --exclude=__pycache__ --exclude=.pytest_cache --exclude='*.db*' -cf - . \
  | tar -C "$APP.new" -xf -
chown -R root:root "$APP.new"
chmod -R u=rwX,go=rX "$APP.new"
mv "$APP" "$APP.bak-$STAMP"
mv "$APP.new" "$APP"
systemctl daemon-reload
systemctl restart sentinel-backend || true
if ! api_ready; then
  journalctl -u sentinel-backend -n 30 --no-pager >&2 || true
  mv "$APP" "$APP.echec-$STAMP"
  mv "$APP.bak-$STAMP" "$APP"
  systemctl restart sentinel-backend || true
  fail "le nouveau backend ne répond pas ; l'ancienne version est rétablie."
fi
echo "Backend à jour. Ancienne version : $APP.bak-$STAMP"

step "Sauvegarde quotidienne"
install -o root -g root -m 0644 "$SRC"/deploy/sentinel-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload
if [[ $BACKUP_READY -eq 1 ]]; then
  systemctl enable --now sentinel-backup.timer
  systemctl start --no-block sentinel-backup.service
  echo "Première sauvegarde lancée en arrière-plan."
fi

if ! (
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
  cd "$APP"
  runuser -u dashboard -- /opt/sentinel/venv/bin/alembic current 2>/dev/null | grep -q '(head)'
); then
  problem "Base de données pas à la dernière version : voir INSTALL.md, section 7."
fi

step "Vérifications avec le compte et les restrictions du service"
for name in fail2ban-status ufw-status; do
  if systemd-run --quiet --wait --pipe --uid=dashboard \
    -p ProtectSystem=full -p PrivateTmp=yes -p ProtectKernelTunables=yes \
    -p ProtectKernelModules=yes -p ProtectControlGroups=yes \
    -p "RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK" \
    sudo -n "$SCRIPTS/$name.sh"; then
    echo "$name : OK"
  else
    problem "$name.sh échoue (détail ci-dessus)."
  fi
done

step "Terminal web"
bash "$SRC/deploy/install-terminal.sh" || problem "Terminal web non installé (détail ci-dessus)."

step "Résultat"
if [[ ${#PROBLEMS[@]} -gt 0 ]]; then
  printf 'À régler : %s\n' "${PROBLEMS[@]}"
  exit 2
fi
echo "Tout est en place."
