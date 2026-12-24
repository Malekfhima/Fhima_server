#!/usr/bin/env bash
# Affiche l'état de Fail2ban et de chaque prison (lecture seule).
# fail2ban-client exige root : son socket est en 0700.
set -euo pipefail
umask 027
export LC_ALL=C

CLIENT=/usr/bin/fail2ban-client
STATUS="$("$CLIENT" status)"
printf '%s\n' "$STATUS"

JAILS="$(sed -n 's/.*Jail list:[[:space:]]*//p' <<<"$STATUS")"
IFS=', ' read -r -a NAMES <<<"$JAILS"
for name in "${NAMES[@]}"; do
  [[ "$name" =~ ^[A-Za-z0-9_.-]+$ ]] || continue
  "$CLIENT" status "$name" || true
done
