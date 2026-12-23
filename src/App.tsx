import { useCallback, useEffect, useState } from 'react';
import { useNavCounts } from './hooks/useNavCounts';
import { useMetricsStream } from './hooks/useMetricsStream';
import { useOverviewSummary } from './hooks/useOverviewSummary';
import { ApiError, api, onSessionExpired } from './api/client';
import { AuthUser, SessionResponse } from './api/types';
import { LoginScreen } from './components/LoginScreen';
import { Layout } from './components/Layout';
import { AlertsView } from './components/views/AlertsView';
import { AuditView } from './components/views/AuditView';
import { BackupsView } from './components/views/BackupsView';
import { CommandsView } from './components/views/CommandsView';
import { DisksView } from './components/views/DisksView';
import { DockerView } from './components/views/DockerView';
import { FilesView } from './components/views/FilesView';
import { MaintenanceView } from './components/views/MaintenanceView';
import { OverviewView } from './components/views/OverviewView';
import { SecurityView } from './components/views/SecurityView';
import { ServicesView } from './components/views/ServicesView';
import { SettingsView } from './components/views/SettingsView';
import { SitesView } from './components/views/SitesView';
import { TasksView } from './components/views/TasksView';
import { UpdatesView } from './components/views/UpdatesView';
import { RouteId } from './types/sentinel';

const THEME_KEY = 'sentinel-theme-v1';

function loadDarkMode(): boolean {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return raw === null ? true : raw === 'dark';
  } catch {
    return true;
  }
}

export default function App() {
  const [session, setSession] = useState<AuthUser | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(loadDarkMode);
  const [activeRoute, setActiveRoute] = useState<RouteId>('overview');

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignorer les erreurs de stockage.
    }
  }, [darkMode]);

  const handleToggleTheme = () => setDarkMode((prev) => !prev);

  const navCounts = useNavCounts(!!session && sessionLoaded);
  const streamEnabled = !!session && sessionLoaded && activeRoute === 'overview';
  const metricsStream = useMetricsStream(streamEnabled);
  const summary = useOverviewSummary(streamEnabled);

  useEffect(() => {
    let cancelled = false;
    api
      .me()
      .then((data) => {
        if (!cancelled) {
          setSession(data.user);
          setSessionLoaded(true);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === 'AUTH_LOCKED') {
          setLoginNotice('Le compte est temporairement bloqué après plusieurs tentatives échouées.');
        } else {
          setSessionLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!sessionLoaded || session) return undefined;
    const off = onSessionExpired(() => {
      setSession(null);
      setLoginNotice(
        'Session expirée. Vous êtes redirigé vers l’écran de connexion. Si le problème persiste, vérifiez que le backend est démarré.'
      );
    });
    return () => off();
  }, [session, sessionLoaded]);

  const handleLoginSuccess = useCallback((sess: SessionResponse) => {
    setSession(sess.user);
    setLoginNotice(null);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setSession(null);
      setActiveRoute('overview');
      setLoginNotice('Vous êtes déconnecté.');
    }
  }, []);

  const handleNavigate = useCallback((route: RouteId) => {
    setActiveRoute(route);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return (
    <>
      {!sessionLoaded ? (
        <div className="min-h-screen flex items-center justify-center bg-light-background dark:bg-dark-background text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <div className="flex flex-col items-center gap-gutter-sm">
            <div
              className="w-6 h-6 rounded-full border-2 border-accent border-t-transparent animate-spin"
              aria-hidden="true"
            />
            <div className="font-body text-body-md">Vérification de votre session…</div>
          </div>
        </div>
      ) : !session ? (
        <LoginScreen
          darkMode={darkMode}
          onToggleTheme={handleToggleTheme}
          notice={loginNotice}
          onSuccess={handleLoginSuccess}
        />
      ) : (
        <Layout
          activeRoute={activeRoute}
          onNavigate={handleNavigate}
          darkMode={darkMode}
          onToggleTheme={handleToggleTheme}
          activeAlertCount={navCounts.alerts}
          pendingUpdatesCount={navCounts.updates}
          containerCount={navCounts.containers}
          serviceCount={navCounts.services}
          onLogout={handleLogout}
          username={session.username}
        >
          {activeRoute === 'overview' && (
            <OverviewView
              snapshot={metricsStream.snapshot}
              points={metricsStream.points}
              status={metricsStream.status}
              lastUpdateAt={metricsStream.lastUpdateAt}
              summary={summary}
              onNavigate={handleNavigate}
            />
          )}
          {activeRoute === 'docker' && <DockerView />}
          {activeRoute === 'services' && <ServicesView />}
          {activeRoute === 'disks' && <DisksView />}
          {activeRoute === 'sites' && <SitesView />}
          {activeRoute === 'maintenance' && <MaintenanceView />}
          {activeRoute === 'backups' && <BackupsView />}
          {activeRoute === 'updates' && <UpdatesView />}
          {activeRoute === 'tasks' && <TasksView />}
          {activeRoute === 'files' && <FilesView />}
          {activeRoute === 'commands' && <CommandsView onNavigate={handleNavigate} />}
          {activeRoute === 'security' && <SecurityView />}
          {activeRoute === 'alerts' && <AlertsView onNavigate={handleNavigate} />}
          {activeRoute === 'audit' && <AuditView />}
          {activeRoute === 'settings' && <SettingsView />}
        </Layout>
      )}
    </>
  );
}
