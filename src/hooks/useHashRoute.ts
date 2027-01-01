import { useCallback, useEffect, useState } from 'react';
import { RouteId } from '../types/sentinel';

const ROUTES: readonly RouteId[] = [
  'overview',
  'docker',
  'databases',
  'services',
  'disks',
  'sites',
  'maintenance',
  'backups',
  'updates',
  'tasks',
  'files',
  'commands',
  'security',
  'alerts',
  'audit',
  'settings',
  'users',
  'sessions',
];

function readRoute(): RouteId {
  const raw = window.location.hash.replace(/^#\/?/, '');
  return ROUTES.find((route) => route === raw) ?? 'overview';
}

/**
 * Écran courant conservé dans l'URL (#/docker) : rechargement, bouton Retour
 * et favoris fonctionnent, sans règle de réécriture côté serveur.
 */
export function useHashRoute(): [RouteId, (route: RouteId) => void] {
  const [route, setRoute] = useState<RouteId>(readRoute);

  useEffect(() => {
    const sync = () => setRoute(readRoute());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const navigate = useCallback((next: RouteId) => {
    if (readRoute() !== next) window.location.hash = `/${next}`;
    setRoute(next);
  }, []);

  return [route, navigate];
}
