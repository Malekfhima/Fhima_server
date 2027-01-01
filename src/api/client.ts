// Client HTTP de l'API Sentinel (/api/v1).
// - Cookie de session envoyé automatiquement (same-origin, HttpOnly).
// - Jeton CSRF mémorisé en mémoire et envoyé dans X-CSRF-Token pour les écritures.
// - Événement global quand la session est expirée (401 AUTH_REQUIRED).

import {
  AlertDto,
  ApiEnvelope,
  ApiMeta,
  AuditEntryDto,
  AuditResponse,
  AuthUser,
  BackupRepoDto,
  BackupRunDto,
  CommandCatalogItemDto,
  CommandRunDto,
  DatabaseDocument,
  DatabaseSourceDto,
  DisksDto,
  DockerContainerAction,
  DockerStackDto,
  FileEntryDto,
  FileListResponse,
  FileTextDto,
  JobDto,
  LogsDto,
  MetricsHistoryPoint,
  MetricsHistoryRange,
  MetricsSnapshot,
  NotificationChannel,
  NotificationSettingsDto,
  NotificationSettingsUpdate,
  SecurityDto,
  ServiceDto,
  SessionDto,
  SessionResponse,
  SiteDto,
  TaskDto,
  TotpSetupDto,
  UpdatesSummary,
  UserCreateRequest,
  UserDto,
  UserUpdateRequest,
} from './types';

export const API_BASE = '/api/v1';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export class ApiError extends Error {
  status: number;
  code: string;
  details: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let csrfToken: string | null = null;

export function getCsrfToken(): string | null {
  return csrfToken;
}

export function clearCsrfToken(): void {
  csrfToken = null;
}

type SessionExpiredListener = () => void;
const sessionExpiredListeners = new Set<SessionExpiredListener>();

export function onSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function notifySessionExpired(): void {
  csrfToken = null;
  sessionExpiredListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Un auditeur en erreur ne doit pas bloquer les autres.
    }
  });
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Ne pas déclencher l'événement « session expirée » sur 401 (ex. /auth/me au démarrage). */
  silentAuth?: boolean;
}

async function requestEnvelope<T>(path: string, options: RequestOptions = {}): Promise<ApiEnvelope<T>> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = { Accept: 'application/json' };

  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  if (UNSAFE_METHODS.has(method) && csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Serveur injoignable. Vérifiez que le backend est démarré.');
  }

  if (response.status === 204) {
    return { data: undefined as T };
  }

  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const err = (payload as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null)
      ?.error;
    const code = err?.code ?? `HTTP_${response.status}`;
    const message = err?.message ?? `Erreur HTTP ${response.status}.`;
    const details = err?.details ?? {};
    if (response.status === 401 && code === 'AUTH_REQUIRED' && !options.silentAuth) {
      notifySessionExpired();
    }
    throw new ApiError(response.status, code, message, details);
  }

  if (payload && typeof payload === 'object' && 'data' in payload) {
    return payload as ApiEnvelope<T>;
  }
  return { data: payload as T };
}

async function requestData<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const envelope = await requestEnvelope<T>(path, options);
  return envelope.data;
}

async function uploadData<T>(path: string, formData: FormData): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers,
      body: formData,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Serveur injoignable. Vérifiez que le backend est démarré.');
  }
  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const err = (
      payload as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null
    )?.error;
    const code = err?.code ?? `HTTP_${response.status}`;
    const message = err?.message ?? `Erreur HTTP ${response.status}.`;
    const details = err?.details ?? {};
    if (response.status === 401 && code === 'AUTH_REQUIRED') {
      notifySessionExpired();
    }
    throw new ApiError(response.status, code, message, details);
  }
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as ApiEnvelope<T>).data;
  }
  return payload as T;
}

function storeCsrf(token: string): void {
  csrfToken = token;
}

export const api = {
  async login(payload: {
    username: string;
    password: string;
    totp_code?: string;
    backup_code?: string;
  }): Promise<SessionResponse> {
    const data = await requestData<SessionResponse>('/auth/login', {
      method: 'POST',
      body: payload,
      silentAuth: true,
    });
    storeCsrf(data.csrf_token);
    return data;
  },

  async me(): Promise<SessionResponse> {
    const data = await requestData<SessionResponse>('/auth/me', { silentAuth: true });
    storeCsrf(data.csrf_token);
    return data;
  },

  async logout(): Promise<void> {
    try {
      await requestData<void>('/auth/logout', { method: 'POST', silentAuth: true });
    } finally {
      clearCsrfToken();
    }
  },

  getData<T>(path: string): Promise<T> {
    return requestData<T>(path);
  },

  getRaw<T>(path: string): Promise<{ data: T; meta: ApiMeta | undefined }> {
    return requestEnvelope<T>(path).then((env) => ({ data: env.data, meta: env.meta }));
  },

  postData<T>(path: string, body?: unknown): Promise<T> {
    return requestData<T>(path, { method: 'POST', body: body ?? {} });
  },

  putData<T>(path: string, body?: unknown): Promise<T> {
    return requestData<T>(path, { method: 'PUT', body: body ?? {} });
  },

  deleteData<T>(path: string): Promise<T> {
    return requestData<T>(path, { method: 'DELETE' });
  },

  async downloadFile(path: string): Promise<Blob> {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/files/download?path=${encodeURIComponent(path)}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', 'Serveur injoignable. Vérifiez que le backend est démarré.');
    }
    if (!response.ok) {
      let code = `HTTP_${response.status}`;
      let message = `Erreur HTTP ${response.status}.`;
      try {
        const payload = (await response.json()) as { error?: { code?: string; message?: string } };
        code = payload.error?.code ?? code;
        message = payload.error?.message ?? message;
      } catch {
        // Corps non JSON.
      }
      if (response.status === 401 && code === 'AUTH_REQUIRED') {
        notifySessionExpired();
      }
      throw new ApiError(response.status, code, message);
    }
    return response.blob();
  },

  // Raccourcis typés pour les ressources utilisées par les écrans branchés.
  getMetricsCurrent(): Promise<MetricsSnapshot> {
    return requestData<MetricsSnapshot>('/metrics/current');
  },
  getAlerts(): Promise<AlertDto[]> {
    return requestData<AlertDto[]>('/alerts');
  },
  getUpdates(): Promise<UpdatesSummary> {
    return requestData<UpdatesSummary>('/updates');
  },
  async getLastBackupRun(): Promise<BackupRunDto | null> {
    const runs = await requestData<BackupRunDto[]>('/backups/runs?limit=1');
    return runs.length > 0 ? runs[0] : null;
  },
  getSites(): Promise<{ data: SiteDto[]; meta: ApiMeta | undefined }> {
    return requestEnvelope<SiteDto[]>('/sites').then((env) => ({ data: env.data, meta: env.meta }));
  },
  // Compte courant : TOTP activable depuis l'interface.
  setupTotp(): Promise<TotpSetupDto> {
    return requestData<TotpSetupDto>('/auth/totp/setup');
  },
  confirmTotp(totpCode: string): Promise<{ totp_enabled: boolean }> {
    return requestData<{ totp_enabled: boolean }>('/auth/totp/confirm', {
      method: 'POST',
      body: { totp_code: totpCode },
    });
  },

  // Utilisateurs (administrateurs uniquement).
  getUsers(): Promise<UserDto[]> {
    return requestData<UserDto[]>('/users');
  },
  createUser(payload: UserCreateRequest): Promise<UserDto> {
    return requestData<UserDto>('/users', { method: 'POST', body: payload });
  },
  updateUser(userId: number, payload: UserUpdateRequest): Promise<UserDto> {
    return requestData<UserDto>(`/users/${encodeURIComponent(String(userId))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
  resetUserPassword(userId: number, newPassword: string): Promise<void> {
    return requestData<void>(`/users/${encodeURIComponent(String(userId))}/reset-password`, {
      method: 'POST',
      body: { new_password: newPassword },
    });
  },
  deleteUser(userId: number): Promise<void> {
    return requestData<void>(`/users/${encodeURIComponent(String(userId))}`, {
      method: 'DELETE',
    });
  },

  // Sessions actives (administrateurs uniquement).
  getSessions(): Promise<SessionDto[]> {
    return requestData<SessionDto[]>('/sessions');
  },
  revokeSession(sessionId: number): Promise<void> {
    return requestData<void>(`/sessions/${encodeURIComponent(String(sessionId))}`, {
      method: 'DELETE',
    });
  },
  revokeOtherSessions(): Promise<{ revoked: number }> {
    return requestData<{ revoked: number }>('/sessions/revoke-others', { method: 'POST' });
  },

  getNotificationSettings(): Promise<NotificationSettingsDto> {
    return requestData<NotificationSettingsDto>('/settings/notifications');
  },
  saveNotificationSettings(payload: NotificationSettingsUpdate): Promise<NotificationSettingsDto> {
    return requestData<NotificationSettingsDto>('/settings/notifications', {
      method: 'PUT',
      body: payload,
    });
  },
  testNotification(channel: NotificationChannel): Promise<{ channel: string; sent: boolean }> {
    return requestData<{ channel: string; sent: boolean }>('/settings/notifications/test', {
      method: 'POST',
      body: { channel },
    });
  },

  // Docker : piles Compose, actions confirmées, journaux.
  /** `withStats` à false : réponse rapide, sans CPU ni mémoire. */
  getDockerStacks(withStats = true): Promise<{ data: DockerStackDto[]; meta: ApiMeta | undefined }> {
    return requestEnvelope<DockerStackDto[]>('/docker/stacks' + (withStats ? '' : '?stats=false')).then((env) => ({
      data: env.data,
      meta: env.meta,
    }));
  },
  // Bases MongoDB : lecture et suppression confirmée d'un document.
  getDatabases(): Promise<DatabaseSourceDto[]> {
    return requestData<DatabaseSourceDto[]>('/databases');
  },
  getDatabaseDocuments(
    container: string,
    database: string,
    collection: string,
    limit: number,
    offset: number
  ): Promise<{ data: DatabaseDocument[]; meta: ApiMeta | undefined }> {
    const path = [container, database, collection].map(encodeURIComponent).join('/');
    return requestEnvelope<DatabaseDocument[]>(`/databases/${path}?limit=${limit}&offset=${offset}`).then(
      (env) => ({ data: env.data, meta: env.meta })
    );
  },
  deleteDatabaseDocument(
    container: string,
    database: string,
    collection: string,
    ref: string
  ): Promise<{ deleted: number }> {
    const path = [container, database, collection].map(encodeURIComponent).join('/');
    return requestData<{ deleted: number }>(`/databases/${path}`, {
      method: 'DELETE',
      body: { ref, confirm: true },
    });
  },
  dockerContainerAction(
    ref: string,
    action: DockerContainerAction,
    confirm = false
  ): Promise<{ container: string; stack: string; action: string; status: string }> {
    return requestData(`/docker/containers/${encodeURIComponent(ref)}/${action}`, {
      method: 'POST',
      body: { confirm },
    });
  },
  getDockerLogs(ref: string, tail = 100): Promise<LogsDto> {
    return requestData<LogsDto>(
      `/docker/containers/${encodeURIComponent(ref)}/logs?tail=${encodeURIComponent(String(tail))}`
    );
  },

  // Services système : état, redémarrage confirmé, journaux.
  getServices(): Promise<ServiceDto[]> {
    return requestData<ServiceDto[]>('/services');
  },
  restartService(name: string): Promise<{ name: string; status: string }> {
    return requestData(`/services/${encodeURIComponent(name)}/restart`, {
      method: 'POST',
      body: { confirm: true },
    });
  },
  getServiceLogs(name: string, lines = 100): Promise<LogsDto> {
    return requestData<LogsDto>(
      `/services/${encodeURIComponent(name)}/logs?lines=${encodeURIComponent(String(lines))}`
    );
  },

  // Alertes : liste (acquittées incluses sur demande) et acquittement.
  getAlertsWithHistory(includeAcknowledged = true): Promise<AlertDto[]> {
    return requestData<AlertDto[]>(
      `/alerts?include_acknowledged=${includeAcknowledged ? 'true' : 'false'}`
    );
  },
  acknowledgeAlert(alertId: string): Promise<AlertDto> {
    return requestData<AlertDto>(`/alerts/${encodeURIComponent(alertId)}/ack`, {
      method: 'POST',
      body: {},
    });
  },

  // Disques, sécurité, sites, tâches, audit (lecture seule).
  getDisks(): Promise<{ data: DisksDto; meta: ApiMeta | undefined }> {
    return requestEnvelope<DisksDto>('/storage/disks').then((env) => ({
      data: env.data,
      meta: env.meta,
    }));
  },
  getSecurity(): Promise<{ data: SecurityDto; meta: ApiMeta | undefined }> {
    return requestEnvelope<SecurityDto>('/security').then((env) => ({
      data: env.data,
      meta: env.meta,
    }));
  },
  getTasks(): Promise<{ data: TaskDto[]; meta: ApiMeta | undefined }> {
    return requestEnvelope<TaskDto[]>('/tasks').then((env) => ({ data: env.data, meta: env.meta }));
  },
  getAudit(limit = 100): Promise<AuditResponse> {
    return requestEnvelope<AuditEntryDto[]>(`/audit?limit=${encodeURIComponent(String(limit))}`).then(
      (env) => ({ data: env.data, meta: env.meta })
    );
  },

  // Sauvegardes : dépôts, historique, lancement confirmé.
  getBackupRepos(): Promise<BackupRepoDto[]> {
    return requestData<BackupRepoDto[]>('/backups/repos');
  },
  getBackupReposWithMeta(): Promise<{ data: BackupRepoDto[]; meta: ApiMeta | undefined }> {
    return requestEnvelope<BackupRepoDto[]>('/backups/repos').then((env) => ({
      data: env.data,
      meta: env.meta,
    }));
  },
  getBackupRuns(limit = 50): Promise<BackupRunDto[]> {
    return requestData<BackupRunDto[]>(`/backups/runs?limit=${encodeURIComponent(String(limit))}`);
  },
  runBackup(repo: string): Promise<JobDto> {
    return requestData<JobDto>('/maintenance/backups/run', {
      method: 'POST',
      body: { repo, confirm: true },
    });
  },
  restoreTestBackup(repo: string): Promise<JobDto> {
    return requestData<JobDto>('/maintenance/backups/restore-test', {
      method: 'POST',
      body: { repo, confirm: true },
    });
  },

  // Maintenance : nettoyage confirmé et suivi des tâches.
  dockerPrune(scope: 'images' | 'cache' | 'all'): Promise<JobDto> {
    return requestData<JobDto>('/maintenance/docker/prune', {
      method: 'POST',
      body: { scope, confirm: true },
    });
  },
  aptPurge(): Promise<JobDto> {
    return requestData<JobDto>('/maintenance/apt/purge', {
      method: 'POST',
      body: { confirm: true },
    });
  },
  journalVacuum(): Promise<JobDto> {
    return requestData<JobDto>('/maintenance/journal/vacuum', {
      method: 'POST',
      body: { confirm: true },
    });
  },
  updateStack(stack: string): Promise<JobDto> {
    return requestData<JobDto>(`/maintenance/stacks/${encodeURIComponent(stack)}/update`, {
      method: 'POST',
      body: { confirm: true },
    });
  },
  getJobs(limit = 20): Promise<JobDto[]> {
    return requestData<JobDto[]>(`/jobs?limit=${encodeURIComponent(String(limit))}`);
  },
  getJob(jobId: string): Promise<JobDto> {
    return requestData<JobDto>(`/jobs/${encodeURIComponent(jobId)}`);
  },

  // Historique agrégé des métriques : 24 h, 7 j, 30 j.
  getMetricsHistory(range: MetricsHistoryRange, metric: string): Promise<MetricsHistoryPoint[]> {
    return requestData<MetricsHistoryPoint[]>(
      `/metrics/history?range=${encodeURIComponent(range)}&metric=${encodeURIComponent(metric)}`
    );
  },

  // Fichiers : arborescence, recherche, dossier, envoi (fichiers/dossiers),
  // renommage, aperçu/édition, téléchargement, suppression.
  getFiles(path = ''): Promise<FileListResponse> {
    return requestEnvelope<FileEntryDto[]>(`/files?path=${encodeURIComponent(path)}`).then((env) => ({
      data: env.data,
      meta: env.meta,
    }));
  },
  searchFiles(path: string, query: string): Promise<FileEntryDto[]> {
    return requestData<FileEntryDto[]>(
      `/files/search?path=${encodeURIComponent(path)}&q=${encodeURIComponent(query)}`
    );
  },
  createFolder(path: string, name: string): Promise<FileEntryDto> {
    return requestData<FileEntryDto>('/files/folders', {
      method: 'POST',
      body: { path, name },
    });
  },
  uploadFiles(path: string, files: File[], relativePaths?: string[]): Promise<FileEntryDto[]> {
    const form = new FormData();
    files.forEach((file, index) => {
      form.append('files', file);
      form.append('paths', relativePaths?.[index] ?? file.name);
    });
    return uploadData<FileEntryDto[]>(`/files/upload?path=${encodeURIComponent(path)}`, form);
  },
  renameFile(path: string, newName: string): Promise<FileEntryDto> {
    return requestData<FileEntryDto>('/files/rename', {
      method: 'POST',
      body: { path, new_name: newName },
    });
  },
  getFileContent(path: string): Promise<FileTextDto> {
    return requestData<FileTextDto>(`/files/content?path=${encodeURIComponent(path)}`);
  },
  saveFileContent(path: string, content: string, expectedSha256: string): Promise<FileEntryDto> {
    return requestData<FileEntryDto>('/files/content', {
      method: 'PUT',
      body: { path, content, expected_sha256: expectedSha256 },
    });
  },
  deleteFile(path: string): Promise<{ deleted: string }> {
    return requestData<{ deleted: string }>(`/files?path=${encodeURIComponent(path)}`, {
      method: 'DELETE',
    });
  },

  // Commandes prédéfinies : catalogue, exécution, historique.
  getCommands(): Promise<CommandCatalogItemDto[]> {
    return requestData<CommandCatalogItemDto[]>('/commands');
  },
  runCommand(commandId: string, params: Record<string, string | number>): Promise<CommandRunDto> {
    return requestData<CommandRunDto>('/commands/run', {
      method: 'POST',
      body: { id: commandId, params },
    });
  },
  getCommandHistory(limit = 50): Promise<CommandRunDto[]> {
    return requestData<CommandRunDto[]>(
      `/commands/history?limit=${encodeURIComponent(String(limit))}`
    );
  },
};

export type { AuthUser };
