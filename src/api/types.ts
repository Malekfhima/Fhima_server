// Types des réponses de l'API /api/v1 (voir DOCUMENTATION.txt et backend/ARCHITECTURE.md).

export interface AuthUser {
  id: number;
  username: string;
  role: 'admin' | 'readonly' | string;
  is_active?: boolean;
  totp_enabled?: boolean;
}

export interface SessionResponse {
  user: AuthUser;
  csrf_token: string;
  totp_enabled: boolean;
}

export interface UserDto {
  id: number;
  username: string;
  role: 'admin' | 'readonly' | string;
  role_label: string;
  is_active: boolean;
  totp_enabled: boolean;
  created_at: string;
}

export interface SessionDto {
  id: number;
  username: string;
  role: string;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface UserCreateRequest {
  username: string;
  password: string;
  role: 'admin' | 'readonly';
}

export interface UserUpdateRequest {
  role?: 'admin' | 'readonly';
  is_active?: boolean;
}

export interface TotpSetupDto {
  secret: string;
  secret_uri: string;
  backup_codes: string[];
}

export interface MetricsPartition {
  mount: string;
  used_pct: number | null;
  used_bytes: number | null;
  total_bytes: number | null;
}

export interface MetricsSnapshot {
  ts: string;
  uptime_s: number;
  cpu: {
    pct: number;
    cores: number;
    load1: number;
    load5: number;
    load15: number;
  };
  memory: {
    ram_pct: number;
    ram_used_mb: number;
    ram_total_mb: number;
    swap_pct: number;
    swap_used_mb: number;
    swap_total_mb: number;
  };
  temperature: {
    cpu_c: number | null;
    nvme_c: number | null;
  };
  network: {
    iface: string;
    rx_bps: number;
    tx_bps: number;
  };
  partitions: MetricsPartition[];
}

export interface AlertDto {
  id: string;
  code: string;
  severity: string;
  title: string;
  description: string;
  timestamp: string;
  created_at?: string;
  source: string;
  acknowledged: boolean;
  acked_at?: string | null;
}

export interface DockerContainerDto {
  id: string;
  name: string;
  image: string;
  stack: string;
  state: string;
  status: 'running' | 'paused' | 'stopped' | 'exited' | string;
  status_text: string;
  health: string | null;
  ports: string[];
  cpu_pct: number;
  mem_used_bytes: number;
  mem_limit_bytes: number;
  allowed: boolean;
}

export interface DockerStackDto {
  name: string;
  allowed: boolean;
  /** Mise à jour possible depuis l'écran Maintenance. */
  updatable: boolean;
  containers: DockerContainerDto[];
}

export type DockerContainerAction = 'start' | 'stop' | 'restart';

export interface ServiceDto {
  id: string;
  name: string;
  unit: string;
  description: string;
  status: 'active' | 'inactive' | 'degraded' | 'unavailable' | string;
  sub_state: string;
  active_state: string;
  uptime: string;
  memory: string;
  enabled: boolean;
  note?: string;
}

export interface LogsDto {
  container?: string;
  service?: string;
  text: string;
  lines: string[];
}

export interface NotificationSettingsUpdate {
  telegram_active?: boolean;
  telegram_chat_id?: string;
  telegram_token?: string;
  discord_webhook?: string;
  smtp_recipient?: string;
  smtp_password?: string;
  disk_alert_threshold?: number;
  ram_alert_threshold?: number;
  restore_test_max_days?: number;
  quiet_start?: string;
  quiet_end?: string;
  always_notify_critical?: boolean;
}

export type NotificationChannel = 'telegram' | 'discord' | 'email';

export interface AptPackageDto {
  id: string;
  name: string;
  installed_version: string;
  target_version: string;
  classification: string;
  label: string;
}

export interface UpdatesSummary {
  packages: AptPackageDto[];
  count: number;
  security_count: number;
  reboot_required: boolean;
  status: string;
  warning?: string | null;
}

export interface BackupRunDto {
  id: string;
  date: string;
  target: string;
  status: string;
  status_label: string;
  size_label: string;
  duration: string;
  message?: string | null;
}

export interface SiteDto {
  id: string;
  domain: string;
  status: string;
  status_label: string;
  latency_ms: number | null;
  tls_label: string;
  tls_days_left: number | null;
}

export interface NotificationSettingsDto {
  telegram_active: boolean;
  telegram_chat_id: string;
  telegram_configured: boolean;
  discord_configured: boolean;
  email_configured: boolean;
  smtp_recipient: string;
  disk_alert_threshold: number;
  ram_alert_threshold: number;
  restore_test_max_days: number;
  quiet_start: string;
  quiet_end: string;
  always_notify_critical: boolean;
}

export interface PhysicalDiskDto {
  id: string;
  device: string;
  model: string;
  serial: string | null;
  size_bytes: number;
  size_label: string;
  rotational: boolean;
  status: string;
  temp_c: number | null;
  wear: string;
  note: string | null;
}

export interface PartitionDto {
  mount: string;
  device: string | null;
  fs: string | null;
  configured: boolean;
  available: boolean;
  used_pct: number | null;
  used_bytes: number | null;
  total_bytes: number | null;
  free_bytes: number | null;
  display_used: string;
  display_total: string;
  trend_7d: string;
  saturation: string;
  saturation_tone: string;
}

export interface DisksDto {
  physical: PhysicalDiskDto[];
  partitions: PartitionDto[];
}

export interface SecurityBannedJailDto {
  jail: string;
  currently_banned: number;
  total_banned: number;
  banned_ips: string[];
}

export interface SecurityPortDto {
  proto: string;
  address: string;
  port: number;
  process: string;
}

export interface SecurityUfwDto {
  status: string;
  default: string;
  rules_count: number;
}

export interface SecurityDto {
  ssh_failures_24h: number | null;
  fail2ban: { jails: SecurityBannedJailDto[] } | null;
  open_ports: SecurityPortDto[] | null;
  ufw: SecurityUfwDto | null;
}

export interface TaskDto {
  id: string;
  name: string;
  type: 'systemd' | 'cron' | string;
  schedule: string;
  last_result: string;
  last_result_label: string;
  last_run: string | null;
  next_run: string;
}

export interface AuditEntryDto {
  id: string;
  ts: string;
  actor: string;
  category: string;
  action: string;
  target: string;
  result: 'success' | 'warning' | 'error' | string;
  result_label: string;
  ip: string | null;
}

export interface AuditResponse {
  data: AuditEntryDto[];
  meta: ApiMeta | undefined;
}

export interface BackupRepoDto {
  id: string;
  name: string;
  status: string;
  status_label: string;
  detail: string;
  last_run: string | null;
  last_status: string | null;
}

export interface JobDto {
  id: string;
  type: string;
  target: string;
  status: 'queued' | 'running' | 'success' | 'failed' | string;
  progress: number;
  message: string;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  result: Record<string, unknown>;
}

export interface FileEntryDto {
  id: string;
  name: string;
  path: string;
  full_path: string;
  is_folder: boolean;
  size_bytes: number;
  size_label: string;
  permissions: string;
  modified: string;
  kind: 'folder' | 'text' | 'archive' | 'cert' | 'db' | string;
  item_count?: number | null;
}

export interface FileListResponse {
  data: FileEntryDto[];
  meta: ApiMeta | undefined;
}

export interface FileTextDto extends FileEntryDto {
  content: string;
  sha256: string;
}

export type MetricsHistoryRange = '24h' | '7d' | '30d';

export interface MetricsHistoryPoint {
  ts: string;
  avg: number;
  min: number;
  max: number;
  count: number;
}

export interface CommandParamDto {
  name: string;
  type: 'enum' | 'integer' | 'string' | string;
  required: boolean;
  choices?: string[];
  min?: number;
  max?: number;
  default?: number;
  pattern?: string;
  max_length?: number;
}

export interface CommandCatalogItemDto {
  id: string;
  label: string;
  description: string;
  params: CommandParamDto[];
}

export interface CommandRunDto {
  id: string;
  timestamp: string;
  command_id: string;
  command_line: string;
  user: string;
  exit_code: number;
  duration_ms: number;
  duration: string;
  output: string;
}

export interface ApiMeta {
  count?: number;
  status?: string;
  warning?: string;
  label?: string;
  reason?: string;
  [key: string]: unknown;
}

export interface ApiEnvelope<T> {
  data: T;
  meta?: ApiMeta;
}

export interface DatabaseSourceDto {
  container: string;
  error: string | null;
  databases: { name: string; collections: { name: string; count: number }[] }[];
}

export interface DatabaseDocument {
  /** Identifiant typé, à renvoyer tel quel pour supprimer. */
  ref: string;
  fields: Record<string, unknown>;
}
