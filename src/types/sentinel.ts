export type RouteId =
  | 'overview'
  | 'docker'
  | 'services'
  | 'disks'
  | 'sites'
  | 'maintenance'
  | 'backups'
  | 'updates'
  | 'tasks'
  | 'files'
  | 'commands'
  | 'security'
  | 'alerts'
  | 'audit'
  | 'settings';

export type TimePeriod = 'direct' | '24h' | '7j' | '30j';

export type Severity = 'error' | 'warning' | 'info' | 'success';

export interface ActiveAlert {
  id: string;
  severity: 'error' | 'warning';
  title: string;
  description: string;
  timestamp: string;
  source: string;
  acknowledged: boolean;
  actionType?: 'restart-immich' | 'clean-docker' | 'view-updates' | 'view-backups';
  actionLabel?: string;
}

export interface DockerContainer {
  id: string;
  name: string;
  image: string;
  status: 'running' | 'exited' | 'paused';
  uptime: string;
  cpu: string;
  memory: string;
  ports: string;
  exitCode?: number;
  note?: string;
}

export interface SystemService {
  id: string;
  name: string;
  unit: string;
  description: string;
  status: 'active' | 'inactive' | 'degraded';
  uptime: string;
  memory: string;
  enabled: boolean;
}

export interface DiskPhysical {
  id: string;
  device: string;
  model: string;
  status: 'ok' | 'warning' | 'unavailable';
  tempC: number | null;
  wearOrSectors: string;
  note?: string;
}

export interface PartitionInfo {
  id: string;
  mount: string;
  label: string;
  device: string;
  fs: string;
  usedGb: number;
  totalGb: number;
  displayTotal: string;
  displayUsed: string;
  trend7d: string;
  saturation: string;
  saturationTone: 'success' | 'warning' | 'muted';
  configured: boolean;
}

export interface HostedSite {
  id: string;
  domain: string;
  status: 'online' | 'offline' | 'unavailable' | 'unconfigured';
  statusLabel: string;
  latencyMs: number | null;
  tlsLabel: string;
  tlsDaysLeft: number | null;
}

export interface BackupRepo {
  id: string;
  name: string;
  path: string;
  status: 'active' | 'stale-test' | 'unconfigured';
  statusLabel: string;
  detail: string;
}

export interface BackupRun {
  id: string;
  date: string;
  target: string;
  size: string;
  duration: string;
  status: 'success' | 'failed' | 'running';
  statusLabel: string;
}

export interface AptPackage {
  id: string;
  name: string;
  installedVersion: string;
  targetVersion: string;
  classification: 'security' | 'standard';
  label: string;
}

export interface ScheduledTask {
  id: string;
  name: string;
  type: 'systemd' | 'cron';
  schedule: string;
  lastResult: 'success' | 'unavailable' | 'unconfigured';
  lastResultLabel: string;
  nextRun: string;
}

export interface FileEntry {
  id: string;
  path: string; // parent directory e.g. "/srv/uploads/backups-config"
  name: string;
  isFolder: boolean;
  sizeLabel: string;
  sizeBytes: number;
  permissions: string;
  modified: string;
  kind: 'folder' | 'text' | 'archive' | 'cert' | 'db';
  itemCount?: number;
  contentPreview?: string;
}

export interface UploadTransfer {
  id: string;
  name: string;
  sizeLabel: string;
  progress: number;
  status: 'uploading' | 'duplicate' | 'done' | 'cancelled' | 'ignored';
  targetDir: string;
  note?: string;
}

export type CommandId = 'journalctl' | 'df' | 'docker-ps' | 'ufw' | 'tailscale';

export interface CommandExecution {
  id: string;
  timestamp: string;
  commandLine: string;
  user: string;
  exitCode: number;
  duration: string;
  output: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  category: 'Docker' | 'Fichiers' | 'Commandes' | 'Sauvegardes' | 'Maintenance' | 'Paramètres' | 'Services' | 'Alertes';
  action: string;
  target: string;
  result: 'success' | 'warning' | 'error';
  resultLabel: string;
}

export interface NotificationSettings {
  telegramActive: boolean;
  telegramChatId: string;
  telegramLastSent: string;
  discordWebhook: string;
  smtpRecipient: string;
  diskAlertThreshold: number;
  ramAlertThreshold: number;
  restoreTestMaxDays: number;
  quietStart: string;
  quietEnd: string;
  alwaysNotifyCritical: boolean;
}

export interface FeedbackState {
  tone: 'success' | 'info' | 'warning' | 'error';
  message: string;
}

export interface SentinelState {
  darkMode: boolean;
  alerts: ActiveAlert[];
  containers: DockerContainer[];
  services: SystemService[];
  physicalDisks: DiskPhysical[];
  partitions: PartitionInfo[];
  sites: HostedSite[];
  backupRepos: BackupRepo[];
  backupRuns: BackupRun[];
  packages: AptPackage[];
  rebootRequired: boolean;
  tasks: ScheduledTask[];
  files: FileEntry[];
  transfers: UploadTransfer[];
  commandHistory: CommandExecution[];
  auditLog: AuditEntry[];
  notifications: NotificationSettings;
  dockerReclaimableGb: number;
  aptCacheMb: number;
  journalSizeMb: number;
}
