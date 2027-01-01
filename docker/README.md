# Déploiement Docker sur le serveur

| Service | Rôle | Écoute |
| --- | --- | --- |
| `frontend` | site React + proxy `/api` (nginx) | `127.0.0.1:4173` |
| `backend` | API FastAPI | `127.0.0.1:8000` |
| `docker-proxy` | accès Docker limité (lecture, start/stop/restart) | `127.0.0.1:2375` |
| `init` | prépare et migre la base, puis s'arrête | aucune |

**Sécurité** : le backend administre l'hôte (systemd, UFW, restic…). Il tourne avec
l'utilisateur `dashboard`, mais en `privileged` + `pid: host` : root dans ce conteneur
équivaut à root sur le serveur. Ne jamais publier ces ports sur Internet.

## Si Sentinel est déjà installé avec systemd

Les deux versions utilisent les mêmes ports et la même base. Avant de commencer :

```bash
sudo systemctl disable --now sentinel-backend
sudo systemctl disable --now sentinel-frontend   # s'il existe
docker rm -f sentinel-docker-proxy               # recréé par ce compose
sudo grep APP_SECRET_KEY /etc/sentinel/backend.env
```

Reprendre **la même** `APP_SECRET_KEY` et les mêmes réglages dans `.env`, sinon TOTP et
les secrets chiffrés deviennent illisibles. La base `/var/lib/sentinel/dashboard.db` est
réutilisée ; son propriétaire devient `APP_UID`. Garder `sentinel-backup.timer` et le terminal.

## Installation

Prérequis : Ubuntu, Docker avec Compose v2 (`docker compose version`), Tailscale.
À lancer sur le serveur, à la racine du projet :

```bash
cp docker/env.example .env
chmod 600 .env
openssl rand -hex 32                              # → APP_SECRET_KEY
id -u fhima; id -g fhima                          # → APP_UID, APP_GID
getent group systemd-journal | cut -d: -f3        # → JOURNAL_GID
nano .env

docker compose up -d --build
docker compose ps

# Première installation seulement : créer le compte (12 caractères minimum)
docker compose exec backend python -m app.cli create-admin --username admin
```

Publication HTTPS dans le tailnet (nginx transmet lui-même `/api`) :

```bash
sudo tailscale serve --bg http://127.0.0.1:4173
tailscale serve status
```

Si `/api` était déjà publié vers le port 8000, cette règle peut rester.

## Ce qui reste sur le serveur

- Sauvegardes : restic, `/etc/sentinel/backup.d/fhima.conf` et le mot de passe
  (`backend/INSTALL.md`, section 5). Le timer quotidien utilise aussi
  `/opt/sentinel/scripts` sur l'hôte.
- Stacks : `/opt/sentinel/stacks/<nom>/docker-compose.yml` ; à défaut, le fichier Compose avec lequel la stack a été démarrée.
- Terminal web : `sudo bash backend/deploy/install-terminal.sh`.

## Au quotidien

```bash
docker compose logs -f backend
git pull && docker compose up -d --build          # mise à jour
docker compose down                               # arrêt (la base est conservée)
docker compose exec backend python -m app.cli reset-password --username admin
```

`backend/deploy/deploy.sh` et `update-server.sh` concernent l'installation systemd :
ne pas les utiliser avec Docker.
