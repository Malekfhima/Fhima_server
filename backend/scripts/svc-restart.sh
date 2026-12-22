#!/usr/bin/env bash
# Redémarre un service systemd de la liste blanche.
# Installé root:root 0750 dans /opt/sentinel/scripts, autorisé un par un dans sudoers.
set -euo pipefail
umask 027

if [[ $# -ne 1 ]]; then
  echo "usage: svc-restart.sh <ssh|docker|tailscaled|ufw>" >&2
  exit 64
fi

case "$1" in
  ssh) unit="ssh.service" ;;
  docker) unit="docker.service" ;;
  tailscaled) unit="tailscaled.service" ;;
  ufw) unit="ufw.service" ;;
  *)
    echo "service non autorisé" >&2
    exit 64
    ;;
esac

systemctl restart "$unit"
systemctl is-active --quiet "$unit"
echo "service $1 redémarré"
