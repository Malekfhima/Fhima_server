#!/usr/bin/env bash
# Envoie le backend de ce PC vers le serveur et y lance update-server.sh.
# Usage : bash backend/deploy/deploy.sh fhima@fhima.lleyn-frog.ts.net
set -euo pipefail

[[ $# -eq 1 ]] || { echo "usage: deploy.sh utilisateur@serveur" >&2; exit 64; }
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARCHIVE="$(mktemp --suffix=.tar.gz)"
trap 'rm -f "$ARCHIVE"' EXIT

tar -C "$ROOT" --exclude=.venv --exclude=__pycache__ --exclude=.pytest_cache --exclude='*.db*' \
  --exclude=.env -czf "$ARCHIVE" backend
echo "1/2 Envoi (mot de passe SSH)"
scp "$ARCHIVE" "$1:sentinel-update.tar.gz"
echo "2/2 Mise à jour (mot de passe SSH, puis sudo)"
# shellcheck disable=SC2016 # variables évaluées sur le serveur
ssh -t "$1" 'd=$(mktemp -d); tar -xzf ~/sentinel-update.tar.gz -C "$d" && rm -f ~/sentinel-update.tar.gz && sudo bash "$d/backend/deploy/update-server.sh"; rc=$?; rm -rf "$d"; exit $rc'
