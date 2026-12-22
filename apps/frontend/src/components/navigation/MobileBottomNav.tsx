import * as React from 'react';
import {
  ChevronRight,
  Clock,
  Compass,
  ExternalLink,
  Menu,
  Settings,
  Shield,
  Sparkles,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import { formatLastSyncedAt } from '@/lib/date-utils';
import { getDonationUrl } from '@/lib/donation';

const DONATION_URL = getDonationUrl();

export interface MobileBottomNavProps {
  currentPath: string;
  lastSyncedAt?: string | null;
  onNavigate: (path: string) => void;
}

export function MobileBottomNav({
  currentPath,
  lastSyncedAt,
  onNavigate,
}: MobileBottomNavProps) {
  const [isMoreOpen, setIsMoreOpen] = React.useState(false);
  const [isMoreClosing, setIsMoreClosing] = React.useState(false);

  const isAdminEnabled = import.meta.env.VITE_ENABLE_ADMIN_UI === 'true';

  const closeMoreWithAnimation = React.useCallback(() => {
    if (!isMoreOpen || isMoreClosing) {
      return;
    }

    setIsMoreClosing(true);

    setTimeout(() => {
      setIsMoreOpen(false);
      setIsMoreClosing(false);
    }, 200);
  }, [isMoreOpen, isMoreClosing]);

  const toggleMore = React.useCallback(() => {
    if (isMoreOpen) {
      closeMoreWithAnimation();
    } else {
      setIsMoreClosing(false);
      setIsMoreOpen(true);
    }
  }, [isMoreOpen, closeMoreWithAnimation]);

  // Close sheet on Escape
  React.useEffect(() => {
    if (!isMoreOpen) {
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMoreWithAnimation();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMoreOpen, closeMoreWithAnimation]);

  if (currentPath.startsWith('/admin')) {
    return null;
  }

  const isRadar = currentPath === '/' || currentPath === '';
  const isLeagues = currentPath.startsWith('/leagues');
  const isTeams = currentPath.startsWith('/teams');
  const isPlayers = currentPath.startsWith('/players');

  const isMoreRoute =
    currentPath.startsWith('/story') ||
    currentPath.startsWith('/creator') ||
    currentPath.startsWith('/settings');

  const isMoreActive = isMoreOpen || isMoreRoute;

  const activeIndex = isMoreOpen
    ? 4
    : isRadar
      ? 0
      : isLeagues
        ? 1
        : isTeams
          ? 2
          : isPlayers
            ? 3
            : isMoreRoute
              ? 4
              : 0;

  const handleTabNavigate = (path: string) => {
    if (isMoreOpen) {
      setIsMoreOpen(false);
      setIsMoreClosing(false);
    }

    onNavigate(path);
  };

  const handleMoreItemClick = (path: string) => {
    setIsMoreOpen(false);
    setIsMoreClosing(false);
    onNavigate(path);
  };

  const itemBase =
    'relative z-10 flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-semibold transition-all duration-200 active:scale-90 cursor-pointer select-none';

  return (
    <>
      {/* Animated "Mehr" Spring Bottom-Sheet (above MobileBottomNav) */}
      {isMoreOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Weitere Optionen"
          data-testid="mobile-more-sheet"
          className="md:hidden fixed inset-0 z-30 flex flex-col justify-end"
        >
          {/* Backdrop */}
          <div
            className={`fixed inset-0 bg-black/50 backdrop-blur-xs ${
              isMoreClosing ? 'animate-backdrop-out' : 'animate-backdrop-in'
            }`}
            onClick={closeMoreWithAnimation}
            aria-hidden="true"
          />

          {/* Spring Sheet resting cleanly above the 5-tab Bottom-Nav */}
          <div
            className={`relative z-10 mx-2.5 mb-[calc(4.35rem+env(safe-area-inset-bottom))] rounded-3xl border border-border/80 bg-card/95 p-3 shadow-2xl backdrop-blur-2xl ${
              isMoreClosing ? 'more-sheet-out' : 'more-sheet-in'
            }`}
          >
            <div className="mb-2 flex items-center justify-between px-2 pt-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Mehr entdecken
              </span>

              {lastSyncedAt && (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
                  <Clock className="h-3 w-3 text-primary/70" />
                  <span>{formatLastSyncedAt(lastSyncedAt)}</span>
                </span>
              )}
            </div>

            <div className="space-y-1.5">
              {/* 1. Story Generator */}
              <button
                type="button"
                data-testid="more-sheet-story"
                onClick={() => handleMoreItemClick('/story')}
                style={{ animationDelay: '30ms' }}
                className="more-item-stagger flex w-full items-center justify-between rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-3 text-left transition-all hover:bg-amber-500/[0.12] active:scale-[0.98] cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-foreground">
                      Story Generator
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      Heimspiel- &amp; Ergebnis-Grafiken für Instagram/WhatsApp
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>

              {/* 2. Einstellungen */}
              <button
                type="button"
                data-testid="more-sheet-settings"
                onClick={() => handleMoreItemClick('/settings')}
                style={{ animationDelay: '70ms' }}
                className="more-item-stagger flex w-full items-center justify-between rounded-2xl border border-border/60 bg-background/70 p-3 text-left transition-all hover:bg-muted/60 active:scale-[0.98] cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-muted/50 text-foreground">
                    <Settings className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-foreground">
                      Einstellungen
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      Dark Mode, Push-Benachrichtigungen &amp; Offline-Cache
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>

              {/* 3. Admin (optional) */}
              {isAdminEnabled && (
                <button
                  type="button"
                  data-testid="more-sheet-admin"
                  onClick={() => handleMoreItemClick('/admin')}
                  style={{ animationDelay: '110ms' }}
                  className="more-item-stagger flex w-full items-center justify-between rounded-2xl border border-border/60 bg-background/70 p-3 text-left transition-all hover:bg-muted/60 active:scale-[0.98] cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-muted/50 text-foreground">
                      <Shield className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-foreground">
                        Admin Dashboard
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        Sync-Queue, Topspiele &amp; Systemstatus
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              )}

              {/* 4. Hallenkaffee */}
              <a
                href={DONATION_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{ animationDelay: isAdminEnabled ? '150ms' : '110ms' }}
                className="more-item-stagger flex w-full items-center justify-between rounded-2xl border border-border/50 bg-background/50 px-3 py-2.5 text-left transition-all hover:bg-muted/50 active:scale-[0.98]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-muted/60 text-base">
                    ☕
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-foreground">
                      Hallenkaffee spendieren
                    </div>
                    <div className="text-[10px] text-muted-foreground truncate">
                      Unterstütze Hosting &amp; Weiterentwicklung
                    </div>
                  </div>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Persistent 5-Tab Mobile Bottom-Nav with Sliding Active Indicator Pill */}
      <nav
        aria-label="Mobile Hauptnavigation"
        data-testid="mobile-bottom-nav"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border/80 bg-card/95 backdrop-blur-xl shadow-[0_-4px_20px_rgba(0,0,0,0.08)] pb-[max(0.35rem,env(safe-area-inset-bottom))] print:hidden"
      >
        <div className="relative mx-auto flex max-w-lg items-center justify-around px-1 pt-1">
          {/* Sliding Active Indicator Pill */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1 left-1 bottom-0.5 w-[calc((100%-0.5rem)/5)] px-1 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateX(${activeIndex * 100}%)` }}
          >
            <div className="h-full w-full rounded-xl bg-primary/12 border border-primary/20" />
          </div>

          <button
            type="button"
            data-testid="bottom-nav-radar"
            aria-current={isRadar && !isMoreOpen ? 'page' : undefined}
            onClick={() => handleTabNavigate('/')}
            className={`${itemBase} ${
              isRadar && !isMoreOpen
                ? 'text-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Compass
              className={`h-5 w-5 transition-transform duration-200 ${
                isRadar && !isMoreOpen ? 'stroke-[2.4] nav-icon-pop' : ''
              }`}
            />
            <span>Radar</span>
          </button>

          <button
            type="button"
            data-testid="bottom-nav-leagues"
            aria-current={isLeagues && !isMoreOpen ? 'page' : undefined}
            onClick={() => handleTabNavigate('/leagues')}
            className={`${itemBase} ${
              isLeagues && !isMoreOpen
                ? 'text-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Trophy
              className={`h-5 w-5 transition-transform duration-200 ${
                isLeagues && !isMoreOpen ? 'stroke-[2.4] nav-icon-pop' : ''
              }`}
            />
            <span>Ligen</span>
          </button>

          <button
            type="button"
            data-testid="bottom-nav-teams"
            aria-current={isTeams && !isMoreOpen ? 'page' : undefined}
            onClick={() => handleTabNavigate('/teams')}
            className={`${itemBase} ${
              isTeams && !isMoreOpen
                ? 'text-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Users
              className={`h-5 w-5 transition-transform duration-200 ${
                isTeams && !isMoreOpen ? 'stroke-[2.4] nav-icon-pop' : ''
              }`}
            />
            <span>Teams</span>
          </button>

          <button
            type="button"
            data-testid="bottom-nav-players"
            aria-current={isPlayers && !isMoreOpen ? 'page' : undefined}
            onClick={() => handleTabNavigate('/players')}
            className={`${itemBase} ${
              isPlayers && !isMoreOpen
                ? 'text-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <User
              className={`h-5 w-5 transition-transform duration-200 ${
                isPlayers && !isMoreOpen ? 'stroke-[2.4] nav-icon-pop' : ''
              }`}
            />
            <span>Spieler</span>
          </button>

          {/* Morphing "Mehr" Button (Menu <-> X with spring rotation) */}
          <button
            type="button"
            data-testid="bottom-nav-more"
            aria-label={isMoreOpen ? 'Mehr schließen' : 'Mehr öffnen'}
            aria-expanded={isMoreOpen}
            onClick={toggleMore}
            className={`${itemBase} ${
              isMoreActive
                ? 'text-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="relative flex h-5 w-5 items-center justify-center">
              <Menu
                className={`absolute h-5 w-5 transition-all duration-250 ease-out ${
                  isMoreOpen
                    ? 'rotate-90 scale-0 opacity-0'
                    : 'rotate-0 scale-100 opacity-100'
                }`}
              />
              <X
                className={`absolute h-5 w-5 stroke-[2.4] transition-all duration-250 ease-out ${
                  isMoreOpen
                    ? 'rotate-0 scale-100 opacity-100'
                    : '-rotate-90 scale-0 opacity-0'
                }`}
              />
            </span>
            <span>{isMoreOpen ? 'Schließen' : 'Mehr'}</span>
          </button>
        </div>
      </nav>
    </>
  );
}
