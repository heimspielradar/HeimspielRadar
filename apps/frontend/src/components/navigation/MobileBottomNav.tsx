import { Compass, Menu, Trophy, User, Users } from 'lucide-react';

export interface MobileBottomNavProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  onOpenMore: () => void;
}

export function MobileBottomNav({
  currentPath,
  onNavigate,
  onOpenMore,
}: MobileBottomNavProps) {
  if (currentPath.startsWith('/admin')) {
    return null;
  }

  const isRadar = currentPath === '/' || currentPath === '';
  const isLeagues = currentPath.startsWith('/leagues');
  const isTeams = currentPath.startsWith('/teams');
  const isPlayers = currentPath.startsWith('/players');

  const isMore =
    currentPath.startsWith('/story') ||
    currentPath.startsWith('/creator') ||
    currentPath.startsWith('/settings');

  const itemBase =
    'flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-semibold transition-colors cursor-pointer select-none';

  return (
    <nav
      aria-label="Mobile Hauptnavigation"
      data-testid="mobile-bottom-nav"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border/80 bg-card/95 backdrop-blur-xl shadow-[0_-4px_20px_rgba(0,0,0,0.08)] pb-[max(0.35rem,env(safe-area-inset-bottom))] print:hidden"
    >
      <div className="mx-auto flex max-w-lg items-center justify-around px-1">
        <button
          type="button"
          data-testid="bottom-nav-radar"
          aria-current={isRadar ? 'page' : undefined}
          onClick={() => onNavigate('/')}
          className={`${itemBase} ${
            isRadar ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Compass className={`h-5 w-5 ${isRadar ? 'stroke-[2.4]' : ''}`} />
          <span>Radar</span>
        </button>

        <button
          type="button"
          data-testid="bottom-nav-leagues"
          aria-current={isLeagues ? 'page' : undefined}
          onClick={() => onNavigate('/leagues')}
          className={`${itemBase} ${
            isLeagues ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Trophy className={`h-5 w-5 ${isLeagues ? 'stroke-[2.4]' : ''}`} />
          <span>Ligen</span>
        </button>

        <button
          type="button"
          data-testid="bottom-nav-teams"
          aria-current={isTeams ? 'page' : undefined}
          onClick={() => onNavigate('/teams')}
          className={`${itemBase} ${
            isTeams ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Users className={`h-5 w-5 ${isTeams ? 'stroke-[2.4]' : ''}`} />
          <span>Teams</span>
        </button>

        <button
          type="button"
          data-testid="bottom-nav-players"
          aria-current={isPlayers ? 'page' : undefined}
          onClick={() => onNavigate('/players')}
          className={`${itemBase} ${
            isPlayers ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <User className={`h-5 w-5 ${isPlayers ? 'stroke-[2.4]' : ''}`} />
          <span>Spieler</span>
        </button>

        <button
          type="button"
          data-testid="bottom-nav-more"
          aria-label="Mehr öffnen"
          onClick={onOpenMore}
          className={`${itemBase} ${
            isMore ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Menu className={`h-5 w-5 ${isMore ? 'stroke-[2.4]' : ''}`} />
          <span>Mehr</span>
        </button>
      </div>
    </nav>
  );
}
