#!/usr/bin/env bash
# Affiche l'état du réseau Tailscale (lecture seule).
set -euo pipefail
umask 027

TS_BIN="$(command -v tailscale || echo /usr/bin/tailscale)"
exec "$TS_BIN" status
