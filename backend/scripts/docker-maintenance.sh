#!/usr/bin/env bash
# Nettoyage Docker (sans les volumes) et mise à jour de stack Compose.
# Installé root:root 0750 dans /opt/sentinel/scripts.
set -euo pipefail
umask 027

STACKS_DIR="${SENTINEL_STACKS_DIR:-/opt/sentinel/stacks}"
ACTION="${1:-}"

case "$ACTION" in
  prune-images)
    docker image prune -af
    ;;
  prune-cache)
    docker builder prune -af
    ;;
  prune-all)
    docker image prune -af
    docker builder prune -af
    ;;
  stack-update)
    if [[ $# -ne 2 ]]; then
      echo "usage: docker-maintenance.sh stack-update <stack>" >&2
      exit 64
    fi
    stack="$2"
    if [[ ! "$stack" =~ ^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$ ]]; then
      echo "nom de stack invalide" >&2
      exit 64
    fi
    compose_file="$STACKS_DIR/$stack/docker-compose.yml"
    if [[ ! -f "$compose_file" ]]; then
      echo "stack introuvable : $stack" >&2
      exit 66
    fi
    docker compose -f "$compose_file" pull
    docker compose -f "$compose_file" up -d --remove-orphans
    echo "stack $stack mise à jour"
    ;;
  *)
    echo "action inconnue" >&2
    exit 64
    ;;
esac
