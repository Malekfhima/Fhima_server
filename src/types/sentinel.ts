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

export interface FeedbackState {
  tone: 'success' | 'info' | 'warning' | 'error';
  message: string;
}
