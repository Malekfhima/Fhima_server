# Installation — Backend Sentinel Ubuntu

Cible : Ubuntu 24.04 LTS, un seul administrateur, accès Tailscale uniquement.
Toutes les commandes d'installation sont à lancer en root (ou via `sudo`).

## 1. Paquets requis

```bash
apt update
apt install -y python3 python3-venv python3-pip sqlite3 sudo \
  docker.io docker-compose-v2 tailscale ufw fail2ban \
  smartmontools restic curl ca-certificates acl
```

Le bouton « Terminal » (administrateurs) ouvre `https://<même hôte>:8443`.
Installer ce terminal une fois Tailscale connecté :

```bash
sudo bash backend/deploy/install-terminal.sh
```

Le script installe ttyd et `sentinel-terminal.service`, à l'écoute sur
`127.0.0.1:7682` seulement, puis le publie en HTTPS sur 8443 avec Tailscale
Serve. Chaque session demande un compte Linux du serveur et son mot de passe.
Ne jamais lancer ttyd avec un shell ou tmux sans authentification, ni ouvrir
8443 dans UFW.

Si le navigateur affiche `ERR_CONNECTION_REFUSED`, relancer le script puis :

```bash
systemctl status sentinel-terminal
tailscale serve status        # doit montrer :8443 vers http://127.0.0.1:7682
journalctl -u sentinel-terminal -n 50 --no-pager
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
install -d -o root -g root -m 0755 /var/lib/sentinel/backups
install -d -o dashboard -g dashboard -m 0700 /var/lib/sentinel

# Racine de l'explorateur de fichiers : /home/fhima (UPLOADS_ROOT).
# Le service dashboard doit pouvoir lire et écrire dans /home/fhima.
# Les éléments cachés (.ssh, etc.) restent masqués et refusés par l'API.
setfacl -R -m u:dashboard:rwX -m d:u:dashboard:rwX /home/fhima
# Alternative possible : chown -R dashboard:dashboard /home/fhima
# Le service sentinel-backend.service utilise ProtectHome=false.

# Dépôt restic local (exemple ; adapter à la destination réelle) :
install -d -o root -g root -m 0700 /srv/backups/restic-fhima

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
# Éditer ensuite : UPLOADS_ROOT=/home/fhima, BACKUP_REPOS=fhima, ALLOWED_STACKS,
# MONITORED_SITES, etc. (UPLOADS_ROOT et BACKUP_REPOS=fhima sont les valeurs par défaut).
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
Chaque stack est lue dans `/opt/sentinel/stacks/<nom>/docker-compose.yml` ; à défaut, le fichier Compose avec lequel elle a été démarrée est utilisé.

Configurer les sauvegardes restic (source `/home/fhima`) :

```bash
# Mot de passe restic : fichier root 0600, jamais dans le code ni dans git.
install -o root -g root -m 0600 /dev/null /etc/sentinel/restic-password
head -c 32 /dev/urandom | base64 > /etc/sentinel/restic-password
chown root:root /etc/sentinel/restic-password
chmod 0600 /etc/sentinel/restic-password

# Configuration du dépôt. Copier le modèle et remplacer RESTIC_REPOSITORY
# par la destination réelle (À COMPLÉTER).
install -o root -g root -m 0600 \
  /opt/sentinel/backend/deploy/backup.d/fhima.conf.example \
  /etc/sentinel/backup.d/fhima.conf
# Contenu à adapter :
#   RESTIC_REPOSITORY="<DESTINATION_RESTIC>"   # ex. /srv/backups/restic-fhima
#   RESTIC_PASSWORD_FILE="/etc/sentinel/restic-password"
#   BACKUP_PATHS=(/home/fhima)
#   RESTORE_WITNESS="/home/fhima/sentinel-witness.txt"

# Fichier témoin du test de restauration :
printf 'temoin sentinel %s\n' "$(date -u +%FT%TZ)" > /home/fhima/sentinel-witness.txt
chown dashboard:dashboard /home/fhima/sentinel-witness.txt

# Initialiser le dépôt restic une seule fois (root) :
RESTIC_PASSWORD_FILE=/etc/sentinel/restic-password \
  RESTIC_REPOSITORY="<DESTINATION_RESTIC>" restic init

# Règle sudoers exacte pour le dépôt fhima (backup-run.sh et backup-restore-test.sh).
```

Rétention : 7 jours, 4 semaines, 6 mois (`restic forget --prune`).
Lancement manuel depuis l'écran Sauvegardes (bouton « Lancer une sauvegarde »)
ou en root : `/opt/sentinel/scripts/backup-run.sh fhima`.
Test de restauration : bouton « Tester la restauration » ou
`/opt/sentinel/scripts/backup-restore-test.sh fhima` (fichier témoin restauré
dans un dossier temporaire, puis dossier supprimé).
Aucun script ni fichier Compose exécuté en root ne doit se trouver sous
`/home/fhima` : ils vivent sous `/opt/sentinel`.

Timer systemd quotidien (02:30, Persistent=true) :

```bash
install -o root -g root -m 0644 /opt/sentinel/backend/deploy/sentinel-backup.service /etc/systemd/system/
install -o root -g root -m 0644 /opt/sentinel/backend/deploy/sentinel-backup.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now sentinel-backup.timer
systemctl list-timers sentinel-backup.timer
journalctl -u sentinel-backup -n 50 --no-pager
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

Sauvegarder la base SQLite AVANT toute migration :

```bash
# En root : copie cohérente de la base avant migration.
sqlite3 /var/lib/sentinel/dashboard.db \
  ".backup '/var/lib/sentinel/dashboard.db.bak-$(date +%F-%H%M%S)'"
chown dashboard:dashboard /var/lib/sentinel/dashboard.db.bak-* 2>/dev/null || true
ls -l /var/lib/sentinel/dashboard.db.bak-*
```

Puis migrer et créer l'administrateur :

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
exécuter les scripts root autorisés. `ProtectHome=false` est nécessaire car
`UPLOADS_ROOT=/home/fhima` : le service lit et écrit dans `/home/fhima`
(les éléments commençant par « . » sont masqués et refusés par l'API).
Les autres protections systemd restent actives. `RestrictAddressFamilies`
doit inclure `AF_NETLINK`, sinon `ip addr show` et `ufw-status.sh` échouent
avec le code 1 (socket netlink refusé).

Le timer de sauvegarde quotidienne est décrit à la section 5
(`sentinel-backup.timer`). Vérifier après activation :

```bash
systemctl status sentinel-backup.timer
systemctl start sentinel-backup.service   # essai manuel
journalctl -u sentinel-backup -n 50 --no-pager
```

## 9. Publication HTTPS avec Tailscale Serve

```bash
# Backend API (préfixe /api conservé)
tailscale serve --bg --set-path /api http://127.0.0.1:8000
# Frontend React (build statique servi par un serveur local, ex. Caddy 127.0.0.1:4173)
tailscale serve --bg --set-path / http://127.0.0.1:4173
tailscale serve status
```

Le port 8000 et le proxy Docker 2375 restent sur `127.0.0.1`. Aucun port n'est
ouvert dans UFW pour le backend. Le terminal web (section 1) est
publié en HTTPS sur 8443 ; le bouton « Terminal » (admin) ouvre
`https://<même hôte>:8443` dans un nouvel onglet. Le cookie de session est
`Secure`, `SameSite=Strict`, `HttpOnly` ; l'appel depuis
`https://<machine>.<tailnet>.ts.net` fonctionne sans CORS.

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

## Mettre à jour un serveur déjà installé

Depuis le PC de développement :

```bash
bash backend/deploy/deploy.sh <utilisateur>@<serveur>
```

`deploy.sh` envoie le backend puis lance `update-server.sh` en root : scripts et
sudoers en lecture seule (Fail2ban, UFW), dépôt restic `fhima`, backend (retour
automatique à l'ancienne version s'il ne répond pas) et terminal web. Les mots de
passe et les stacks personnalisées sont conservés. Le frontend n'est pas concerné.

## 10. Vérifications et tests

```bash
cd /opt/sentinel/backend
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest -q
```

Résultat attendu : 204 passed.

Les tests utilisent une base SQLite temporaire, un dossier d'uploads temporaire et
simulent le proxy Docker et les scripts (aucune action réelle). Les scripts root
sont vérifiés statiquement (bash -n, arguments validés, sudoers exact, aucun
script/Compose exécuté en root sous /home/fhima, mot de passe restic en 0600).

Contrôles manuels utiles après déploiement :

```bash
sudo -l -U dashboard          # uniquement les lignes sudoers attendues
ls -l /opt/sentinel/scripts   # root:root 0750, non modifiable par dashboard
id dashboard                  # pas de groupe docker, pas de sudo
journalctl -u sentinel-backend | grep -i Erreur
systemctl list-timers sentinel-backup.timer
ls -l /etc/sentinel/restic-password   # root:root 0600
ls -l /var/lib/sentinel/dashboard.db.bak-*  # sauvegarde avant migration
```

## 11. Limites connues

- `smartctl` peut exiger root : son endpoint renvoie
  alors `null` / `status: "unavailable"` avec un avertissement, sans erreur 500.
  Fail2ban, UFW et Tailscale passent par des scripts root autorisés (sudoers).
- Les timers systemd et cron sont en lecture seule ; le dernier résultat cron est
  « Inconnu » (aucun historique fiable sans privilège).
- Les mises à jour APT sont en lecture seule (aucune installation depuis l'interface).
- En production, démarrer sans `APP_SECRET_KEY` valide (36+ caractères, différente de
  la valeur de développement) est refusé au démarrage.
