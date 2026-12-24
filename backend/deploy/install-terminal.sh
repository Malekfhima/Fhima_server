#!/usr/bin/env bash
# Installe le terminal web ouvert par le bouton « Terminal » (https://<hôte>:8443).
# À lancer sur le serveur : sudo bash install-terminal.sh
# Peut être relancé sans risque.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UNIT="sentinel-terminal.service"
LOCAL_URL="http://127.0.0.1:7682"

fail() {
  echo "ERREUR : $*" >&2
  exit 1
}

[[ $EUID -eq 0 ]] || fail "à lancer avec sudo."
[[ -f "$HERE/$UNIT" ]] || fail "$UNIT doit être dans le même dossier que ce script."
command -v tailscale >/dev/null || fail "tailscale n'est pas installé."
tailscale status >/dev/null || fail "tailscale n'est pas connecté."

if [[ ! -x /usr/bin/ttyd ]]; then
  apt-get update
  apt-get install -y ttyd
fi
command -v curl >/dev/null || apt-get install -y curl

install -o root -g root -m 0644 "$HERE/$UNIT" "/etc/systemd/system/$UNIT"
systemctl daemon-reload
systemctl enable "$UNIT"
systemctl restart "$UNIT"

ready=0
for _ in {1..20}; do
  if curl -fsS -o /dev/null "$LOCAL_URL" 2>/dev/null; then
    ready=1
    break
  fi
  sleep 0.5
done
if [[ $ready -ne 1 ]]; then
  journalctl -u "$UNIT" -n 30 --no-pager >&2
  fail "ttyd ne répond pas sur $LOCAL_URL."
fi

# N'ajoute que le port 8443 : la publication existante sur 443 est conservée.
tailscale serve --bg --https=8443 "$LOCAL_URL"
tailscale serve status
echo "Terminal prêt. Connectez-vous avec un compte Linux du serveur et son mot de passe."
