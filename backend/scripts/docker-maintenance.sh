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
    compose=(docker compose -p "$stack")
    if [[ -f "$STACKS_DIR/$stack/docker-compose.yml" ]]; then
      compose+=(-f "$STACKS_DIR/$stack/docker-compose.yml")
    else
      # Sinon : fichiers d'origine, notés par Compose sur les conteneurs de la stack.
      container="$(docker ps -aq --filter "label=com.docker.compose.project=$stack" | head -n 1)"
      [[ -n "$container" ]] || { echo "stack introuvable : $stack" >&2; exit 66; }
      label() { docker inspect --format "{{index .Config.Labels \"com.docker.compose.project.$1\"}}" "$container"; }
      compose+=(--project-directory "$(label working_dir)")
      IFS=',' read -r -a files <<<"$(label config_files)"
      for file in "${files[@]}"; do
        [[ -f "$file" ]] || { echo "fichier Compose absent : $file" >&2; exit 66; }
        compose+=(-f "$file")
      done
    fi
    # Les images construites sur place n'existent dans aucun registre : les ignorer.
    "${compose[@]}" pull --ignore-buildable --ignore-pull-failures
    "${compose[@]}" up -d
    echo "stack $stack mise à jour"
    ;;
  *)
    echo "action inconnue" >&2
    exit 64
    ;;
esac
