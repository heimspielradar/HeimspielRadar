import * as React from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Camera,
  Check,
  FileText,
  Navigation,
  Share2,
  Trophy,
} from 'lucide-react';
import type { Match } from '@heimspielradar/shared-types';
import { getMatchLinks } from '@/lib/match-links';
import { getLeadTimeLabel, useReminders } from '@/lib/reminder-storage';
import { shareMatch } from '@/lib/share-utils';
import { useMatchDialog } from './MatchDialogContext';

export interface MatchQuickActionsProps {
  match: Match;
  className?: string;
  size?: 'sm' | 'default';
}

export const MatchQuickActions: React.FC<MatchQuickActionsProps> = ({
  match,
  className = '',
  size = 'default',
}) => {
  const [isCopied, setIsCopied] = React.useState(false);
  const { openReminderModal, showToast } = useMatchDialog();
  const { getReminder } = useReminders();
  const activeReminder = getReminder(match.id);
  const isReminderActive = activeReminder !== null;
  const links = getMatchLinks(match);
  const isFinished = Boolean(match.result);

  const iconSizeClass = size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5';
  const buttonSizeClass = size === 'sm' ? 'h-6 w-6' : 'h-7 w-7';
  const baseButtonClass = `inline-flex items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary ${buttonSizeClass}`;

  const stopPropagation = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const handleShare = async (e: React.MouseEvent) => {
    e.stopPropagation();

    const result = await shareMatch(match, {
      onSuccess: (type) => {
        if (type === 'copied') {
          setIsCopied(true);
          showToast('Link zum Spiel in die Zwischenablage kopiert!');
          setTimeout(() => setIsCopied(false), 2500);
        } else {
          showToast('Spiel geteilt!');
        }
      },
      onError: () => {
        showToast('Teilen fehlgeschlagen');
      },
    });

    if (result === 'copied' && !isCopied) {
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
    }
  };

  const handleStoryShare = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', `/story/${match.id}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const handleOpenStandings = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (typeof window !== 'undefined' && match.leagueId > 0) {
      window.history.pushState({}, '', `/leagues/${match.leagueId}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const handleOpenBoxscore = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', `/matches/${match.id}#boxscore`);
      window.dispatchEvent(new PopStateEvent('popstate'));

      const el = document.getElementById('boxscore');

      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="Match Quick-Actions"
      className={`inline-flex items-center gap-1 ${className}`}
      onClick={stopPropagation}
    >
      {/* 1. Hallen-Navigation */}
      {links.navigationUrl ? (
        <a
          href={links.navigationUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Hallen-Navigation (Google Maps)"
          aria-label="Hallen-Navigation öffnen"
          data-action="navigation"
          onClick={stopPropagation}
          onKeyDown={stopPropagation}
          className={`${baseButtonClass} ${
            !isFinished
              ? 'border border-border/70 text-foreground hover:bg-primary/10 hover:text-primary'
              : 'border border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground'
          }`}
        >
          <Navigation className={iconSizeClass} />
        </a>
      ) : (
        <span
          aria-disabled="true"
          title="Keine Hallenadresse verfügbar"
          aria-label="Hallen-Navigation nicht verfügbar"
          data-action="navigation-disabled"
          onClick={stopPropagation}
          className={`${baseButtonClass} border border-border/30 opacity-40 cursor-not-allowed text-muted-foreground`}
        >
          <Navigation className={iconSizeClass} />
        </span>
      )}

      {/* 2. DBB Spielinfo */}
      <a
        href={links.dbbMatchInfoUrl}
        target="_blank"
        rel="noopener noreferrer"
        title="DBB Spielinfo & Aufstellung"
        aria-label="DBB Spielinfo öffnen"
        data-action="spielinfo"
        onClick={stopPropagation}
        onKeyDown={stopPropagation}
        className={`${baseButtonClass} border border-border/70 text-foreground hover:bg-primary/10 hover:text-primary`}
      >
        <FileText className={iconSizeClass} />
      </a>

      {/* 3. Boxscore & Spielstatistiken (intern bei beendeten Spielen, sonst DBB) */}
      {isFinished ? (
        <button
          type="button"
          title="Boxscore & Spielstatistiken öffnen"
          aria-label="Boxscore & Spielstatistiken öffnen"
          data-action="boxscore"
          onClick={handleOpenBoxscore}
          onKeyDown={stopPropagation}
          className={`${baseButtonClass} border border-primary/40 bg-primary/10 text-primary font-semibold hover:bg-primary/20 cursor-pointer`}
        >
          <BarChart3 className={iconSizeClass} />
        </button>
      ) : (
        <a
          href={links.dbbBoxscoreUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Statistiken nach Spielbeginn verfügbar"
          aria-label="DBB Boxscore (Statistiken nach Spielbeginn verfügbar)"
          data-action="boxscore"
          onClick={stopPropagation}
          onKeyDown={stopPropagation}
          className={`${baseButtonClass} border border-transparent text-muted-foreground/50 hover:bg-muted/40 hover:text-muted-foreground`}
        >
          <BarChart3 className={iconSizeClass} />
        </a>
      )}

      {/* 4. DBB Live Play-by-Play */}
      <a
        href={links.dbbPlayByPlayUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={
          isFinished
            ? 'DBB Live-Ticker & Play-by-Play'
            : 'Live-Ticker nach Spielbeginn verfügbar'
        }
        aria-label={
          isFinished
            ? 'DBB Live-Ticker & Play-by-Play öffnen'
            : 'DBB Play-by-Play (Live-Ticker nach Spielbeginn verfügbar)'
        }
        data-action="playbyplay"
        onClick={stopPropagation}
        onKeyDown={stopPropagation}
        className={`${baseButtonClass} ${
          isFinished
            ? 'border border-primary/40 bg-primary/10 text-primary font-semibold hover:bg-primary/20'
            : 'border border-transparent text-muted-foreground/50 hover:bg-muted/40 hover:text-muted-foreground'
        }`}
      >
        <Activity className={iconSizeClass} />
      </a>

      {/* 5. Interne Ligatabelle & Stats */}
      {match.leagueId > 0 ? (
        <button
          type="button"
          title="Ligatabelle & Stats öffnen"
          aria-label="Ligatabelle & Stats öffnen"
          data-action="standings"
          onClick={handleOpenStandings}
          onKeyDown={stopPropagation}
          className={`${baseButtonClass} cursor-pointer ${
            !isFinished
              ? 'border border-border/70 text-foreground hover:bg-primary/10 hover:text-primary'
              : 'border border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground'
          }`}
        >
          <Trophy className={iconSizeClass} />
        </button>
      ) : (
        <span
          aria-disabled="true"
          title="Keine Ligatabelle verfügbar"
          aria-label="Ligatabelle nicht verfügbar"
          data-action="standings-disabled"
          onClick={stopPropagation}
          className={`${baseButtonClass} border border-border/30 opacity-40 cursor-not-allowed text-muted-foreground`}
        >
          <Trophy className={iconSizeClass} />
        </span>
      )}

      {/* 6. Instagram Matchday Story Generator */}
      <button
        type="button"
        title="Instagram Matchday Story anpassen & erstellen"
        aria-label="Instagram Matchday Story anpassen & erstellen"
        data-action="story"
        onClick={handleStoryShare}
        className={`${baseButtonClass} border border-primary/50 text-primary hover:bg-primary/15 transition-colors`}
      >
        <Camera className={iconSizeClass} />
      </button>

      {/* 7. Spiel teilen (Web Share API oder Zwischenablage) */}
      <button
        type="button"
        title={isCopied ? 'Link kopiert!' : 'Spiel teilen'}
        aria-label={isCopied ? 'Link zum Spiel kopiert' : 'Spiel teilen'}
        data-action="share"
        onClick={handleShare}
        className={`${baseButtonClass} ${
          isCopied
            ? 'border border-emerald-500/50 bg-emerald-500/20 text-emerald-400 font-semibold'
            : 'border border-border/70 text-foreground hover:bg-primary/10 hover:text-primary'
        }`}
      >
        {isCopied ? (
          <Check className={iconSizeClass} />
        ) : (
          <Share2 className={iconSizeClass} />
        )}
      </button>

      {/* 8. Spiel-Erinnerung & Kalender-Export */}
      <button
        type="button"
        title={
          isReminderActive
            ? `Erinnerung aktiv (${getLeadTimeLabel(activeReminder.leadTime)}) – Klicken zum Bearbeiten oder Entfernen`
            : 'Spiel-Erinnerung & Kalender-Export'
        }
        aria-label={
          isReminderActive
            ? `Erinnerung aktiv für ${match.homeTeam.name} gegen ${match.guestTeam.name} (${getLeadTimeLabel(activeReminder.leadTime)})`
            : `Erinnerung einstellen für ${match.homeTeam.name} gegen ${match.guestTeam.name}`
        }
        data-action="reminder"
        data-active={isReminderActive ? 'true' : undefined}
        onClick={(e) => {
          e.stopPropagation();
          openReminderModal(match);
        }}
        className={`${baseButtonClass} ${
          isReminderActive
            ? 'border border-amber-500/60 bg-amber-500/20 text-amber-300 font-semibold hover:bg-amber-500/30 shadow-xs'
            : 'border border-border/70 text-foreground hover:bg-primary/10 hover:text-primary'
        }`}
      >
        <Bell
          className={`${iconSizeClass} ${
            isReminderActive ? 'fill-amber-400 text-amber-400' : ''
          }`}
        />
      </button>
    </div>
  );
};
