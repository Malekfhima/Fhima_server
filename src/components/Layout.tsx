import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  Bell,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cpu,
  DownloadCloud,
  Folder,
  Globe,
  HardDrive,
  Menu,
  Moon,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Terminal,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { HOST_INFO } from '../data/initialState';
import { RouteId } from '../types/sentinel';

interface LayoutProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  activeAlertCount: number;
  pendingUpdatesCount: number;
  containerCount: number;
  serviceCount: number;
  dataAgeSeconds: number;
  isRefreshing: boolean;
  onRefresh: () => void;
  onResetDemo: () => void;
  children: React.ReactNode;
}

interface NavItem {
  id: RouteId;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  badge?: number;
  badgeTone?: 'neutral' | 'warning' | 'danger';
}

export function Layout({
  activeRoute,
  onNavigate,
  darkMode,
  onToggleTheme,
  activeAlertCount,
  pendingUpdatesCount,
  containerCount,
  serviceCount,
  dataAgeSeconds,
  isRefreshing,
  onRefresh,
  onResetDemo,
  children,
}: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const groups: { title?: string; items: NavItem[]; dividerTop?: boolean }[] = [
    {
      items: [{ id: 'overview', label: "Vue d'ensemble", icon: Activity }],
    },
    {
      title: 'Infrastructure',
      items: [
        { id: 'docker', label: 'Docker', icon: Boxes, badge: containerCount, badgeTone: 'neutral' },
        { id: 'services', label: 'Services', icon: Cpu, badge: serviceCount, badgeTone: 'neutral' },
        { id: 'disks', label: 'Disques', icon: HardDrive },
        { id: 'sites', label: 'Sites', icon: Globe },
      ],
    },
    {
      title: 'Opérations',
      items: [
        { id: 'maintenance', label: 'Maintenance', icon: Wrench },
        { id: 'backups', label: 'Sauvegardes', icon: Archive },
        {
          id: 'updates',
          label: 'Mises à jour',
          icon: DownloadCloud,
          badge: pendingUpdatesCount > 0 ? pendingUpdatesCount : undefined,
          badgeTone: 'warning',
        },
        { id: 'tasks', label: 'Tâches', icon: CalendarClock },
        { id: 'files', label: 'Fichiers', icon: Folder },
        { id: 'commands', label: 'Commandes', icon: Terminal },
      ],
    },
    {
      title: 'Sécurité',
      items: [
        { id: 'security', label: 'Sécurité', icon: ShieldAlert },
        {
          id: 'alerts',
          label: 'Alertes',
          icon: Bell,
          badge: activeAlertCount > 0 ? activeAlertCount : undefined,
          badgeTone: 'danger',
        },
        { id: 'audit', label: 'Audit', icon: ScrollText },
      ],
    },
    {
      dividerTop: true,
      items: [{ id: 'settings', label: 'Paramètres', icon: Settings }],
    },
  ];

  const handleSelect = (id: RouteId) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = () => (
    <>
      <div className="flex flex-col min-h-0 flex-1">
        <div className="h-14 px-gutter-md flex items-center justify-between gap-gutter-sm border-b border-light-outline dark:border-dark-outline shrink-0">
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="flex items-center gap-gutter-sm text-left min-w-0"
          >
            <div className="w-8 h-8 rounded bg-light-primary-container dark:bg-dark-primary-container border border-accent/40 flex items-center justify-center text-accent shrink-0">
              <Server className="w-4 h-4" aria-hidden={true} />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate">
                Sentinel
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {HOST_INFO.os}
              </span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fermer la navigation"
            className="lg:hidden p-gutter-xs rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high"
          >
            <X className="w-4 h-4" aria-hidden={true} />
          </button>
        </div>

        <nav
          aria-label="Navigation principale"
          className="p-gutter-sm flex flex-col gap-gutter-md overflow-y-auto flex-1"
        >
          {groups.map((group, gi) => (
            <div
              key={gi}
              className={`flex flex-col gap-gutter-xs ${
                group.dividerTop
                  ? 'pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant'
                  : ''
              }`}
            >
              {group.title && (
                <span className="px-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {group.title}
                </span>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center justify-between gap-gutter-sm px-gutter-sm py-1.5 rounded font-label text-label-md transition-colors duration-state-change whitespace-nowrap ${
                      isActive
                        ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high hover:text-light-on-surface dark:hover:text-dark-on-surface'
                    }`}
                  >
                    <span className="flex items-center gap-gutter-sm min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${isActive ? 'text-accent' : ''}`}
                        aria-hidden={true}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined &&
                      (item.badgeTone === 'danger' ? (
                        <span
                          role="status"
                          className="inline-flex items-center justify-center min-w-[20px] h-5 px-gutter-xs rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-mono tabular-nums text-label-sm shrink-0"
                        >
                          {item.badge}
                        </span>
                      ) : item.badgeTone === 'warning' ? (
                        <span className="font-mono text-mono-sm tabular-nums text-warning shrink-0">
                          {item.badge}
                        </span>
                      ) : (
                        <span className="font-mono text-mono-sm tabular-nums shrink-0">
                          {item.badge}
                        </span>
                      ))}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      <div className="p-gutter-md border-t border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs shrink-0">
        <div className="flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" aria-hidden={true} />
          <span className="font-label text-label-sm">Tailscale chiffré · 2FA actif</span>
        </div>
        <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {HOST_INFO.tailscaleIp}
        </span>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 sticky top-0 h-screen flex-col justify-between bg-light-surface-container dark:bg-dark-surface-container border-r border-light-outline dark:border-dark-outline">
        {renderSidebarContent()}
      </aside>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-dark-background/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[85vw] h-full flex flex-col justify-between bg-light-surface-container dark:bg-dark-surface-container border-r border-light-outline dark:border-dark-outline">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 min-h-[56px] px-page-margin-mobile lg:px-page-margin py-gutter-xs bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex flex-wrap items-center gap-gutter-md min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir la navigation"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high"
            >
              <Menu className="w-4 h-4" aria-hidden={true} />
            </button>

            <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
              {HOST_INFO.hostname}
            </span>

            {activeAlertCount > 0 ? (
              <button
                type="button"
                onClick={() => onNavigate('alerts')}
                className="shrink-0 inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container border border-warning/40 hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                <span className="font-label text-label-sm">
                  Attention · {activeAlertCount} {activeAlertCount > 1 ? 'alertes' : 'alerte'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('alerts')}
                className="shrink-0 inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container border border-success/40 hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                <span className="font-label text-label-sm">Nominal · 0 alerte</span>
              </button>
            )}

            <div className="hidden sm:flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant pl-gutter-sm border-l border-light-outline dark:border-dark-outline whitespace-nowrap">
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
              <span className="font-body text-body-sm">Uptime :</span>
              <span className="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
                {HOST_INFO.uptime}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <div className="hidden sm:flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant whitespace-nowrap">
              <span className="inline-block w-2 h-2 rounded-full bg-success" aria-hidden="true" />
              <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Données : il y a {dataAgeSeconds} s
              </span>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              aria-label="Actualiser les métriques"
              className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-accent' : ''}`}
                aria-hidden={true}
              />
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Basculer le thème clair ou sombre"
              className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change"
            >
              {darkMode ? (
                <Sun className="w-4 h-4" aria-hidden={true} />
              ) : (
                <Moon className="w-4 h-4" aria-hidden={true} />
              )}
            </button>

            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                aria-expanded={userMenuOpen}
                className="inline-flex items-center gap-gutter-sm px-gutter-sm h-9 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-4 h-4 text-accent" aria-hidden={true} />
                <span className="font-label text-label-md">admin</span>
                <ChevronDown
                  className="w-3.5 h-3.5 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  aria-hidden={true}
                />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-60 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline shadow-lg p-gutter-xs flex flex-col gap-gutter-xs z-40">
                  <div className="px-gutter-sm py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <div className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                      admin
                    </div>
                    <div className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Tailscale · {HOST_INFO.tailscaleIp}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onNavigate('settings');
                    }}
                    className="flex items-center gap-gutter-sm px-gutter-sm py-1.5 rounded text-left font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high"
                  >
                    <Settings className="w-3.5 h-3.5" aria-hidden={true} />
                    <span>Paramètres &amp; notifications</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onNavigate('audit');
                    }}
                    className="flex items-center gap-gutter-sm px-gutter-sm py-1.5 rounded text-left font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high"
                  >
                    <ScrollText className="w-3.5 h-3.5" aria-hidden={true} />
                    <span>Journal d&apos;audit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onResetDemo();
                    }}
                    className="flex items-center gap-gutter-sm px-gutter-sm py-1.5 rounded text-left font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high border-t border-light-outline-variant dark:border-dark-outline-variant pt-1.5 mt-0.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden={true} />
                    <span>Réinitialiser la session</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-page-margin-mobile lg:p-page-margin flex flex-col gap-section max-w-[1200px] w-full">
          {children}
        </main>
      </div>
    </div>
  );
}
