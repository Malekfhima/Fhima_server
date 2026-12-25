#!/usr/bin/env bash
# Installé dans l'image sous le nom de chaque script autorisé.
# Exécute le script d'origine dans les espaces de noms de l'hôte (PID 1) :
# systemctl, ufw, restic, docker… sont donc ceux du serveur.
set -euo pipefail

name="$(basename "$0")"
code="$(cat "/opt/sentinel/host-scripts/$name")"
exec nsenter --target 1 --mount --uts --ipc --net -- \
  /usr/bin/env -i HOME=/root LANG=C.UTF-8 \
  PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin \
  /bin/bash -c "$code" "$name" "$@"
