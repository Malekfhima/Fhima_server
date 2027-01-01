// Libellés français des codes renvoyés par l'API. Un code inconnu reste affiché tel quel.

const ACTIONS: Record<string, string> = {
  login: 'Connexion',
  logout: 'Déconnexion',
  csrf_invalid: 'Requête refusée (jeton CSRF)',
  run: 'Commande exécutée',
  database_read: 'Collection consultée',
  document_delete: 'Document supprimé',
  container_start: 'Conteneur démarré',
  container_stop: 'Conteneur arrêté',
  container_restart: 'Conteneur redémarré',
  service_restart: 'Service redémarré',
  docker_prune: 'Nettoyage Docker',
  apt_purge: 'Purge du cache APT',
  journal_vacuum: 'Réduction des journaux',
  stack_update: 'Mise à jour de stack',
  backup_run: 'Sauvegarde',
  restore_test: 'Test de restauration',
  backup_restore_test: 'Test de restauration',
  notifications_test: 'Test de notification',
  delete: 'Suppression',
  upload: 'Envoi de fichier',
  download: 'Téléchargement',
  rename: 'Renommage',
};

export function actionLabel(code: string): string {
  return ACTIONS[code] ?? code;
}

const UNITS: [RegExp, string, string][] = [
  [/seconds?/, 'seconde', 'secondes'],
  [/minutes?/, 'minute', 'minutes'],
  [/hours?/, 'heure', 'heures'],
  [/days?/, 'jour', 'jours'],
  [/weeks?/, 'semaine', 'semaines'],
  [/months?/, 'mois', 'mois'],
  [/years?/, 'an', 'ans'],
];

/** « 2 days » → « 2 jours », « About an hour » → « 1 heure ». */
function durationFr(text: string): string {
  const count = /\d+/.exec(text)?.[0] ?? '1';
  const unit = UNITS.find(([pattern]) => pattern.test(text));
  if (!unit) return text;
  return `${count} ${Number(count) > 1 ? unit[2] : unit[1]}`;
}

export interface ContainerState {
  label: string;
  detail: string;
  tone: 'success' | 'warning' | 'danger' | 'muted';
}

/** Traduit l'état Docker. Un arrêt avec le code 0 est normal : ce n'est pas une erreur. */
export function containerState(
  status: string,
  state: string,
  health: string | null | undefined,
  text: string
): ContainerState {
  const since = text.replace(/\s*\(.*?\)/g, '').replace(/^(Up|Exited|Restarting)\s*/, '').replace(/ ago$/, '');
  if (state === 'restarting') {
    return { label: 'Redémarre en boucle', detail: since ? `Il y a ${durationFr(since)}` : '', tone: 'danger' };
  }
  if (status === 'paused') return { label: 'En pause', detail: '', tone: 'warning' };
  if (status === 'running') {
    const detail = since ? `Depuis ${durationFr(since)}` : '';
    if (health === 'unhealthy') return { label: 'En mauvaise santé', detail, tone: 'danger' };
    if (health === 'starting') return { label: 'Démarrage', detail, tone: 'warning' };
    return { label: health === 'healthy' ? 'Actif · sain' : 'Actif', detail, tone: 'success' };
  }
  const code = /\((\d+)\)/.exec(text)?.[1];
  const detail = since && code !== undefined ? `Il y a ${durationFr(since)}` : '';
  // 143 : arrêt demandé (SIGTERM), par exemple depuis ce tableau de bord.
  if (code === undefined || code === '0' || code === '143') return { label: 'Arrêté', detail, tone: 'muted' };
  return { label: `Arrêté en erreur (code ${code})`, detail, tone: 'danger' };
}
