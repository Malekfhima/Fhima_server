# Sentinel Ubuntu — Backend : architecture et contrat d'API

Statut : proposition à valider. Aucun code applicatif n'est encore écrit.

## 1. Vue d'ensemble

```
Tailscale (HTTPS, tailnet uniquement)
        │
        ▼
Tailscale Serve :443
   ├── /            → frontend React (statique, ex. Caddy 127.0.0.1:4173)
   └── /api/        → FastAPI 127.0.0.1:8000 (uvicorn, 1 worker)
                          │
     ┌────────────────────┼───────────────────────┬─────────────────────┐
     ▼                    ▼                       ▼                     ▼
 SQLite (WAL)     docker-socket-proxy      scripts root via sudo    journald (groupe
 /var/lib/…       (127.0.0.1:2375,         (whitelist sudoers)      systemd-journal)
                  127.0.0.1:2376)
```

- Le backend n'écoute que sur `127.0.0.1:8000`. Aucun accès réseau direct.
- Service systemd : utilisateur `dashboard`, hors groupe `docker`. `NoNewPrivileges=yes` est volontairement omis : `sudo` en a besoin pour les scripts root.
- Docker : uniquement via `docker-socket-proxy` (HTTP sur 127.0.0.1).
  Variables proxy : `CONTAINERS=1`, `IMAGES=1`, `LOG=1`, `NETWORKS=1`, `INFO=1`,
  `POST=0`, `ALLOW_START=1`, `ALLOW_STOP=1`, `ALLOW_RESTARTS=1`.
  Le proxy est un conteneur root du compose ; aucun volume monté, lecture seule du socket.
- Actions privilégiées : scripts dans `/opt/sentinel/scripts/`, `root:root 0750`,
  le groupe `dashboard` n'a que le droit d'exécution. Chaque script est autorisé
  un par un dans `/etc/sudoers.d/sentinel` avec la ligne de commande exacte
  (pas de joker, pas de `NOPASSWD: ALL`). Le backend valide les arguments avant appel.
- `subprocess.run(argv_liste, shell=False, timeout=…)` partout. Jamais de shell.

## 2. Arborescence

```
backend/
├── ARCHITECTURE.md
├── pyproject.toml
├── alembic.ini
├── migrations/                 # Alembic (env.py + versions/)
├── app/
│   ├── main.py                 # création app, montage /api/v1, gestion erreurs, OpenAPI
│   ├── config.py               # pydantic-settings (lecture .env, jamais exposé)
│   ├── db.py                   # moteur SQLAlchemy, session
│   ├── deps.py                 # get_session, require_auth, require_csrf
│   ├── errors.py               # AppError + format d'erreur uniforme
│   ├── cli.py                  # création admin, reset mot de passe, régénération secours
│   ├── security/
│   │   ├── passwords.py        # Argon2id
│   │   ├── totp.py             # pyotp, codes de secours
│   │   ├── sessions.py         # cookie HttpOnly/Secure/Strict, expiration, révocation
│   │   ├── csrf.py             # jeton lié à la session, en-tête X-CSRF-Token
│   │   ├── rate_limit.py       # limitation des tentatives de connexion
│   │   └── audit.py            # écriture du journal d'audit
│   ├── models/                 # SQLAlchemy : user, session, audit, metric, alert, job, setting
│   ├── schemas/                # Pydantic : requêtes/réponses par module
│   ├── routers/                # auth, metrics, docker, services, maintenance, backups,
│   │                           # updates, storage, security, sites, tasks, files, commands,
│   │                           # alerts, settings, audit, events (SSE)
│   ├── integrations/           # docker_proxy, sudo_runner, journald, smartctl, apt,
│   │                           # fail2ban, ss/ufw, tls_probe, timers, notify
│   └── services/               # metrics_collector, alerts_engine, jobs, sse, files
├── scripts/                    # scripts root exécutables via sudo (voir §7)
├── deploy/
│   ├── sentinel-backend.service
│   ├── docker-compose.proxy.yml
│   ├── sudoers.sentinel
│   └── env.example
├── tests/
│   ├── conftest.py
│   ├── test_security_auth.py   # contournement session, CSRF, accès aux routes, secrets
│   └── test_*.py               # un fichier par module (fichiers : chemins, symlinks, quota)
└── INSTALL.md                  # guide d'installation
```

## 3. Modèle de données (SQLite + Alembic)

| Table | Contenu clé |
|---|---|
| `users` | `id`, `username`, `password_hash` (Argon2id), `totp_secret`, `totp_enabled`, `created_at` |
| `backup_codes` | `id`, `user_id`, `code_hash`, `used_at` |
| `sessions` | `id`, `token_hash`, `user_id`, `created_at`, `expires_at`, `ip`, `user_agent`, `revoked_at` (jeton CSRF dérivé par HMAC du jeton de session, non stocké) |
| `login_attempts` | `id`, `ip`, `username`, `success`, `created_at` (limitation + audit) |
| `audit_log` | `id`, `ts`, `actor`, `category`, `action`, `target`, `result` (`success`/`warning`/`error`), `ip`, `detail` |
| `metric_samples` | `ts`, `cpu_pct`, `load1/5/15`, `ram_pct`, `ram_used_mb`, `ram_total_mb`, `swap_pct`, `net_rx_bps`, `net_tx_bps`, `temp_c`, `disks_json` |
| `metric_rollups` | `bucket_start`, `resolution` (`5m`/`1h`), `metric`, `avg`, `min`, `max`, `count` |
| `alerts` | `id`, `code`, `severity`, `title`, `description`, `source`, `created_at`, `acked_at`, `active` |
| `jobs` | `id`, `type`, `target`, `status`, `progress`, `message`, `started_at`, `ended_at`, `result_json`, `actor` |
| `settings` | `key`, `value_json` (seuils, silence, chat ID, webhook chiffré, e-mail) |
| `backup_runs` | `id`, `ts`, `target`, `status`, `size_bytes`, `duration_s`, `message` |
| `command_runs` | `id`, `ts`, `command_id`, `command_line`, `actor`, `exit_code`, `duration_ms`, `output` |

Règles :
- Aucun secret n'est renvoyé par l'API. Les webhooks/mots de passe SMTP sont
  stockés chiffrés (Fernet, clé `APP_SECRET_KEY`) et renvoyés sous forme `{"configured": true}`.
- Purge : échantillons bruts conservés 24 h, agrégats 5 min 7 j, agrégats 1 h 30 j.
  Tâche de purge horaire intégrée au collecteur.
- Le collecteur échoue proprement (log + métrique manquante) si une source est indisponible.

## 4. Sécurité

- **Mot de passe** : Argon2id (paramètres par défaut `argon2-cffi`), longueur min. 12 caractères à la création.
- **TOTP** : secret généré à l'initialisation (CLI), vérification `pyotp`, fenêtre ±1 pas, anti-rejeu par dernier pas utilisé. 8 codes de secours à usage unique, hachés.
- **Session** : jeton aléatoire 256 bits ; seul son SHA-256 est en base. Cookie `sid`
  `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=SESSION_TTL` (12 h par défaut, glissante).
  Révocation à la déconnexion, expiration et changement de mot de passe.
- **CSRF** : jeton lié à la session, renvoyé par `/auth/me`, exigé dans `X-CSRF-Token`
  pour toute méthode non-GET/HEAD/OPTIONS. Comparaison en temps constant. Les requêtes SSE (GET) n'exposent aucun secret sans cookie valide.
- **Limitation connexion** : max 5 échecs par IP et par compte sur 15 min, puis blocage 15 min (table `login_attempts`). Réponse générique `AUTH_INVALID_CREDENTIALS` (pas de distinction compte/IP). Délai constant.
- **Contrôle d'accès** : dépendance globale `require_auth` sur le routeur `/api/v1` ;
  seule `POST /api/v1/auth/login` est publique. `GET /api/v1/health` exige aussi une session.
- **Entrées** : validation Pydantic stricte. Chemins fichiers : `Path.resolve()` + vérification
  d'appartenance à `/srv/uploads` + refus des liens symboliques. Upload : taille max par fichier
  et quota global configurables. Aucune exécution, `noexec` attendu sur le montage.
- **Injection** : `subprocess` en liste, `shell=False`, timeouts, en-têtes de sortie bornés.
  Journaux servis en texte brut (jamais de rendu HTML).
- **En-têtes HTTP** : `Cache-Control: no-store` sur l'API, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, HSTS côté Tailscale.
- **Audit** : chaque connexion, échec, action (Docker, services, maintenance, fichiers,
  commandes, alertes, paramètres) est écrite dans `audit_log` avant la réponse.

## 5. Contrat d'API

Préfixe : `/api/v1`. JSON UTF-8. Documentation OpenAPI sur `/api/openapi.json`
(protégée comme le reste ; schéma accessible en dev).

### 5.1 Formats uniformes

Succès objet/ liste :
```json
{ "data": { ... } }
{ "data": [ ... ], "meta": { "total": 42, "limit": 50, "offset": 0 } }
```

Erreur (tous les codes HTTP 4xx/5xx) :
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Requête invalide.", "details": {} } }
```

Codes principaux : `AUTH_REQUIRED`, `AUTH_INVALID_CREDENTIALS`, `AUTH_TOTP_REQUIRED`,
`AUTH_TOTP_INVALID`, `AUTH_LOCKED`, `CSRF_INVALID`, `FORBIDDEN`, `NOT_FOUND`,
`VALIDATION_ERROR`, `CONFLICT`, `JOB_ALREADY_RUNNING`, `NOT_CONFIGURED`,
`SOURCE_UNAVAILABLE`, `RATE_LIMITED`, `INTERNAL_ERROR`.

Dates ISO 8601 UTC. Unités explicites dans les noms (`_pct`, `_mb`, `_bytes`, `_s`, `_bps`).

### 5.2 Authentification (`/auth`)

| Méthode | Route | Corps / params | Réponse |
|---|---|---|---|
| POST | `/auth/login` | `{username, password, totp_code?, backup_code?}` | `{user, csrf_token}` + cookie `sid` |
| POST | `/auth/logout` | — | `204` |
| GET | `/auth/me` | — | `{user, csrf_token, totp_enabled}` |
| GET | `/auth/totp/setup` | — | `{secret_uri, secret, backup_codes}` (enrôlement, session requise) |
| POST | `/auth/totp/confirm` | `{totp_code}` | `{totp_enabled: true}` |
| POST | `/auth/backup-codes/regenerate` | `{password, totp_code}` | `{backup_codes}` |
| POST | `/auth/password` | `{current_password, new_password}` | `204` |

Connexion : 3 échecs 401 → `AUTH_INVALID_CREDENTIALS` ; compte verrouillé → 423 `AUTH_LOCKED`.
Le premier enrôlement TOTP se fait par CLI (`python -m app.cli create-admin`).

### 5.3 Métriques (`/metrics`) et flux SSE (`/events`)

| Méthode | Route | Description |
|---|---|---|
| GET | `/metrics/current` | CPU, load, RAM, swap, partitions, température, réseau, uptime |
| GET | `/metrics/history?range=24h\|7d\|30d&metric=cpu` | Points agrégés `{ts, avg, min, max, count}` |
| GET | `/events/metrics` | SSE `text/event-stream`, événement `metrics` toutes les 5 s |
| GET | `/events/logs?source=journal\|docker&unit=\|container=&tail=100` | SSE lignes de journal (whitelists) |
| GET | `/events/jobs/{id}` | SSE progression d'une tâche de fond |

Exemple `current` :
```json
{ "data": {
  "ts": "2026-12-22T13:00:00Z", "uptime_s": 3671520,
  "cpu": { "pct": 28.4, "cores": 8, "load1": 0.42, "load5": 0.58, "load15": 0.51 },
  "memory": { "ram_pct": 61.9, "ram_used_mb": 20275, "ram_total_mb": 32768,
              "swap_pct": 5.0, "swap_used_mb": 410, "swap_total_mb": 8192 },
  "temperature": { "cpu_c": 54.0, "nvme_c": 41.0 },
  "network": { "iface": "eno1", "rx_bps": 14200000, "tx_bps": 6800000 },
  "partitions": [ { "mount": "/var/lib/docker", "used_pct": 86.9, "used_bytes": 130567, "total_bytes": 150323 } ]
} }
```

### 5.4 Docker (`/docker`)

| Méthode | Route | Description |
|---|---|---|
| GET | `/docker/stacks` | Conteneurs groupés par projet Compose : nom, image, état, santé, ports, CPU %, mémoire, stack |
| POST | `/docker/containers/{id}/start` | Démarre (id = id complet ou nom, liste blanche de stacks) |
| POST | `/docker/containers/{id}/stop` | Arrête (corps `{confirm: true}` pour les services critiques) |
| POST | `/docker/containers/{id}/restart` | Redémarre |
| GET | `/docker/containers/{id}/logs?tail=100` | 100 dernières lignes (max 1000), lecture seule |
| GET | `/docker/stacks/{stack}/update` info | Voir maintenance : mise à jour via tâche de fond |

Stats et inspection passent par le proxy. Aucun `exec`, aucune création de conteneur.

### 5.5 Services système (`/services`)

Whitelist fixe : `ssh`, `docker`, `tailscaled`, `ufw`.

| Méthode | Route | Description |
|---|---|---|
| GET | `/services` | État, sous-état, durée, mémoire pour chaque service de la liste blanche |
| POST | `/services/{name}/restart` | `{confirm: true}` pour `ssh`, `docker`, `tailscaled`, `ufw` ; script sudo |
| GET | `/services/{name}/logs?lines=50..500` | Journald (lecture groupe `systemd-journal`) |

Nom hors liste blanche → `404 NOT_FOUND`.

### 5.6 Maintenance et tâches de fond (`/maintenance`, `/jobs`)

Toutes les actions longues renvoient `202` avec un objet job. Un seul job actif par clé
(`prune`, `backup`, `stack:<nom>`) ; sinon `409 JOB_ALREADY_RUNNING`.

| Méthode | Route | Corps | Job |
|---|---|---|---|
| POST | `/maintenance/docker/prune` | `{scope: "images"\|"cache"\|"all", confirm: true}` | Sans volumes (`--volumes=false`) |
| POST | `/maintenance/apt/purge` | `{confirm: true}` | `apt-get clean` via script |
| POST | `/maintenance/journal/vacuum` | `{confirm: true}` | `journalctl --vacuum-size=…` via script |
| POST | `/maintenance/stacks/{stack}/update` | `{confirm: true}` | `docker compose pull && up -d` (stack en liste blanche) |
| POST | `/maintenance/backups/run` | `{confirm: true}` | Script `restic` |
| GET | `/jobs/{id}` | — | `{id, type, target, status, progress, message, started_at, ended_at, result}` |
| GET | `/jobs?active=true` | — | Jobs en cours/récents |

Statuts : `queued`, `running`, `success`, `failed`. Progression lue depuis la sortie du script.

### 5.7 Exploration système (lecture seule)

| Module | Route | Contenu |
|---|---|---|
| Sauvegardes | `GET /backups/repos`, `GET /backups/runs?limit=50` | Dépôts (nom, état, dernier test), historique |
| Mises à jour | `GET /updates` | Paquets APT (nom, version installée/cible, sécurité), `reboot_required` |
| Disques / SMART | `GET /storage/disks` | Disques physiques SMART (modèle, état, °C, usure), partitions (usage, tendance 7 j, saturation) |
| Sécurité | `GET /security` | Échecs SSH 24 h, IP bannies Fail2ban, ports ouverts (`ss`/`ufw`), état UFW |
| Sites et TLS | `GET /sites` | Domaines configurés : état, latence, jours avant expiration TLS |
| Tâches | `GET /tasks` | Timers systemd et cron : nom, type, planification, dernier résultat, prochaine exécution |

Les listes à configurer (domaines surveillés, dépôts restic, montages) viennent de `.env`/`settings`.
Une source indisponible renvoie `200` avec un élément marqué `"status": "unavailable"` (jamais un secret).

### 5.8 Fichiers (`/files`) — confinement `/srv/uploads`

| Méthode | Route | Description |
|---|---|---|
| GET | `/files?path=/srv/uploads/...` | Liste d'un dossier (nom, taille, droits, mtime, type) |
| POST | `/files/folders` | `{path, name}` création de dossier |
| POST | `/files/upload?path=...` | Multipart, plusieurs fichiers ; quota global et taille max vérifiés avant écriture |
| GET | `/files/download?path=...` | Téléchargement (Content-Disposition: attachment) |
| DELETE | `/files?path=...` | Suppression fichier ou dossier vide |

Règles : chemin normalisé, refus de `..`, refus des liens symboliques (composants et cible),
refus de sortir de la racine (403), nom de dossier validé `[A-Za-z0-9._-]{1,64}`.
Aucune exécution, aucun `chmod` arbitraire.

### 5.9 Commandes prédéfinies (`/commands`)

| Méthode | Route | Corps | Sortie |
|---|---|---|---|
| GET | `/commands` | — | Catalogue (id, libellé, paramètres attendus) |
| POST | `/commands/run` | `{id, params}` | `{execution}` (code, durée, sortie texte, horodatage) |
| GET | `/commands/history?limit=50` | — | Historique des exécutions |

Catalogue fermé :
- `journalctl` : `service` ∈ {`docker`, `ssh`, `tailscaled`, `ufw`}, `lines` ∈ 10..500
- `df` : `partition` ∈ liste blanche des montages (`/`, `/var/lib/docker`, `/mnt/nas-data`)
- `docker-ps` : aucun paramètre
- `ufw-status`, `tailscale-status` : aucun paramètre

Tout autre id ou paramètre → `422 VALIDATION_ERROR`. Timeout 10 s, sortie tronquée (64 Ko),
code retour non nul renvoyé avec `exit_code` et `result: "error"`.

### 5.10 Alertes et paramètres (`/alerts`, `/settings`)

| Méthode | Route | Description |
|---|---|---|
| GET | `/alerts?include_acknowledged=false` | Alertes actives (disque > seuil, RAM > seuil, service arrêté, test restauration ancien) |
| POST | `/alerts/{id}/ack` | Acquittement (audité) |
| GET | `/settings/notifications` | Seuils, silence, `telegram.configured/chat_id`, `discord.configured`, `email.configured` |
| PUT | `/settings/notifications` | Mise à jour ; champs secrets en écriture seule (`telegram_token`, `discord_webhook`, `smtp_password` jamais relus) |
| POST | `/settings/notifications/test` | `{channel: "telegram"\|"discord"\|"email"}` envoi de test |

Moteur d'alertes : boucle périodique (30 s), hystérésis/anti-spam, périodes de silence
(sauf `always_notify_critical`). Signal périodique sortant (heartbeat HTTP vers URL de
surveillance externe, chaque minute, configurée dans `.env`) : aucune route publique.

### 5.11 Journal d'audit (`/audit`)

`GET /audit?limit=50&offset=0&category=&result=` → entrées triées par date décroissante.
Champs : `id, ts, actor, category, action, target, result, result_label, ip`.

### 5.12 Santé

`GET /api/v1/health` (session requise) → `{status: "ok", version, db: "ok", collector_age_s}`.

## 6. Configuration (`.env.example`)

```
APP_ENV=production
APP_SECRET_KEY=            # 32+ octets, chiffrement des secrets + signature
DATABASE_URL=sqlite:////var/lib/sentinel/dashboard.db
BIND_HOST=127.0.0.1
BIND_PORT=8000
SESSION_TTL_HOURS=12
COOKIE_SECURE=true
DOCKER_PROXY_URL=http://127.0.0.1:2375
UPLOADS_ROOT=/srv/uploads
MAX_UPLOAD_MB=2048
UPLOADS_QUOTA_GB=50
ALLOWED_STACKS=immich,traefik,nextcloud
ALLOWED_SERVICES=ssh,docker,tailscaled,ufw
ALLOWED_PARTITIONS=/,/var/lib/docker,/mnt/nas-data
MONITORED_SITES=https://photos.home.arpa,https://vault.home.arpa
BACKUP_REPOS=restic-nas-local,b2-offsite-eu
HEARTBEAT_URL=
HEARTBEAT_INTERVAL_S=60
METRICS_INTERVAL_S=5
ALERT_DISK_PCT=85
ALERT_RAM_PCT=90
TELEGRAM_BOT_TOKEN=
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
```

## 7. Scripts root et sudoers

| Script (`/opt/sentinel/scripts/`) | Rôle | Arguments acceptés |
|---|---|---|
| `svc-restart.sh` | `systemctl restart` d'un service | nom ∈ whitelist, vérifié dans le script |
| `docker-maintenance.sh` | prune ciblé, `compose pull/up -d` d'une stack | action + stack ∈ whitelist |
| `backup-run.sh` | lance restic sur un dépôt | dépôt ∈ whitelist |
| `apt-purge.sh` | `apt-get clean` | aucun |
| `journal-vacuum.sh` | `journalctl --vacuum-size=250M` | aucun |
| `ufw-status.sh` | `ufw status verbose` (lecture) | aucun |
| `tailscale-status.sh` | `tailscale status` (lecture) | aucun |

Règles : `root:root`, `0750` (groupe `dashboard` en lecture/exécution), `set -euo pipefail`,
répertoire du script non modifiable par `dashboard`. Sudoers :
```
dashboard ALL=(root) NOPASSWD: /opt/sentinel/scripts/svc-restart.sh ssh
dashboard ALL=(root) NOPASSWD: /opt/sentinel/scripts/svc-restart.sh docker
...
```
Une ligne exacte par argument autorisé. Pas de joker.

## 8. Tests

- `pytest` + `TestClient` FastAPI, SQLite temporaire, fixtures qui simulent le proxy Docker
  et les scripts (réponses prédéfinies).
- `tests/security/` : contournement de session (cookie absent/expiré/falsifié), CSRF absent ou
  faux, injection d'id de conteneur/service, arguments shell (`;`, `$()`, `--help`), traversée
  de chemin (`../`, symlinks, encodage), upload trop volumineux, quota, absence de fuite de
  secrets, énumération de comptes, force brute et verrouillage, code TOTP rejoué,
  code de secours réutilisé.
- Chaque module est livré avec ses tests ; seuls les tests réellement exécutés sont annoncés.

## 9. Ordre de développement proposé

1. Socle : config, DB, erreurs uniformes, migrations, audit, OpenAPI.
2. Authentification (Argon2, TOTP, secours, session, CSRF, limitation) + tests.
3. Métriques + collecteur, agrégation, purge, SSE + tests.
4. Docker via proxy + whitelists + tests.
5. Services, maintenance/jobs, scripts et sudoers + tests.
6. Sauvegardes, mises à jour, disques/SMART, sécurité, sites/TLS, tâches + tests.
7. Fichiers + tests de confinement.
8. Commandes prédéfinies + tests.
9. Alertes, notifications, heartbeat.
10. Déploiement : unité systemd, compose proxy, `.env.example`, `INSTALL.md`, tests de bout en bout.

## 10. Décisions appliquées (implémentation livrée)

- Connexion en une étape : `{username, password, totp_code?, backup_code?}`.
- Base SQLite par défaut dans `/var/lib/sentinel/dashboard.db` (variable `DATABASE_URL`).
- Secrets de notification chiffrés en base (Fernet dérivé de `APP_SECRET_KEY`) et en écriture seule.
- Backend API seul ; le frontend React est servi à côté et Tailscale Serve route `/api`.
- Mises à jour APT en lecture seule.
- CSRF : jeton dérivé `HMAC(APP_SECRET_KEY, jeton de session)`, renvoyé par `/auth/login` et `/auth/me`.
- Documentation OpenAPI protégée : `/api/v1/openapi.json` et `/api/v1/docs` exigent une session.
- `NoNewPrivileges=yes` retiré de l'unité systemd : incompatible avec `sudo`.
- Deux scripts root supplémentaires : `ufw-status.sh` et `tailscale-status.sh` (commandes prédéfinies).
- Table `command_runs` ajoutée pour l'historique des commandes prédéfinies.
- Docker `stop` exige `{confirm: true}`.
- Tests : 111 tests pytest (dont `tests/test_security_auth.py` et les tests de confinement de `tests/test_files.py`).
- Guide d'installation : `INSTALL.md`.
