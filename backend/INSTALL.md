# Installation — Backend Sentinel Ubuntu

Cible : Ubuntu 24.04 LTS, un seul administrateur, accès Tailscale uniquement.
Toutes les commandes d'installation sont à lancer en root (ou via `sudo`).

## 1. Paquets requis

```bash
apt update
apt install -y python3 python3-venv python3-pip sqlite3 sudo \
  docker.io docker-compose-v2 tailscale ufw fail2ban \
  smartmontools restic curl ca-certificates
```

## 2. Utilisateur dédié `dashboard`

```bash
useradd --system --no-create-home --shell /usr/sbin/nologin --user-group dashboard
usermod -aG systemd-journal dashboard
# Ne PAS ajouter dashboard au groupe docker : Docker passe par le proxy.
```

## 3. Arborescence et permissions

```bash
install -d -o root -g root -m 0755 /opt/sentinel /opt/sentinel/scripts /opt/sentinel/deploy /opt/sentinel/stacks
install -d -o root -g root -m 0750 /etc/sentinel /etc/sentinel/backup.d
install -d -o dashboard -g dashboard -m 0700 /var/lib/sentinel
install -d -o dashboard -g dashboard -m 0750 /srv/uploads

# Code applicatif (root, non modifiable par le service)
cp -a backend /opt/sentinel/backend
chown -R root:root /opt/sentinel/backend
find /opt/sentinel/backend -name '__pycache__' -type d -prune -exec rm -rf {} +
rm -rf /opt/sentinel/backend/.venv /opt/sentinel/backend/.pytest_cache

# Environnement Python dans /opt/sentinel/venv (root, lecture seule pour dashboard)
python3 -m venv /opt/sentinel/venv
/opt/sentinel/venv/bin/pip install --upgrade pip
/opt/sentinel/venv/bin/pip install -r /opt/sentinel/backend/requirements.txt
chown -R root:root /opt/sentinel/venv
chmod -R a+rX,go-w /opt/sentinel/venv
```

Montage `/srv/uploads` sans exécution (dans `/etc/fstab`) :

```
# Si /srv/uploads est une partition dédiée (recommandé) :
UUID=xxxx /srv/uploads ext4 defaults,noexec,nosuid,nodev 0 2
```

Sans partition dédiée, ajouter `noexec,nosuid,nodev` sur `/srv` n'est pas
nécessaire : le backend ne fait qu'écrire et lire, jamais exécuter.

## 4. Configuration

```bash
install -o root -g root -m 0600 /opt/sentinel/backend/deploy/env.example /etc/sentinel/backend.env
# Générer APP_SECRET_KEY et l'insérer dans /etc/sentinel/backend.env :
python3 -c "import secrets; print('APP_SECRET_KEY=' + secrets.token_urlsafe(48))"
# Éditer ensuite : ALLOWED_STACKS, BACKUP_REPOS, MONITORED_SITES, etc.
```

## 5. Scripts privilégiés et sudoers

```bash
install -o root -g root -m 0750 /opt/sentinel/backend/scripts/*.sh /opt/sentinel/scripts/
chmod -R go-w /opt/sentinel/scripts /opt/sentinel/stacks

install -o root -g root -m 0440 /opt/sentinel/backend/deploy/sudoers.sentinel /etc/sudoers.d/sentinel
visudo -cf /etc/sudoers.d/sentinel
```

Adapter `/etc/sudoers.d/sentinel` aux stacks autorisées (`ALLOWED_STACKS`) et aux
dépôts de sauvegarde (`BACKUP_REPOS`) : une ligne exacte par argument, aucun joker.
Chaque stack doit être dans `/opt/sentinel/stacks/<nom>/docker-compose.yml`.

Configurer un dépôt de sauvegarde (exemple `/etc/sentinel/backup.d/restic-nas.conf`, mode 0600) :

```bash
RESTIC_REPOSITORY="/srv/backups/restic-nas"
RESTIC_PASSWORD_FILE="/etc/sentinel/restic-password"
BACKUP_PATHS=(/etc /srv/uploads /opt/sentinel/stacks)
```

## 6. Proxy Docker

```bash
install -o root -g root -m 0640 /opt/sentinel/backend/deploy/docker-compose.proxy.yml /opt/sentinel/deploy/
docker compose -f /opt/sentinel/deploy/docker-compose.proxy.yml up -d
curl -s http://127.0.0.1:2375/version | head -c 200
```

Vérifier que le port 2375 n'écoute que sur `127.0.0.1` (`ss -ltnp | grep 2375`).
L'image doit être épinglée par digest en production.

## 7. Migrations et création de l'administrateur

```bash
# En tant que dashboard, avec l'environnement de l'application :
sudo -u dashboard bash -c '
  set -a; . /etc/sentinel/backend.env; set +a
  cd /opt/sentinel/backend
  /opt/sentinel/venv/bin/alembic upgrade head
  /opt/sentinel/venv/bin/python -m app.cli create-admin --username admin
'
```

Le mot de passe est demandé sans écho (12 caractères minimum).
Après la première connexion, activer TOTP :

1. `GET /api/v1/auth/totp/setup` (session + `X-CSRF-Token`) → secret + 8 codes de secours.
2. Ajouter le secret dans l'application TOTP.
3. `POST /api/v1/auth/totp/confirm` avec un code à 6 chiffres.

Réinitialisation d'urgence (en root) :
`reset-password --username admin`, `disenroll-totp --username admin` via le même venv.

## 8. Service systemd

```bash
install -o root -g root -m 0644 /opt/sentinel/backend/deploy/sentinel-backend.service /etc/systemd/system/sentinel-backend.service
systemctl daemon-reload
systemctl enable --now sentinel-backend
systemctl status sentinel-backend
journalctl -u sentinel-backend -n 50 --no-pager
```

Contrôles :

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/api/v1/health   # 401 attendu
ss -ltnp | grep 8000                                                          # 127.0.0.1:8000 uniquement
```

Le service n'active pas `NoNewPrivileges=yes` : `sudo` en a besoin pour
exécuter les scripts root autorisés. Les autres protections systemd restent actives.

## 9. Publication HTTPS avec Tailscale Serve

```bash
# Backend API (préfixe /api conservé)
tailscale serve --bg --set-path /api http://127.0.0.1:8000
# Frontend React (build statique servi par un serveur local, ex. Caddy 127.0.0.1:4173)
tailscale serve --bg --set-path / http://127.0.0.1:4173
tailscale serve status
```

Le port 8000 et le proxy Docker 2375 restent sur `127.0.0.1`. Aucun port n'est
ouvert dans UFW pour le backend. Le cookie de session est `Secure`, `SameSite=Strict`,
`HttpOnly` ; l'appel depuis `https://<machine>.<tailnet>.ts.net` fonctionne sans CORS.

En développement, le frontend Vite proxifie l'API (même origine). Le proxy est
déjà dans vite.config.ts ; cible modifiable avec SENTINEL_API_TARGET :

```ts
server: {
  proxy: {
    '/api': {
      target: process.env.SENTINEL_API_TARGET || 'http://127.0.0.1:8000',
      changeOrigin: false,
    },
  },
}
```

Le client API (src/api/client.ts) garde le jeton CSRF en mémoire, l'envoie dans
X-CSRF-Token et revient à l'écran de connexion sur une réponse 401 AUTH_REQUIRED.
Seuls la connexion et la vue d'ensemble appellent l'API ; les autres écrans
affichent un bandeau « écran non branché » et des données statiques.

Rebuild du frontend et déploiement :

```bash
cd /opt/sentinel/frontend
npm ci
npm run build
sudo systemctl restart sentinel-frontend   # si un service sert dist/
# ou remplacer le dossier servi par Tailscale et relancer le proxy HTTP
```

## 10. Vérifications et tests

```bash
cd /opt/sentinel/backend
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest -q
```

Les tests utilisent une base SQLite temporaire, un dossier d'uploads temporaire et
simulent le proxy Docker et les scripts (aucune action réelle).

Contrôles manuels utiles après déploiement :

```bash
sudo -l -U dashboard          # uniquement les lignes sudoers attendues
ls -l /opt/sentinel/scripts   # root:root 0750, non modifiable par dashboard
id dashboard                  # pas de groupe docker, pas de sudo
journalctl -u sentinel-backend | grep -i Erreur
```

## 11. Limites connues

- `fail2ban-client` et `smartctl` peuvent exiger root : leurs endpoints renvoient
  alors `null` / `status: "unavailable"` avec un avertissement, sans erreur 500.
  UFW et Tailscale passent par des scripts root autorisés (sudoers).
- Les timers systemd et cron sont en lecture seule ; le dernier résultat cron est
  « Inconnu » (aucun historique fiable sans privilège).
- Les mises à jour APT sont en lecture seule (aucune installation depuis l'interface).
- En production, démarrer sans `APP_SECRET_KEY` valide (36+ caractères, différente de
  la valeur de développement) est refusé au démarrage.
