#!/usr/bin/env bash
# Affiche l'état détaillé du pare-feu UFW (lecture seule).
set -euo pipefail
umask 027

exec /usr/sbin/ufw status verbose
