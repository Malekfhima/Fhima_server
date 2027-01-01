import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  Bell,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Database,
  DownloadCloud,
  Folder,
  Globe,
  HardDrive,
  Menu,
  MonitorSmartphone,
  Moon,
  LogOut,
  ScrollText,
  Server,
  Settings,
  ShieldAlert,
  Sun,
  Terminal,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { RouteId } from '../types/sentinel';

interface LayoutProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  activeAlertCount: number | null;
  pendingUpdatesCount: number | null;
  containerCount: number | null;
  serviceCount: number | null;
  onLogout: () => void;
  username: string;
  role: string;
  children: React.ReactNode;
}

interface NavItem {
  id: RouteId;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  badge?: number;
  badgeTone?: 'neutral' | 'warning' | 'danger';
  adminOnly?: boolean;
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
  onLogout,
  username,
  role,
  children,
}: LayoutProps) {
  const isAdmin = role === 'admin';
  const roleLabel = isAdmin ? 'Administrateur' : 'Lecture seule';
  // Terminal ttyd sur le même hôte, port 8443 (HTTPS), nouvel onglet.
  const terminalUrl =
    typeof window !== 'undefined'
      ? `https://${window.location.hostname}:8443`
      : 'https://localhost:8443';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target?.closest?.('[data-user-menu]')) {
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
        {
          id: 'docker',
          label: 'Docker',
          icon: Boxes,
          badge: containerCount ?? undefined,
          badgeTone: 'neutral',
        },
        {
          id: 'services',
          label: 'Services',
          icon: Cpu,
          badge: serviceCount ?? undefined,
          badgeTone: 'neutral',
        },
        { id: 'databases', label: 'Bases de données', icon: Database, adminOnly: true },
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
          badge:
            pendingUpdatesCount !== null && pendingUpdatesCount > 0
              ? pendingUpdatesCount
              : undefined,
          badgeTone: 'warning',
        },
        { id: 'tasks', label: 'Tâches', icon: CalendarClock },
        { id: 'files', label: 'Fichiers', icon: Folder, adminOnly: true },
        { id: 'commands', label: 'Commandes', icon: Terminal, adminOnly: true },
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
          badge:
            activeAlertCount !== null && activeAlertCount > 0 ? activeAlertCount : undefined,
          badgeTone: 'danger',
        },
        { id: 'audit', label: 'Audit', icon: ScrollText, adminOnly: true },
      ],
    },
    {
      dividerTop: true,
      items: [
        { id: 'settings', label: 'Paramètres', icon: Settings },
        { id: 'users', label: 'Utilisateurs', icon: Users, adminOnly: true },
        { id: 'sessions', label: 'Sessions actives', icon: MonitorSmartphone, adminOnly: true },
      ],
    },
  ];

  const activeGroup = groups.find((group) => group.items.some((item) => item.id === activeRoute));
  const activeItem = activeGroup?.items.find((item) => item.id === activeRoute);

  useEffect(() => {
    if (activeItem) document.title = `${activeItem.label} · Sentinel`;
  }, [activeItem?.label]);

  const handleSelect = (id: RouteId) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const renderAlertBadge = (compact = false) => {
    if (activeAlertCount !== null && activeAlertCount > 0) {
      return (
        <button
          type="button"
          onClick={() => onNavigate('alerts')}
          className={`shrink-0 inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container border border-warning/40 hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap ${compact ? 'py-1' : ''}`}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
          <span className="font-label text-label-sm">
            {activeAlertCount} {activeAlertCount > 1 ? 'alertes' : 'alerte'}
          </span>
        </button>
      );
    }
    if (activeAlertCount === null) {
      // État inconnu (chargement ou source en erreur) : ne pas annoncer « aucune alerte ».
      return (
        <button
          type="button"
          onClick={() => onNavigate('alerts')}
          className="shrink-0 inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
        >
          <Bell className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
          <span className="font-label text-label-sm">Alertes : —</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => onNavigate('alerts')}
        className={`shrink-0 inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container border border-success/40 hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap ${compact ? 'py-1' : ''}`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
        <span className="font-label text-label-sm">Aucune alerte</span>
      </button>
    );
  };

  const renderUserMenu = () => (
    <div className="relative" data-user-menu>
      <button
        type="button"
        onClick={() => setUserMenuOpen((v) => !v)}
        aria-expanded={userMenuOpen}
        aria-label="Menu utilisateur"
        className="inline-flex items-center justify-center lg:justify-start gap-gutter-sm w-9 lg:w-auto px-0 lg:px-gutter-sm h-9 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change whitespace-nowrap shrink-0"
      >
        <UserCheck className="w-4 h-4 text-accent" aria-hidden={true} />
        <span className="hidden lg:inline font-label text-label-md">{username}</span>
        <ChevronDown
          className="hidden lg:inline w-3.5 h-3.5 text-light-on-surface-variant dark:text-dark-on-surface-variant"
          aria-hidden={true}
        />
      </button>

      {userMenuOpen && (
        <div className="absolute right-0 mt-1.5 w-60 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline shadow-lg p-gutter-xs flex flex-col gap-gutter-xs z-40">
          <div className="px-gutter-sm py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
            <div className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
              {username}
            </div>
            <div className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {roleLabel}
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
          {isAdmin && (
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
          )}
          <button
            type="button"
            onClick={() => {
              setUserMenuOpen(false);
              onLogout();
            }}
            className="flex items-center gap-gutter-sm px-gutter-sm py-1.5 rounded text-left font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high border-t border-light-outline-variant dark:border-dark-outline-variant pt-1.5 mt-0.5"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden={true} />
            <span>Se déconnecter</span>
          </button>
        </div>
      )}
    </div>
  );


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
                Administration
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
              {group.items.filter((item) => !item.adminOnly || isAdmin).map((item) => {
                const Icon = item.icon;
                const isActive = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center justify-between gap-gutter-sm px-gutter-sm py-1.5 rounded-md font-label text-[13px] leading-5 transition-colors duration-state-change whitespace-nowrap ${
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
              {group.title === 'Opérations' && isAdmin && (
                <a
                  href={terminalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-between gap-gutter-sm px-gutter-sm py-1.5 rounded-md font-label text-[13px] leading-5 transition-colors duration-state-change whitespace-nowrap text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high hover:text-light-on-surface dark:hover:text-dark-on-surface"
                >
                  <span className="flex items-center gap-gutter-sm min-w-0">
                    <Terminal className="w-4 h-4 shrink-0" aria-hidden={true} />
                    <span className="truncate">Terminal</span>
                  </span>
                </a>
              )}
            </div>
          ))}
        </nav>
      </div>

      <div className="px-gutter-md py-gutter-sm border-t border-light-outline dark:border-dark-outline flex flex-col shrink-0">
        <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface truncate">{username}</span>
        <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{roleLabel}</span>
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
        {/* En-tête mobile compact (390 px) */}
        <header className="lg:hidden sticky top-0 z-30 bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline dark:border-dark-outline px-page-margin-mobile py-gutter-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-sm">
            <button
              type="button"
              onClick={() => handleSelect('overview')}
              className="flex items-center gap-gutter-sm min-w-0 text-left"
            >
              <div className="w-7 h-7 rounded bg-light-primary-container dark:bg-dark-primary-container border border-accent/40 flex items-center justify-center text-accent shrink-0">
                <Server className="w-3.5 h-3.5" aria-hidden={true} />
              </div>
              <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface truncate">
                Sentinel
              </span>
            </button>

            <div className="flex items-center gap-gutter-xs shrink-0">
              {renderAlertBadge(true)}
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Basculer le thème clair ou sombre"
                className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface"
              >
                {darkMode ? (
                  <Sun className="w-4 h-4" aria-hidden={true} />
                ) : (
                  <Moon className="w-4 h-4" aria-hidden={true} />
                )}
              </button>
              {renderUserMenu()}
            </div>
          </div>

        </header>

        {/* En-tête ordinateur (1440 px) */}
        <header className="hidden lg:flex sticky top-0 z-30 min-h-[56px] px-page-margin-mobile lg:px-page-margin py-gutter-xs bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline dark:border-dark-outline flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex flex-wrap items-center gap-gutter-md min-w-0">
            <nav aria-label="Emplacement" className="flex items-center gap-gutter-sm font-label text-label-lg whitespace-nowrap">
              {activeGroup?.title && activeGroup.title !== activeItem?.label && (
                <>
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {activeGroup.title}
                  </span>
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">
                    /
                  </span>
                </>
              )}
              <span className="text-light-on-surface dark:text-dark-on-surface">{activeItem?.label}</span>
            </nav>

          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            {renderAlertBadge()}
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

            {renderUserMenu()}
          </div>
        </header>

        <main className="flex-1 p-page-margin-mobile lg:p-page-margin pb-24 lg:pb-page-margin flex flex-col gap-gutter-md lg:gap-section max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Navigation basse mobile (390 px) */}
      <nav
        aria-label="Navigation mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-light-surface-container dark:bg-dark-surface-container border-t border-light-outline dark:border-dark-outline grid grid-cols-4 items-center"
      >
        {(
          [
            { id: 'overview' as RouteId, label: 'Accueil', icon: Activity },
            { id: 'docker' as RouteId, label: 'Docker', icon: Boxes },
            {
              id: 'alerts' as RouteId,
              label:
                activeAlertCount !== null ? `Alertes (${activeAlertCount})` : 'Alertes',
              icon: Bell,
            },
          ]
        ).map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => handleSelect(item.id)}
              className={`flex flex-col items-center justify-center gap-gutter-xs h-full transition-colors duration-state-change ${
                isActive
                  ? 'text-accent'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden={true} />
              <span className="font-label text-label-sm">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Ouvrir toutes les sections"
          aria-expanded={mobileMenuOpen}
          className={`flex flex-col items-center justify-center gap-gutter-xs h-full transition-colors duration-state-change ${
            mobileMenuOpen ||
            !['overview', 'docker', 'alerts'].includes(activeRoute)
              ? 'text-accent'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        >
          <Menu className="w-4 h-4" aria-hidden={true} />
          <span className="font-label text-label-sm">Plus</span>
        </button>
      </nav>
    </div>
  );
}
