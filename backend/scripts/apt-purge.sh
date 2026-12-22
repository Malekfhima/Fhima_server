#!/usr/bin/env bash
# Vide le cache des paquets APT.
set -euo pipefail
umask 027

export DEBIAN_FRONTEND=noninteractive
apt-get clean
echo "cache APT vidé"
