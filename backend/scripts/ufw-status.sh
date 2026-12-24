#!/usr/bin/env bash
# Affiche l'état détaillé du pare-feu UFW (lecture seule).
set -euo pipefail
umask 027
# UFW traduit sa sortie : le backend lit la version anglaise.
export LC_ALL=C

exec /usr/sbin/ufw status verbose
