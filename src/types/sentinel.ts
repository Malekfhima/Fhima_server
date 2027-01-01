export type RouteId =
  | 'overview'
  | 'docker'
  | 'databases'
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
  | 'settings'
  | 'users'
  | 'sessions';

export interface FeedbackState {
  tone: 'success' | 'info' | 'warning' | 'error';
  message: string;
}
