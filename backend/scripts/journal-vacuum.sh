#!/usr/bin/env bash
# Réduit la taille du journal systemd.
set -euo pipefail
umask 027

MAX_SIZE="${SENTINEL_JOURNAL_MAX_SIZE:-250M}"
journalctl --vacuum-size="$MAX_SIZE"
journalctl --disk-usage
