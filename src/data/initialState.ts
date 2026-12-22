import { CommandId, SentinelState, TimePeriod } from '../types/sentinel';

export const HOST_INFO = {
  hostname: 'ubuntu-home-srv01',
  os: 'Ubuntu 24.04 LTS',
  kernel: '6.8.0-49',
  tailscaleIp: '100.84.12.5',
  uptime: '42 j 11 h 18 min',
  interfaceName: 'eno1',
  interfaceSpeed: '1 Gbit/s',
};

export const INITIAL_PERIOD_DATA: Record<
  TimePeriod,
  {
    subtitle: string;
    cpuAvg: string;
    cpuPeak: string;
    cpuCurrent: string;
    cpuPoints: number[];
    rxCurrent: string;
    txCurrent: string;
    rxPoints: number[];
    txPoints: number[];
    xLabels: [string, string, string];
  }
> = {
  direct: {
    subtitle: '60 min',
    cpuAvg: '26,1 %',
    cpuPeak: '49,2 %',
    cpuCurrent: '28,4 %',
    cpuPoints: [26, 28, 31, 27, 41, 48, 37, 54, 46, 32, 30, 33, 28.4],
    rxCurrent: '14,2 Mo/s',
    txCurrent: '6,8 Mo/s',
    rxPoints: [6, 8, 13, 10, 17, 14, 12, 18, 14, 10, 13, 14, 14.2],
    txPoints: [3, 4, 6, 5, 7, 6, 4.5, 8.2, 6.5, 5, 6, 7, 6.8],
    xLabels: ['-60 min', '-30 min', 'Maint.'],
  },
  '24h': {
    subtitle: '24 h',
    cpuAvg: '23,8 %',
    cpuPeak: '68,5 %',
    cpuCurrent: '28,4 %',
    cpuPoints: [18, 22, 64, 34, 21, 19, 25, 42, 38, 29, 31, 26, 28.4],
    rxCurrent: '11,6 Mo/s',
    txCurrent: '5,4 Mo/s',
    rxPoints: [4, 5, 24, 12, 8, 7, 9, 15, 13, 11, 12, 10, 11.6],
    txPoints: [2, 3, 16, 6, 4, 3.5, 4.2, 7.1, 6.0, 5.1, 5.8, 4.9, 5.4],
    xLabels: ['-24 h', '-12 h', 'Maint.'],
  },
  '7j': {
    subtitle: '7 jours',
    cpuAvg: '24,9 %',
    cpuPeak: '74,1 %',
    cpuCurrent: '28,4 %',
    cpuPoints: [22, 29, 35, 26, 48, 31, 27, 39, 52, 28, 33, 25, 28.4],
    rxCurrent: '9,8 Mo/s',
    txCurrent: '4,9 Mo/s',
    rxPoints: [7, 9, 14, 8, 21, 11, 9, 13, 19, 10, 11, 8.5, 9.8],
    txPoints: [3, 4.5, 7, 4, 12, 5, 4.1, 6.2, 9.5, 4.8, 5.4, 4.3, 4.9],
    xLabels: ['-7 j', '-3,5 j', 'Maint.'],
  },
  '30j': {
    subtitle: '30 jours',
    cpuAvg: '22,4 %',
    cpuPeak: '81,0 %',
    cpuCurrent: '28,4 %',
    cpuPoints: [20, 24, 27, 31, 22, 38, 29, 25, 44, 34, 26, 24, 28.4],
    rxCurrent: '8,4 Mo/s',
    txCurrent: '4,2 Mo/s',
    rxPoints: [6, 7.5, 9, 11, 7, 16, 10, 8.5, 18, 13, 9.2, 7.8, 8.4],
    txPoints: [2.8, 3.6, 4.2, 5.5, 3.4, 8.4, 4.8, 4.1, 8.9, 6.1, 4.6, 3.9, 4.2],
    xLabels: ['-30 j', '-15 j', 'Maint.'],
  },
};

export const INITIAL_STATE: SentinelState = {
  darkMode: true,
  dockerReclaimableGb: 18.6,
  aptCacheMb: 642,
  journalSizeMb: 1280,
  rebootRequired: true,
  alerts: [
    {
      id: 'alert-immich',
      severity: 'error',
      title: 'Conteneur arrêté : immich-machine-learning',
      description: 'Arrêt inattendu (code 137 · mémoire dépassée) il y a 6 min.',
      timestamp: 'Aujourd’hui 11:22',
      source: 'Docker',
      acknowledged: false,
      actionType: 'restart-immich',
      actionLabel: 'Redémarrer le conteneur',
    },
    {
      id: 'alert-docker-disk',
      severity: 'warning',
      title: 'Partition /var/lib/docker à 87 %',
      description: "Seuil d'alerte (85 %) dépassé · 18,4 Go disponibles sur 140 Go.",
      timestamp: 'Aujourd’hui 10:48',
      source: 'Disques',
      acknowledged: false,
      actionType: 'clean-docker',
      actionLabel: 'Nettoyer Docker',
    },
  ],
  containers: [
    { id: 'c1', name: 'immich-machine-learning', image: 'ghcr.io/immich-app/immich-machine-learning:v1.121', status: 'exited', uptime: 'Arrêté il y a 6 min', cpu: '0,0 %', memory: '0 Mo / 4,0 Go', ports: '—', exitCode: 137, note: 'OOMKilled' },
    { id: 'c2', name: 'immich-server', image: 'ghcr.io/immich-app/immich-server:v1.121', status: 'running', uptime: '14 j 06 h', cpu: '6,2 %', memory: '1,84 Go / 4,0 Go', ports: '2283/tcp' },
    { id: 'c3', name: 'immich-postgres', image: 'tensorchord/pgvecto-rs:pg14-v0.2.0', status: 'running', uptime: '42 j 11 h', cpu: '1,8 %', memory: '920 Mo / 2,0 Go', ports: '5432/tcp (interne)' },
    { id: 'c4', name: 'immich-redis', image: 'redis:7.2-alpine', status: 'running', uptime: '42 j 11 h', cpu: '0,2 %', memory: '34 Mo / 256 Mo', ports: '6379/tcp (interne)' },
    { id: 'c5', name: 'caddy', image: 'caddy:2.8-alpine', status: 'running', uptime: '42 j 11 h', cpu: '0,7 %', memory: '78 Mo / 512 Mo', ports: '80/tcp, 443/tcp' },
    { id: 'c6', name: 'vaultwarden', image: 'vaultwarden/server:1.32.5', status: 'running', uptime: '28 j 03 h', cpu: '0,1 %', memory: '64 Mo / 512 Mo', ports: '8080/tcp (interne)' },
    { id: 'c7', name: 'forgejo', image: 'codeberg.org/forgejo/forgejo:9.0', status: 'running', uptime: '19 j 14 h', cpu: '1,1 %', memory: '412 Mo / 1,5 Go', ports: '3000/tcp, 2222/tcp' },
    { id: 'c8', name: 'homeassistant', image: 'ghcr.io/home-assistant/home-assistant:2026.12', status: 'running', uptime: '12 j 09 h', cpu: '2,9 %', memory: '1,24 Go / 2,0 Go', ports: 'host' },
    { id: 'c9', name: 'mosquitto', image: 'eclipse-mosquitto:2.0', status: 'running', uptime: '42 j 11 h', cpu: '0,1 %', memory: '12 Mo / 128 Mo', ports: '1883/tcp' },
    { id: 'c10', name: 'prometheus', image: 'prom/prometheus:v2.55.1', status: 'running', uptime: '42 j 11 h', cpu: '2,1 %', memory: '780 Mo / 1,5 Go', ports: '9090/tcp (lan)' },
    { id: 'c11', name: 'node-exporter', image: 'prom/node-exporter:v1.8.2', status: 'running', uptime: '42 j 11 h', cpu: '0,3 %', memory: '24 Mo / 128 Mo', ports: '9100/tcp (interne)' },
    { id: 'c12', name: 'paperless-ngx', image: 'ghcr.io/paperless-ngx/paperless-ngx:2.13', status: 'running', uptime: '9 j 22 h', cpu: '0,9 %', memory: '640 Mo / 1,5 Go', ports: '8000/tcp (interne)' },
    { id: 'c13', name: 'uptime-kuma', image: 'louislam/uptime-kuma:1.23', status: 'running', uptime: '42 j 11 h', cpu: '0,4 %', memory: '146 Mo / 512 Mo', ports: '3001/tcp (interne)' },
    { id: 'c14', name: 'watchtower-ro', image: 'containrrr/watchtower:1.7.1', status: 'running', uptime: '42 j 11 h', cpu: '0,0 %', memory: '18 Mo / 128 Mo', ports: '—' },
  ],
  services: [
    { id: 's1', name: 'Docker Engine', unit: 'docker.service', description: 'Moteur de conteneurs et réseau bridge_media', status: 'active', uptime: '42 j 11 h 16 min', memory: '620 Mo', enabled: true },
    { id: 's2', name: 'OpenSSH Server', unit: 'ssh.service', description: 'Accès SSH par clé publique uniquement (tailscale0)', status: 'active', uptime: '42 j 11 h 17 min', memory: '18 Mo', enabled: true },
    { id: 's3', name: 'Tailscale VPN', unit: 'tailscaled.service', description: 'Réseau maillé chiffré (100.84.12.5)', status: 'active', uptime: '42 j 11 h 17 min', memory: '92 Mo', enabled: true },
    { id: 's4', name: 'Pare-feu UFW', unit: 'ufw.service', description: 'Filtrage entrant/sortant strict + Fail2ban', status: 'active', uptime: '42 j 11 h 18 min', memory: '4 Mo', enabled: true },
  ],
  physicalDisks: [
    { id: 'd1', device: '/dev/nvme0n1', model: 'Samsung 990 PRO 1 To · NVMe', status: 'ok', tempC: 41, wearOrSectors: 'Usure : 2 %' },
    { id: 'd2', device: '/dev/sda', model: 'WD Red Plus 4 To · SATA', status: 'ok', tempC: 34, wearOrSectors: 'Secteurs : 0' },
    { id: 'd3', device: '/dev/sdb (USB)', model: 'Boîtier externe sans pass-through SMART.', status: 'unavailable', tempC: null, wearOrSectors: 'Statut : non supervisé' },
  ],
  partitions: [
    {
      id: 'p1',
      mount: '/',
      label: '/ (Système)',
      device: '/dev/nvme0n1p2',
      fs: 'ext4',
      usedGb: 42.1,
      totalGb: 100,
      displayUsed: '42,1',
      displayTotal: '100 Go',
      trend7d: '+0,12 Go / j',
      saturation: '> 12 mois',
      saturationTone: 'success',
      configured: true,
    },
    {
      id: 'p2',
      mount: '/var/lib/docker',
      label: '/var/lib/docker',
      device: '/dev/nvme0n1p3',
      fs: 'ext4',
      usedGb: 121.6,
      totalGb: 140,
      displayUsed: '121,6',
      displayTotal: '140 Go',
      trend7d: '+1,02 Go / j',
      saturation: '~18 jours (09/01/2027)',
      saturationTone: 'warning',
      configured: true,
    },
    {
      id: 'p3',
      mount: '/mnt/nas-data',
      label: '/mnt/nas-data',
      device: '/dev/sda1',
      fs: 'btrfs (RAID1)',
      usedGb: 1820,
      totalGb: 4000,
      displayUsed: '1,82',
      displayTotal: '4,00 To',
      trend7d: 'Variable',
      saturation: 'Données insuffisantes',
      saturationTone: 'muted',
      configured: true,
    },
    {
      id: 'p4',
      mount: '/mnt/cold-archive',
      label: '/mnt/cold-archive',
      device: '—',
      fs: '—',
      usedGb: 0,
      totalGb: 0,
      displayUsed: '—',
      displayTotal: '—',
      trend7d: '—',
      saturation: 'Non configuré',
      saturationTone: 'muted',
      configured: false,
    },
  ],
  sites: [
    { id: 'site1', domain: 'photos.home.arpa', status: 'online', statusLabel: 'En ligne (200)', latencyMs: 34, tlsLabel: 'Expire dans 68 j', tlsDaysLeft: 68 },
    { id: 'site2', domain: 'vault.home.arpa', status: 'online', statusLabel: 'En ligne (200)', latencyMs: 22, tlsLabel: 'Expire dans 42 j', tlsDaysLeft: 42 },
    { id: 'site3', domain: 'git.home.arpa', status: 'online', statusLabel: 'En ligne (200)', latencyMs: 58, tlsLabel: 'Expire dans 81 j', tlsDaysLeft: 81 },
    { id: 'site4', domain: 'metrics.lan:9090', status: 'unavailable', statusLabel: 'Donnée indisponible', latencyMs: null, tlsLabel: 'HTTP interne (sans TLS)', tlsDaysLeft: null },
    { id: 'site5', domain: 'sonde-externe.example', status: 'unconfigured', statusLabel: 'Non configuré', latencyMs: null, tlsLabel: 'Aucune cible externe', tlsDaysLeft: null },
  ],
  backupRepos: [
    { id: 'r1', name: 'restic-nas-local', path: '/mnt/nas-data/backups', status: 'active', statusLabel: 'Actif', detail: 'Test restauration : 16/12/2026 (OK)' },
    { id: 'r2', name: 'b2-offsite-eu', path: 's3:eu-central-003/srv01', status: 'stale-test', statusLabel: 'Test ancien', detail: 'Taille distante : donnée indisponible' },
    { id: 'r3', name: 'usb-coffre-froid', path: '', status: 'unconfigured', statusLabel: 'Non configuré', detail: "Aucune clé de chiffrement associée sur l'hôte." },
  ],
  backupRuns: [
    { id: 'b1', date: '22/12/2026 03:14', target: 'restic-nas-local', size: '48,2 Go', duration: '6 min 42 s', status: 'success', statusLabel: 'Réussie' },
    { id: 'b2', date: '21/12/2026 03:15', target: 'b2-offsite-eu', size: '47,8 Go', duration: '18 min 09 s', status: 'success', statusLabel: 'Réussie' },
    { id: 'b3', date: '20/12/2026 03:14', target: 'restic-nas-local', size: '—', duration: '0 min 19 s', status: 'failed', statusLabel: 'Échouée (verrou)' },
  ],
  packages: [
    { id: 'pkg1', name: 'openssl', installedVersion: '3.0.13-0ubuntu3.3', targetVersion: '3.0.13-0ubuntu3.4', classification: 'security', label: 'Sécurité (CVE-2026-1142)' },
    { id: 'pkg2', name: 'openssh-server', installedVersion: '1:9.6p1-3ubuntu13.4', targetVersion: '1:9.6p1-3ubuntu13.5', classification: 'security', label: 'Sécurité' },
    { id: 'pkg3', name: 'docker-ce', installedVersion: '5:27.3.1-1~ubuntu', targetVersion: '5:27.4.0-1~ubuntu', classification: 'standard', label: 'Standard' },
  ],
  tasks: [
    { id: 't1', name: 'restic-backup.timer', type: 'systemd', schedule: 'Quotidien · 03:00', lastResult: 'success', lastResultLabel: 'Réussie (03:14)', nextRun: '23/12/2026 03:00' },
    { id: 't2', name: 'apt-daily-upgrade.timer', type: 'systemd', schedule: 'Quotidien · 06:00', lastResult: 'success', lastResultLabel: 'Réussie (06:22)', nextRun: '23/12/2026 06:00' },
    { id: 't3', name: 'certbot-renew.cron', type: 'cron', schedule: 'Quotidien · 00:05', lastResult: 'success', lastResultLabel: 'Réussie (00:05)', nextRun: '23/12/2026 00:05' },
    { id: 't4', name: 'smart-long-test.cron', type: 'cron', schedule: 'Mensuel · 1er à 02:00', lastResult: 'unavailable', lastResultLabel: 'Donnée indisponible', nextRun: '01/01/2027 02:00' },
    { id: 't5', name: 'btrfs-scrub@nas.timer', type: 'systemd', schedule: 'Non planifié', lastResult: 'unconfigured', lastResultLabel: 'Non configuré', nextRun: '—' },
  ],
  files: [
    { id: 'f0', path: '/srv/uploads', name: 'backups-config/', isFolder: true, sizeLabel: '3 éléments', sizeBytes: 0, permissions: 'drw-r-----', modified: "Aujourd'hui 11:24", kind: 'folder', itemCount: 3 },
    { id: 'f1', path: '/srv/uploads/backups-config', name: 'dossier-certs/', isFolder: true, sizeLabel: '3 éléments', sizeBytes: 0, permissions: 'drw-r-----', modified: "Aujourd'hui 11:24", kind: 'folder', itemCount: 3 },
    {
      id: 'f2',
      path: '/srv/uploads/backups-config',
      name: 'traefik-dynamic.toml',
      isFolder: false,
      sizeLabel: '4,2 Ko',
      sizeBytes: 4300,
      permissions: '-rw-r-----',
      modified: '18 déc. 2026',
      kind: 'text',
      contentPreview: '[http.middlewares.security-headers.headers]\n  stsSeconds = 31536000\n  forceSTSHeader = true\n',
    },
    {
      id: 'f3',
      path: '/srv/uploads/backups-config',
      name: 'old-backup-2026-10.tar.gz',
      isFolder: false,
      sizeLabel: '412,8 Mo',
      sizeBytes: 432852172,
      permissions: '-rw-r-----',
      modified: '02 oct. 2026',
      kind: 'archive',
    },
    { id: 'f4', path: '/srv/uploads/backups-config/dossier-certs', name: 'fullchain.pem', isFolder: false, sizeLabel: '3,8 Ko', sizeBytes: 3891, permissions: '-rw-r-----', modified: '22 déc. 2026', kind: 'cert' },
    { id: 'f5', path: '/srv/uploads/backups-config/dossier-certs', name: 'privkey.pem', isFolder: false, sizeLabel: '1,7 Ko', sizeBytes: 1740, permissions: '-rw-------', modified: '22 déc. 2026', kind: 'cert' },
    { id: 'f6', path: '/srv/uploads/backups-config/dossier-certs', name: 'chain.pem', isFolder: false, sizeLabel: '1,9 Ko', sizeBytes: 1945, permissions: '-rw-r-----', modified: '22 déc. 2026', kind: 'cert' },
  ],
  transfers: [
    { id: 'tr1', name: 'immich-db-dump-2026-12.sql.gz', sizeLabel: '142 Mo', progress: 68, status: 'uploading', targetDir: '/srv/uploads/backups-config' },
    { id: 'tr2', name: 'traefik-dynamic.toml', sizeLabel: '4,2 Ko', progress: 100, status: 'duplicate', targetDir: '/srv/uploads/backups-config', note: 'Doublon détecté' },
    { id: 'tr3', name: 'dossier-certs/ (3 fichiers)', sizeLabel: '7,4 Ko', progress: 100, status: 'done', targetDir: '/srv/uploads/backups-config', note: 'Envoyé · audité' },
  ],
  commandHistory: [
    {
      id: 'cmd1',
      timestamp: '11:28:42',
      commandLine: 'journalctl -u docker.service -n 50 --no-pager',
      user: 'admin',
      exitCode: 0,
      duration: '0,14 s',
      output: `déc. 22 11:22:04 ubuntu-home-srv01 dockerd[1428]: time="2026-12-22T11:22:04Z" level=info msg="Container 9a4f12e8 exited (code 137)"
déc. 22 11:22:05 ubuntu-home-srv01 dockerd[1428]: time="2026-12-22T11:22:05Z" level=warning msg="OOMKilled detected for immich-machine-learning"
déc. 22 11:24:11 ubuntu-home-srv01 dockerd[1428]: time="2026-12-22T11:24:11Z" level=info msg="Network bridge_media verified: 14 active endpoints"
déc. 22 11:28:40 ubuntu-home-srv01 dockerd[1428]: time="2026-12-22T11:28:40Z" level=info msg="Daemon healthcheck OK · 13 running, 1 exited"`,
    },
    {
      id: 'cmd2',
      timestamp: '11:15:09',
      commandLine: 'df -h /var/lib/docker',
      user: 'admin',
      exitCode: 0,
      duration: '0,04 s',
      output: `Sys. de fichiers  Taille Utilisé Dispo Uti% Monté sur
/dev/nvme0n1p3      140G    122G   18G  87% /var/lib/docker`,
    },
    {
      id: 'cmd3',
      timestamp: 'Hier 22:04',
      commandLine: 'ufw status verbose',
      user: 'admin',
      exitCode: 0,
      duration: '0,08 s',
      output: `État : actif
Journalisation : on (low)
Par défaut : deny (incoming), allow (outgoing), deny (routed)

Vers                       Action      De
----                       ------      --
22/tcp on tailscale0       ALLOW IN    Anywhere
80/tcp                     ALLOW IN    Anywhere
443/tcp                    ALLOW IN    Anywhere
41641/udp                  ALLOW IN    Anywhere`,
    },
  ],
  auditLog: [
    { id: 'au1', timestamp: '22/12 11:28:42', actor: 'admin', category: 'Commandes', action: 'Exécution journalctl -u docker.service -n 50', target: 'docker.service', result: 'success', resultLabel: 'Réussie (0)' },
    { id: 'au2', timestamp: '22/12 11:24:06', actor: 'admin', category: 'Fichiers', action: 'Envoi de dossier (3 fichiers)', target: '/srv/uploads/backups-config/dossier-certs/', result: 'success', resultLabel: 'Envoyé' },
    { id: 'au3', timestamp: '22/12 11:15:09', actor: 'admin', category: 'Commandes', action: 'Exécution df -h /var/lib/docker', target: '/var/lib/docker', result: 'success', resultLabel: 'Réussie (0)' },
    { id: 'au4', timestamp: '22/12 03:14:52', actor: 'system', category: 'Sauvegardes', action: 'Sauvegarde planifiée Restic', target: 'restic-nas-local', result: 'success', resultLabel: '48,2 Go' },
    { id: 'au5', timestamp: '21/12 22:04:11', actor: 'admin', category: 'Commandes', action: 'Exécution ufw status verbose', target: 'ufw', result: 'success', resultLabel: 'Réussie (0)' },
    { id: 'au6', timestamp: '20/12 03:14:19', actor: 'system', category: 'Sauvegardes', action: 'Sauvegarde planifiée Restic', target: 'restic-nas-local', result: 'error', resultLabel: 'Échec (verrou)' },
  ],
  notifications: {
    telegramActive: true,
    telegramChatId: '519082314',
    telegramLastSent: "aujourd'hui 03:15",
    discordWebhook: '',
    smtpRecipient: 'admin@home.arpa',
    diskAlertThreshold: 85,
    ramAlertThreshold: 90,
    restoreTestMaxDays: 30,
    quietStart: '23:00',
    quietEnd: '07:00',
    alwaysNotifyCritical: true,
  },
};

export const PREDEFINED_COMMANDS: {
  id: CommandId;
  label: string;
  requiresService?: boolean;
  requiresLines?: boolean;
  requiresPartition?: boolean;
}[] = [
  { id: 'journalctl', label: "journalctl — Journaux d'un service", requiresService: true, requiresLines: true },
  { id: 'df', label: 'df -h — Espace disque des partitions', requiresPartition: true },
  { id: 'docker-ps', label: 'docker ps — État des conteneurs' },
  { id: 'ufw', label: 'ufw status — Règles du pare-feu' },
  { id: 'tailscale', label: 'tailscale status — État du VPN' },
];

export const BANNED_IPS = [
  { ip: '185.220.101.44', jail: 'sshd', expires: '23 h 12 min', attempts: 42 },
  { ip: '45.148.10.92', jail: 'sshd', expires: '19 h 45 min', attempts: 29 },
  { ip: '193.32.162.18', jail: 'sshd', expires: '04 h 08 min', attempts: 18 },
];

export const OPEN_PORTS = [
  { port: '22/tcp', service: 'sshd', iface: 'tailscale0 uniquement' },
  { port: '80/tcp', service: 'caddy', iface: '0.0.0.0 (redir. HTTPS)' },
  { port: '443/tcp', service: 'caddy', iface: '0.0.0.0 (TLS 1.3)' },
  { port: '41641/udp', service: 'tailscaled', iface: 'eno1' },
];

export function formatFrenchTime(date = new Date()): string {
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatFrenchDateTime(date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return `${day}/${month}/${year} ${time}`;
}

export function formatBytesFr(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2).replace('.', ',')} Go`;
}
