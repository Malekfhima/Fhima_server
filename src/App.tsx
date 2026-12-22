import { useCallback, useEffect, useState } from 'react';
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
import {
  formatBytesFr,
  formatFrenchDateTime,
  formatFrenchTime,
  INITIAL_STATE,
} from './data/initialState';
import {
  AuditEntry,
  CommandExecution,
  CommandId,
  FeedbackState,
  FileEntry,
  NotificationSettings,
  RouteId,
  SentinelState,
  UploadTransfer,
} from './types/sentinel';

const STORAGE_KEY = 'sentinel-ubuntu-state-v1';

function loadState(): SentinelState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw) as Partial<SentinelState>;
    return {
      ...INITIAL_STATE,
      ...parsed,
      notifications: {
        ...INITIAL_STATE.notifications,
        ...(parsed.notifications ?? {}),
      },
    };
  } catch {
    return INITIAL_STATE;
  }
}

export default function App() {
  const [state, setState] = useState<SentinelState>(loadState);
  const [activeRoute, setActiveRoute] = useState<RouteId>('overview');
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [dataAgeSeconds, setDataAgeSeconds] = useState(4);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [commandInitialService, setCommandInitialService] = useState<string | undefined>(undefined);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [state.darkMode]);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  // Data freshness counter
  useEffect(() => {
    const id = window.setInterval(() => {
      setDataAgeSeconds((prev) => (prev >= 59 ? 1 : prev + 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Advance uploading transfers smoothly
  useEffect(() => {
    const hasActiveUpload = state.transfers.some((t) => t.status === 'uploading');
    if (!hasActiveUpload) return;

    const timer = window.setInterval(() => {
      setState((prev) => {
        const nextTransfers = prev.transfers.map((tr) => {
          if (tr.status !== 'uploading') return tr;
          const nextPct = Math.min(100, tr.progress + 8);
          if (nextPct >= 100) {
            return {
              ...tr,
              progress: 100,
              status: 'done' as const,
              note: 'Envoyé · audité',
            };
          }
          return { ...tr, progress: nextPct };
        });
        return { ...prev, transfers: nextTransfers };
      });
    }, 1400);

    return () => window.clearInterval(timer);
  }, [state.transfers]);

  const appendAudit = useCallback(
    (
      prev: SentinelState,
      entry: Omit<AuditEntry, 'id' | 'timestamp' | 'actor'>
    ): AuditEntry[] => {
      const now = formatFrenchDateTime().slice(0, 10).replace('/2026', '').replace('/2027', '');
      const ts = `${now} ${formatFrenchTime()}`;
      const full: AuditEntry = {
        id: `au-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: ts,
        actor: 'admin',
        ...entry,
      };
      return [full, ...prev.auditLog];
    },
    []
  );

  const handleNavigate = (route: RouteId) => {
    setActiveRoute(route);
    setFeedback(null);
    if (route !== 'commands') {
      setCommandInitialService(undefined);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    window.setTimeout(() => {
      setDataAgeSeconds(0);
      setIsRefreshing(false);
    }, 450);
  };

  const handleToggleTheme = () => {
    setState((prev) => ({ ...prev, darkMode: !prev.darkMode }));
  };

  const handleResetDemo = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(INITIAL_STATE);
    setFeedback({
      tone: 'info',
      message: 'Session réinitialisée avec les données initiales de ubuntu-home-srv01.',
    });
  };

  // Restart immich-machine-learning (linked across Overview, Docker, Alerts, Audit)
  const handleRestartImmich = () => {
    setState((prev) => ({
      ...prev,
      containers: prev.containers.map((c) =>
        c.name === 'immich-machine-learning'
          ? {
              ...c,
              status: 'running',
              uptime: "À l'instant",
              cpu: '1,4 %',
              memory: '612 Mo / 4,0 Go',
              exitCode: undefined,
              note: undefined,
            }
          : c
      ),
      alerts: prev.alerts.map((a) =>
        a.id === 'alert-immich' ? { ...a, acknowledged: true } : a
      ),
      auditLog: appendAudit(prev, {
        category: 'Docker',
        action: 'Redémarrage du conteneur',
        target: 'immich-machine-learning',
        result: 'success',
        resultLabel: 'Actif',
      }),
    }));
    setFeedback({
      tone: 'success',
      message: 'Conteneur immich-machine-learning redémarré avec succès.',
    });
  };

  // Clean Docker cache (linked across Overview, Disks, Maintenance, Alerts, Audit)
  const handleCleanDocker = () => {
    setState((prev) => {
      const reclaimed = prev.dockerReclaimableGb;
      if (reclaimed <= 0) return prev;
      return {
        ...prev,
        dockerReclaimableGb: 0,
        partitions: prev.partitions.map((p) =>
          p.mount === '/var/lib/docker'
            ? {
                ...p,
                usedGb: Math.max(40, p.usedGb - reclaimed),
                displayUsed: Math.max(40, p.usedGb - reclaimed)
                  .toFixed(1)
                  .replace('.', ','),
                saturation: '> 6 mois',
                saturationTone: 'success',
                trend7d: '+0,24 Go / j',
              }
            : p
        ),
        alerts: prev.alerts.map((a) =>
          a.id === 'alert-docker-disk' ? { ...a, acknowledged: true } : a
        ),
        auditLog: appendAudit(prev, {
          category: 'Maintenance',
          action: 'Nettoyage cache Docker (system prune)',
          target: '/var/lib/docker',
          result: 'success',
          resultLabel: `-${reclaimed.toFixed(1).replace('.', ',')} Go`,
        }),
      };
    });
    setFeedback({
      tone: 'success',
      message: 'Cache Docker nettoyé : 18,6 Go libérés sur /var/lib/docker.',
    });
  };

  const handleCleanApt = () => {
    const freed = state.aptCacheMb;
    setState((prev) => ({
      ...prev,
      aptCacheMb: 0,
      partitions: prev.partitions.map((p) =>
        p.mount === '/'
          ? {
              ...p,
              usedGb: Math.max(10, p.usedGb - freed / 1024),
              displayUsed: Math.max(10, p.usedGb - freed / 1024)
                .toFixed(1)
                .replace('.', ','),
            }
          : p
      ),
      auditLog: appendAudit(prev, {
        category: 'Maintenance',
        action: 'Purge du cache APT',
        target: '/var/cache/apt/archives',
        result: 'success',
        resultLabel: `-${freed} Mo`,
      }),
    }));
    setFeedback({
      tone: 'success',
      message: `Cache APT purgé (${freed} Mo libérés sur /).`,
    });
  };

  const handleCleanJournal = () => {
    const freed = Math.max(0, state.journalSizeMb - 250);
    setState((prev) => ({
      ...prev,
      journalSizeMb: 250,
      auditLog: appendAudit(prev, {
        category: 'Maintenance',
        action: 'Rotation des journaux systemd',
        target: 'journalctl --vacuum-size=250M',
        result: 'success',
        resultLabel: `-${freed} Mo`,
      }),
    }));
    setFeedback({
      tone: 'success',
      message: `Journaux systemd réduits à 250 Mo (${freed} Mo libérés).`,
    });
  };

  const handleContainerAction = (containerId: string, action: 'start' | 'restart' | 'stop') => {
    const target = state.containers.find((c) => c.id === containerId);
    if (!target) return;

    if (target.name === 'immich-machine-learning' && action !== 'stop') {
      handleRestartImmich();
      return;
    }

    setState((prev) => ({
      ...prev,
      containers: prev.containers.map((c) => {
        if (c.id !== containerId) return c;
        if (action === 'stop') {
          return {
            ...c,
            status: 'exited',
            uptime: "Arrêté à l'instant",
            cpu: '0,0 %',
            memory: '0 Mo',
            exitCode: 0,
            note: 'Arrêt manuel',
          };
        }
        return {
          ...c,
          status: 'running',
          uptime: "À l'instant",
          exitCode: undefined,
          note: undefined,
        };
      }),
      auditLog: appendAudit(prev, {
        category: 'Docker',
        action:
          action === 'stop'
            ? 'Arrêt du conteneur'
            : action === 'start'
              ? 'Démarrage du conteneur'
              : 'Redémarrage du conteneur',
        target: target.name,
        result: 'success',
        resultLabel: action === 'stop' ? 'Arrêté' : 'Actif',
      }),
    }));

    setFeedback({
      tone: 'success',
      message: `Conteneur ${target.name} ${
        action === 'stop' ? 'arrêté' : action === 'start' ? 'démarré' : 'redémarré'
      } avec succès.`,
    });
  };

  const handleRestartService = (serviceId: string) => {
    const target = state.services.find((s) => s.id === serviceId);
    if (!target) return;
    setState((prev) => ({
      ...prev,
      services: prev.services.map((s) =>
        s.id === serviceId ? { ...s, uptime: "À l'instant" } : s
      ),
      auditLog: appendAudit(prev, {
        category: 'Services',
        action: 'Redémarrage du service systemd',
        target: target.unit,
        result: 'success',
        resultLabel: 'Actif',
      }),
    }));
    setFeedback({
      tone: 'success',
      message: `Service ${target.unit} redémarré et vérifié actif.`,
    });
  };

  const handleRunBackup = () => {
    const dateStr = formatFrenchDateTime();
    setState((prev) => ({
      ...prev,
      backupRuns: [
        {
          id: `b-${Date.now()}`,
          date: dateStr,
          target: 'restic-nas-local',
          size: '48,4 Go',
          duration: '6 min 18 s',
          status: 'success',
          statusLabel: 'Réussie',
        },
        ...prev.backupRuns,
      ],
      auditLog: appendAudit(prev, {
        category: 'Sauvegardes',
        action: 'Sauvegarde manuelle déclenchée',
        target: 'restic-nas-local',
        result: 'success',
        resultLabel: '48,4 Go',
      }),
    }));
    setFeedback({
      tone: 'success',
      message:
        'Sauvegarde manuelle déclenchée sur restic-nas-local. Progression suivie dans le journal.',
    });
  };

  const handleAddFiles = (fileList: FileList | null, targetDir: string) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);

    const newTransfers: UploadTransfer[] = [];
    const newEntries: FileEntry[] = [];

    incoming.forEach((f, idx) => {
      const exists = state.files.some(
        (existing) => existing.path === targetDir && existing.name === f.name
      );
      const sizeLabel = formatBytesFr(f.size);
      const id = `tr-${Date.now()}-${idx}`;
      if (exists) {
        newTransfers.push({
          id,
          name: f.name,
          sizeLabel,
          progress: 100,
          status: 'duplicate',
          targetDir,
          note: 'Doublon détecté',
        });
      } else {
        newTransfers.push({
          id,
          name: f.name,
          sizeLabel,
          progress: 24,
          status: 'uploading',
          targetDir,
        });
        newEntries.push({
          id: `f-${Date.now()}-${idx}`,
          path: targetDir,
          name: f.name,
          isFolder: false,
          sizeLabel,
          sizeBytes: f.size,
          permissions: '-rw-r-----',
          modified: "Aujourd'hui",
          kind: f.name.endsWith('.gz') || f.name.endsWith('.zip') ? 'archive' : 'text',
        });
      }
    });

    setState((prev) => ({
      ...prev,
      transfers: [...newTransfers, ...prev.transfers],
      files: [...prev.files, ...newEntries],
      auditLog: appendAudit(prev, {
        category: 'Fichiers',
        action: `Envoi de ${incoming.length} fichier${incoming.length > 1 ? 's' : ''}`,
        target: targetDir,
        result: 'success',
        resultLabel: 'En file',
      }),
    }));

    setFeedback({
      tone: 'info',
      message: `${incoming.length} fichier${incoming.length > 1 ? 's' : ''} ajouté${
        incoming.length > 1 ? 's' : ''
      } à la file d'envoi vers ${targetDir}.`,
    });
  };

  const handleCancelTransfer = (transferId: string) => {
    setState((prev) => ({
      ...prev,
      transfers: prev.transfers.filter((t) => t.id !== transferId),
    }));
  };

  const handleResolveDuplicate = (
    transferId: string,
    action: 'replace' | 'keep-both' | 'ignore'
  ) => {
    const tr = state.transfers.find((t) => t.id === transferId);
    if (!tr) return;

    setState((prev) => {
      let nextFiles = prev.files;
      if (action === 'keep-both') {
        const dot = tr.name.lastIndexOf('.');
        const copyName =
          dot > 0
            ? `${tr.name.slice(0, dot)}-copie${tr.name.slice(dot)}`
            : `${tr.name}-copie`;
        nextFiles = [
          ...prev.files,
          {
            id: `f-${Date.now()}`,
            path: tr.targetDir,
            name: copyName,
            isFolder: false,
            sizeLabel: tr.sizeLabel,
            sizeBytes: 4200,
            permissions: '-rw-r-----',
            modified: "Aujourd'hui",
            kind: 'text',
          },
        ];
      }

      const nextTransfers =
        action === 'ignore'
          ? prev.transfers.filter((t) => t.id !== transferId)
          : prev.transfers.map((t) =>
              t.id === transferId
                ? {
                    ...t,
                    status: 'done' as const,
                    note: action === 'replace' ? 'Remplacé · audité' : 'Copie conservée',
                  }
                : t
            );

      return {
        ...prev,
        files: nextFiles,
        transfers: nextTransfers,
        auditLog: appendAudit(prev, {
          category: 'Fichiers',
          action:
            action === 'replace'
              ? 'Doublon remplacé'
              : action === 'keep-both'
                ? 'Doublon conservé (copie)'
                : 'Doublon ignoré',
          target: `${tr.targetDir}/${tr.name}`,
          result: 'success',
          resultLabel: action === 'ignore' ? 'Ignoré' : 'Audité',
        }),
      };
    });
  };

  const handleDeleteFile = (file: FileEntry) => {
    setState((prev) => ({
      ...prev,
      files: prev.files.filter((f) => f.id !== file.id),
      auditLog: appendAudit(prev, {
        category: 'Fichiers',
        action: 'Suppression de fichier',
        target: `${file.path}/${file.name}`,
        result: 'success',
        resultLabel: `-${file.sizeLabel}`,
      }),
    }));
    setFeedback({
      tone: 'success',
      message: `Fichier ${file.name} supprimé et consigné dans le journal d'audit.`,
    });
  };

  const handleExecuteCommand = (
    commandId: CommandId,
    params: { service: string; lines: string; partition: string }
  ): CommandExecution => {
    const ts = formatFrenchTime();
    let commandLine = '';
    let output = '';
    let duration = '0,09 s';

    if (commandId === 'journalctl') {
      commandLine = `journalctl -u ${params.service}.service -n ${params.lines} --no-pager`;
      duration = '0,14 s';
      if (params.service === 'docker') {
        const immichRunning =
          state.containers.find((c) => c.name === 'immich-machine-learning')?.status === 'running';
        output = `déc. 22 ${ts} ubuntu-home-srv01 dockerd[1428]: time="2026-12-22T${ts}Z" level=info msg="Network bridge_media verified: 14 active endpoints"\ndéc. 22 ${ts} ubuntu-home-srv01 dockerd[1428]: time="2026-12-22T${ts}Z" level=info msg="Daemon healthcheck OK · ${
          immichRunning ? '14 running, 0 exited' : '13 running, 1 exited'
        }"\n-- ${params.lines} lignes demandées (sortie tronquée à l'extrémité récente) --`;
      } else if (params.service === 'ssh') {
        output = `déc. 22 ${ts} ubuntu-home-srv01 sshd[912]: Server listening on 100.84.12.5 port 22.\ndéc. 22 ${ts} ubuntu-home-srv01 sshd[912]: PasswordAuthentication no · PubkeyAuthentication yes\ndéc. 22 ${ts} ubuntu-home-srv01 sshd[1842]: Accepted publickey for admin from 100.84.12.18 port 51924 ssh2`;
      } else if (params.service === 'tailscaled') {
        output = `déc. 22 ${ts} ubuntu-home-srv01 tailscaled[804]: active; direct 192.168.1.42:41641\ndéc. 22 ${ts} ubuntu-home-srv01 tailscaled[804]: health(warnable=none): ok`;
      } else {
        output = `déc. 22 ${ts} ubuntu-home-srv01 systemd[1]: Starting ufw.service - Uncomplicated firewall...\ndéc. 22 ${ts} ubuntu-home-srv01 systemd[1]: Finished ufw.service - Uncomplicated firewall.`;
      }
    } else if (commandId === 'df') {
      commandLine = `df -h ${params.partition}`;
      duration = '0,04 s';
      const p = state.partitions.find((x) => x.mount === params.partition);
      const pct = p && p.totalGb > 0 ? Math.round((p.usedGb / p.totalGb) * 100) : 0;
      const avail = p ? Math.max(0, p.totalGb - p.usedGb).toFixed(1) : '0';
      output = `Sys. de fichiers  Taille  Utilisé  Dispo  Uti% Monté sur\n${p?.device ?? '/dev/nvme0n1p3'}     ${p?.displayTotal ?? '140G'}   ${p?.displayUsed ?? '122'}G   ${avail}G   ${pct}% ${params.partition}`;
    } else if (commandId === 'docker-ps') {
      commandLine = 'docker ps --format "table {{.Names}}\\t{{.Status}}\\t{{.Ports}}"';
      duration = '0,11 s';
      output = [
        'NAMES                      STATUS                   PORTS',
        ...state.containers.map(
          (c) =>
            `${c.name.padEnd(26)} ${(c.status === 'running' ? `Up ${c.uptime}` : `Exited (${c.exitCode ?? 0})`).padEnd(24)} ${c.ports}`
        ),
      ].join('\n');
    } else if (commandId === 'ufw') {
      commandLine = 'ufw status verbose';
      duration = '0,08 s';
      output = `État : actif\nJournalisation : on (low)\nPar défaut : deny (incoming), allow (outgoing), deny (routed)\n\nVers                       Action      De\n----                       ------      --\n22/tcp on tailscale0       ALLOW IN    Anywhere\n80/tcp                     ALLOW IN    Anywhere\n443/tcp                    ALLOW IN    Anywhere\n41641/udp                  ALLOW IN    Anywhere`;
    } else {
      commandLine = 'tailscale status';
      duration = '0,06 s';
      output = `100.84.12.5   ubuntu-home-srv01  admin@       linux   -\n100.84.12.18  macbook-pro        admin@       macOS   active; direct 192.168.1.14:41641\n100.84.12.24  iphone-16          admin@       iOS     offline, last seen 2h ago`;
    }

    const exec: CommandExecution = {
      id: `cmd-${Date.now()}`,
      timestamp: ts,
      commandLine,
      user: 'admin',
      exitCode: 0,
      duration,
      output,
    };

    setState((prev) => ({
      ...prev,
      commandHistory: [exec, ...prev.commandHistory],
      auditLog: appendAudit(prev, {
        category: 'Commandes',
        action: `Exécution ${commandId}`,
        target: commandLine,
        result: 'success',
        resultLabel: 'Réussie (0)',
      }),
    }));

    return exec;
  };

  const handleAcknowledgeAlert = (alertId: string) => {
    const target = state.alerts.find((a) => a.id === alertId);
    setState((prev) => ({
      ...prev,
      alerts: prev.alerts.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a)),
      auditLog: appendAudit(prev, {
        category: 'Alertes',
        action: "Acquittement d'alerte",
        target: target?.title ?? alertId,
        result: 'success',
        resultLabel: 'Acquittée',
      }),
    }));
    setFeedback({
      tone: 'info',
      message: 'Alerte acquittée et consignée dans le journal d’audit.',
    });
  };

  const handleSaveSettings = (next: NotificationSettings) => {
    setState((prev) => ({
      ...prev,
      notifications: next,
      auditLog: appendAudit(prev, {
        category: 'Paramètres',
        action: 'Mise à jour des notifications et seuils',
        target: `Seuil disque ${next.diskAlertThreshold} % · RAM ${next.ramAlertThreshold} %`,
        result: 'success',
        resultLabel: 'Enregistré',
      }),
    }));
    setFeedback({
      tone: 'success',
      message: 'Paramètres de notification enregistrés et journalisés.',
    });
  };

  const handleTestNotification = (chatId: string) => {
    setState((prev) => ({
      ...prev,
      notifications: {
        ...prev.notifications,
        telegramLastSent: `aujourd'hui ${formatFrenchTime().slice(0, 5)}`,
      },
      auditLog: appendAudit(prev, {
        category: 'Paramètres',
        action: 'Notification de test Telegram',
        target: `Chat ID ${chatId}`,
        result: 'success',
        resultLabel: 'Envoyé',
      }),
    }));
    setFeedback({
      tone: 'success',
      message: `Notification de test envoyée sur Telegram (Chat ID ${chatId}).`,
    });
  };

  const activeAlertCount = state.alerts.filter((a) => !a.acknowledged).length;
  const sitesOnlineCount = state.sites.filter((s) => s.status === 'online').length;
  const lastBackupDate = state.backupRuns[0]
    ? `Aujourd'hui · ${state.backupRuns[0].date.slice(11, 16)}`
    : "Aujourd'hui · 03:14";

  return (
    <Layout
      activeRoute={activeRoute}
      onNavigate={handleNavigate}
      darkMode={state.darkMode}
      onToggleTheme={handleToggleTheme}
      activeAlertCount={activeAlertCount}
      pendingUpdatesCount={state.packages.length}
      containerCount={state.containers.length}
      serviceCount={state.services.length}
      dataAgeSeconds={dataAgeSeconds}
      isRefreshing={isRefreshing}
      onRefresh={handleRefresh}
      onResetDemo={handleResetDemo}
    >
      {activeRoute === 'overview' && (
        <OverviewView
          alerts={state.alerts}
          partitions={state.partitions}
          diskAlertThreshold={state.notifications.diskAlertThreshold}
          pendingUpdatesCount={state.packages.length}
          rebootRequired={state.rebootRequired}
          lastBackupDate={lastBackupDate}
          sitesOnlineCount={sitesOnlineCount}
          sitesTotalCount={state.sites.length}
          feedback={feedback}
          onClearFeedback={() => setFeedback(null)}
          onNavigate={handleNavigate}
          onRestartImmich={handleRestartImmich}
          onCleanDocker={handleCleanDocker}
        />
      )}

      {activeRoute === 'docker' && (
        <DockerView
          containers={state.containers}
          feedback={feedback}
          onClearFeedback={() => setFeedback(null)}
          onContainerAction={handleContainerAction}
        />
      )}

      {activeRoute === 'services' && (
        <ServicesView
          services={state.services}
          feedback={feedback}
          onClearFeedback={() => setFeedback(null)}
          onRestartService={handleRestartService}
          onViewLogs={(unit) => {
            setCommandInitialService(unit);
            setActiveRoute('commands');
            setFeedback(null);
          }}
        />
      )}

      {activeRoute === 'disks' && (
        <DisksView
          physicalDisks={state.physicalDisks}
          partitions={state.partitions}
          diskAlertThreshold={state.notifications.diskAlertThreshold}
        />
      )}

      {activeRoute === 'sites' && <SitesView sites={state.sites} />}

      {activeRoute === 'maintenance' && (
        <MaintenanceView
          dockerReclaimableGb={state.dockerReclaimableGb}
          aptCacheMb={state.aptCacheMb}
          journalSizeMb={state.journalSizeMb}
          feedback={feedback}
          onClearFeedback={() => setFeedback(null)}
          onCleanDocker={handleCleanDocker}
          onCleanApt={handleCleanApt}
          onCleanJournal={handleCleanJournal}
        />
      )}

      {activeRoute === 'backups' && (
        <BackupsView
          repos={state.backupRepos}
          runs={state.backupRuns}
          feedback={feedback}
          onClearFeedback={() => setFeedback(null)}
          onRunBackup={handleRunBackup}
        />
      )}

      {activeRoute === 'updates' && (
        <UpdatesView packages={state.packages} rebootRequired={state.rebootRequired} />
      )}

      {activeRoute === 'tasks' && <TasksView tasks={state.tasks} />}

      {activeRoute === 'files' && (
        <FilesView
          files={state.files}
          transfers={state.transfers}
          feedback={feedback}
          onClearFeedback={() => setFeedback(null)}
          onAddFiles={handleAddFiles}
          onCancelTransfer={handleCancelTransfer}
          onResolveDuplicate={handleResolveDuplicate}
          onDeleteFile={handleDeleteFile}
        />
      )}

      {activeRoute === 'commands' && (
        <CommandsView
          commandHistory={state.commandHistory}
          initialService={commandInitialService}
          onExecuteCommand={handleExecuteCommand}
          onNavigate={handleNavigate}
        />
      )}

      {activeRoute === 'security' && <SecurityView />}

      {activeRoute === 'alerts' && (
        <AlertsView
          alerts={state.alerts}
          feedback={feedback}
          onClearFeedback={() => setFeedback(null)}
          onAcknowledgeAlert={handleAcknowledgeAlert}
          onRestartImmich={handleRestartImmich}
          onCleanDocker={handleCleanDocker}
          onNavigate={handleNavigate}
        />
      )}

      {activeRoute === 'audit' && <AuditView entries={state.auditLog} />}

      {activeRoute === 'settings' && (
        <SettingsView
          settings={state.notifications}
          feedback={feedback}
          onClearFeedback={() => setFeedback(null)}
          onSaveSettings={handleSaveSettings}
          onTestNotification={handleTestNotification}
        />
      )}
    </Layout>
  );
}
