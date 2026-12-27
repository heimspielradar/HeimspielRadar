import * as React from 'react';
import {
  Calendar,
  Camera,
  Clock,
  ExternalLink,
  MapPin,
  Share2,
  Trophy,
} from 'lucide-react';
import type { Match } from '@heimspielradar/shared-types';
import { PlayerDetailDrawer } from '@/components/leagues/PlayerDetailDrawer';
import { MapContainer } from '@/components/map';
import { formatLeagueName } from '@/components/map/map-utils';
import { KioskInfoBadges } from '@/components/matches/KioskInfoBadges';
import {
  useMatchDialog,
  useOnKioskSubmissionSuccess,
} from '@/components/matches/MatchDialogContext';
import { MatchPreGamePreview } from '@/components/matches/MatchPreGamePreview';
import { MatchQuickActions } from '@/components/matches/MatchQuickActions';
import { MatchStatsSection } from '@/components/matches/MatchStatsSection';
import { TopMatchBadge } from '@/components/matches/TopMatchBadge';
import { AppHeader } from '@/components/navigation';
import { MatchScoutingSection } from '@/components/scouting/MatchScoutingSection';
import { FollowTeamButton } from '@/components/teams/FollowTeamButton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDisplayDate, formatKickoffTime } from '@/lib/date-utils';
import { useKioskQueue } from '@/lib/kiosk-submission-queue';
import { getMatchLinks } from '@/lib/match-links';
import { getSampleMatches } from '@/lib/sample-matches';
import { shareMatch } from '@/lib/share-utils';
import { useMatchStats } from '@/lib/use-league-stats';

export interface MatchDetailViewProps {
  matchId: number;
  onNavigateHome: () => void;
  onBack?: () => void;
  onOpenNav?: () => void;
}

export interface SplitTeamNameResult {
  base: string;
  suffix?: string;
}

/**
 * Splits a basketball team name into the club name and optional team number/suffix
 * (e.g. "TSG Reutlingen 2" -> { base: "TSG Reutlingen", suffix: "2" })
 * so the suffix never awkwardly wraps alone onto a new line.
 */
function splitTeamName(name: string): SplitTeamNameResult {
  const trimmed = name.trim();
  const match = trimmed.match(/^(.*)\s+(\d+|[IVX]+|[A-Z])$/);

  if (match) {
    return { base: match[1], suffix: match[2] };
  }

  return { base: trimmed };
}

function navigateInternal(path: string): void {
  if (typeof window !== 'undefined') {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

export function MatchDetailView({
  matchId,
  onNavigateHome,
  onBack,
  onOpenNav,
}: MatchDetailViewProps) {
  const [match, setMatch] = React.useState<Match | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  const [selectedPlayerId, setSelectedPlayerId] = React.useState<number | null>(
    null,
  );

  const { openKioskModal, showToast } = useMatchDialog();
  const { hasPendingSubmission } = useKioskQueue();

  const {
    stats: matchStats,
    isLoading: isStatsLoading,
    isFallback: isStatsFallback,
  } = useMatchStats(matchId, match);

  const loadMatch = React.useCallback(async () => {
    try {
      const res = await fetch(`/api/matches/${matchId}`);

      if (res.ok) {
        // SAFETY: Backend returns domain Match DTO
        const data = (await res.json()) as Match;

        setMatch(data);
        setIsLoading(false);

        return;
      }
    } catch {
      // Fall back to sample matches if offline or backend is unconfigured
    }

    const sample = getSampleMatches().find((m) => m.id === matchId) ?? null;

    setMatch(sample);
    setIsLoading(false);
  }, [matchId]);

  React.useEffect(() => {
    setIsLoading(true);
    setSelectedPlayerId(null);
    loadMatch();
  }, [loadMatch]);

  useOnKioskSubmissionSuccess(() => {
    loadMatch();
  });

  // Smoothly scroll to #boxscore when navigating with hash or once stats load
  React.useEffect(() => {
    if (typeof window === 'undefined' || isLoading || !match) {
      return;
    }

    const scrollToHashIfTargeted = () => {
      const hash = window.location.hash;

      if (hash !== '#boxscore' && hash !== '#scouting') {
        return;
      }

      const target = document.getElementById(hash.slice(1));

      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };

    if (!isStatsLoading) {
      scrollToHashIfTargeted();
    }

    window.addEventListener('hashchange', scrollToHashIfTargeted);
    window.addEventListener('popstate', scrollToHashIfTargeted);

    return () => {
      window.removeEventListener('hashchange', scrollToHashIfTargeted);
      window.removeEventListener('popstate', scrollToHashIfTargeted);
    };
  }, [isLoading, isStatsLoading, match]);

  const handleShare = async () => {
    if (!match) {
      return;
    }

    await shareMatch(match, {
      onSuccess: (type) => {
        showToast(
          type === 'copied'
            ? 'Link zum Spiel in die Zwischenablage kopiert!'
            : 'Spiel erfolgreich geteilt!',
        );
      },
      onError: () => {
        showToast('Teilen fehlgeschlagen');
      },
    });
  };

  if (isLoading) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center bg-background text-foreground">
        <div className="flex items-center gap-3">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-sm font-medium text-muted-foreground">
            Lade Spieldetails...
          </span>
        </div>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center bg-background px-4 text-center text-foreground">
        <h1 className="text-2xl font-bold tracking-tight">
          Spiel nicht gefunden
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Das aufgerufene Spiel mit der ID {matchId} konnte leider nicht
          gefunden werden.
        </p>
        <Button
          type="button"
          onClick={onNavigateHome}
          className="mt-6 gap-2"
          variant="outline"
        >
          ← Zum Heimspielradar
        </Button>
      </div>
    );
  }

  const links = getMatchLinks(match);
  const isFinished = Boolean(match.result);
  const isFeatured = Boolean(match.isFeatured);
  const leagueName = formatLeagueName(match.leagueId, match.league?.name);
  const dateFormatted = formatDisplayDate(match.kickoffDate);
  const timeFormatted = formatKickoffTime(match.kickoffTime);

  const venueCoords: [number, number] =
    match.venue?.latitude != null && match.venue?.longitude != null
      ? [match.venue.latitude, match.venue.longitude]
      : [48.7758, 9.1829];

  const homeParts = splitTeamName(match.homeTeam.name);
  const guestParts = splitTeamName(match.guestTeam.name);

  const ticketContainerClasses = isFeatured
    ? 'border-amber-500/80 ring-1 ring-amber-500/40 shadow-[0_0_24px_rgba(245,158,11,0.22)]'
    : 'border-border shadow-xl';

  const handleNavigateLeague = () => {
    navigateInternal(`/leagues/${match.leagueId}`);
  };

  const handleLeagueBadgeKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleNavigateLeague();
    }
  };

  return (
    <div className="fixed inset-0 flex h-dvh max-h-dvh w-full flex-col overflow-hidden overscroll-none bg-background text-foreground selection:bg-primary/20 selection:text-primary">
      {/* Global Unified App Header */}
      <AppHeader
        onOpenNav={onOpenNav ?? (() => {})}
        onNavigateHome={onNavigateHome}
        backLink={{
          label: onBack ? '← Zurück' : '← Zum Heimspielradar',
          onClick: onBack ?? onNavigateHome,
        }}
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleShare}
          data-testid="share-view-button"
          className="h-8 gap-1.5 text-xs font-medium"
        >
          <Share2 className="h-3.5 w-3.5 text-primary" />
          <span className="hidden sm:inline">Teilen</span>
        </Button>
      </AppHeader>

      {/* Main Scrollable Body: Ticket + Match Stats / Pre-Game Preview */}
      <main className="relative flex-1 min-h-0 w-full overflow-y-auto overscroll-contain px-3 py-4 sm:px-6 sm:py-6 bg-radial from-muted/30 to-background dark:from-slate-900/60 dark:to-slate-950/95">
        <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-6 pb-12">
          {/* Match Ticket Card */}
          <div
            data-testid="match-detail-ticket"
            data-featured={isFeatured ? 'true' : undefined}
            className={`relative w-full max-w-2xl flex flex-col rounded-3xl border bg-card/95 backdrop-blur-xl overflow-hidden ${ticketContainerClasses}`}
          >
            {/* Perforation Cutouts */}
            <div
              aria-hidden="true"
              className="absolute top-[74px] sm:top-[80px] -left-3.5 z-20 h-7 w-7 rounded-full bg-background border-r border-border shadow-inner"
            />
            <div
              aria-hidden="true"
              className="absolute top-[74px] sm:top-[80px] -right-3.5 z-20 h-7 w-7 rounded-full bg-background border-l border-border shadow-inner"
            />

            {/* 1. Ticket Header Stub */}
            <div className="relative shrink-0 bg-gradient-to-r from-orange-600/25 via-primary/20 to-amber-600/25 px-5 py-3 border-b border-dashed border-border">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-2 w-2 rounded-full bg-primary animate-pulse" />
                  <span className="text-[11px] font-black uppercase tracking-widest text-primary">
                    HeimspielRadar Ticket
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <TopMatchBadge match={match} size="sm" />

                  {match.matchDay && (
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {match.matchDay}. Spieltag{' '}
                      {match.matchNo ? `• #${match.matchNo}` : ''}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <Badge
                  variant="league"
                  role="button"
                  tabIndex={0}
                  data-testid="match-detail-league-link"
                  title="Liga-Dashboard & Tabelle öffnen"
                  onClick={handleNavigateLeague}
                  onKeyDown={handleLeagueBadgeKeyDown}
                  className="max-w-full cursor-pointer hover:border-primary/60 text-[11px]"
                >
                  <Trophy className="mr-1 h-3 w-3 shrink-0" />
                  <span className="truncate">{leagueName}</span>
                </Badge>

                {hasPendingSubmission(match.id) && (
                  <Badge
                    variant="outline"
                    data-testid="kiosk-offline-pending-badge"
                    className="bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30 text-[10px] font-semibold"
                  >
                    <Clock className="mr-1 h-2.5 w-2.5 shrink-0" />
                    Info ausstehend (Offline)
                  </Badge>
                )}
              </div>
            </div>

            {/* 2. Middle Content: Matchup + Map + Footer */}
            <div className="p-3.5 sm:p-5 flex flex-col gap-3.5">
              {/* Matchup Teams Banner */}
              <div className="shrink-0 rounded-2xl bg-card/60 p-3 sm:p-4 border border-border/50 text-center">
                <div className="flex items-center justify-center gap-3">
                  {/* Home Team (Clickable) */}
                  <div className="flex-1 text-right">
                    <button
                      type="button"
                      data-testid="match-detail-home-team-link"
                      onClick={() =>
                        navigateInternal(
                          `/teams/${match.homeTeam.id}?leagueId=${match.leagueId}`,
                        )
                      }
                      title={`${match.homeTeam.name} – Teamprofil öffnen`}
                      className="inline-block text-right text-xs sm:text-sm md:text-base font-black text-foreground leading-tight transition-colors hover:text-primary focus-visible:outline-none focus-visible:underline cursor-pointer"
                    >
                      <span>{homeParts.base}</span>
                      {homeParts.suffix && (
                        <span className="whitespace-nowrap ml-1 text-primary">
                          {homeParts.suffix}
                        </span>
                      )}
                    </button>
                    <div className="mt-1 flex items-center justify-end gap-1.5">
                      <FollowTeamButton
                        team={{
                          teamId: match.homeTeam.id,
                          name: match.homeTeam.name,
                          leagueId: match.leagueId,
                          leagueName,
                        }}
                        size="compact"
                        testId="match-detail-follow-home"
                      />
                      <span className="text-[9px] font-mono uppercase text-primary font-bold">
                        Heim
                      </span>
                    </div>
                  </div>

                  {/* VS / Result */}
                  <div className="shrink-0 flex flex-col items-center px-1">
                    {isFinished ? (
                      <div className="rounded-lg bg-primary/20 border border-primary/40 px-2.5 py-1 font-mono text-sm font-black text-primary">
                        {match.result}
                      </div>
                    ) : (
                      <div className="rounded-full bg-muted border border-border px-2.5 py-0.5 font-mono text-[10px] font-bold text-muted-foreground">
                        VS
                      </div>
                    )}
                  </div>

                  {/* Guest Team (Clickable) */}
                  <div className="flex-1 text-left">
                    <button
                      type="button"
                      data-testid="match-detail-guest-team-link"
                      onClick={() =>
                        navigateInternal(
                          `/teams/${match.guestTeam.id}?leagueId=${match.leagueId}`,
                        )
                      }
                      title={`${match.guestTeam.name} – Teamprofil öffnen`}
                      className="inline-block text-left text-xs sm:text-sm md:text-base font-black text-foreground leading-tight transition-colors hover:text-primary focus-visible:outline-none focus-visible:underline cursor-pointer"
                    >
                      <span>{guestParts.base}</span>
                      {guestParts.suffix && (
                        <span className="whitespace-nowrap ml-1 text-foreground">
                          {guestParts.suffix}
                        </span>
                      )}
                    </button>
                    <div className="mt-1 flex items-center justify-start gap-1.5">
                      <span className="text-[9px] font-mono uppercase text-muted-foreground font-bold">
                        Gast
                      </span>
                      <FollowTeamButton
                        team={{
                          teamId: match.guestTeam.id,
                          name: match.guestTeam.name,
                          leagueId: match.leagueId,
                          leagueName,
                        }}
                        size="compact"
                        testId="match-detail-follow-guest"
                      />
                    </div>
                  </div>
                </div>

                {/* Anpfiff Date & Time */}
                <div className="mt-2.5 pt-2 border-t border-border/40 flex items-center justify-center gap-2 text-xs">
                  <span className="flex items-center gap-1 font-medium text-foreground">
                    <Calendar className="h-3 w-3 text-primary" />
                    {dateFormatted}
                  </span>
                  <span className="text-muted-foreground">•</span>
                  <span className="flex items-center gap-1 font-mono font-semibold text-primary">
                    <Clock className="h-3 w-3 text-primary" />
                    {timeFormatted}
                  </span>
                </div>

                {(Boolean(match.admissionFee?.trim()) ||
                  Boolean(
                    (match.kioskDescription ?? match.venue?.kioskDescription)?.trim(),
                  ) ||
                  Boolean(
                    (match.parkingNotes ?? match.venue?.parkingNotes)?.trim(),
                  )) && (
                  <div className="mt-2 pt-2 border-t border-border/30 flex justify-center">
                    <KioskInfoBadges match={match} size="sm" />
                  </div>
                )}
              </div>

              {/* Embedded Map Section */}
              <div className="h-[190px] sm:h-[225px] relative rounded-2xl overflow-hidden border border-border/60">
                <MapContainer
                  matches={[match]}
                  selectedMatchId={match.id}
                  center={venueCoords}
                  zoom={12}
                  radiusKm={15}
                  showRadiusCircle={false}
                  onMarkerClick={() => {}}
                  className="h-full w-full border-0 rounded-none"
                  mapHeightClassName="h-full w-full"
                />

                {/* Venue Overlay inside Map */}
                {match.venue && (
                  <div className="absolute bottom-2 left-2 right-2 z-10 rounded-xl bg-card/90 p-2 backdrop-blur-md border border-border shadow-md flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 text-[11px] font-bold text-foreground truncate">
                        <MapPin className="h-3 w-3 text-primary shrink-0" />
                        <span className="truncate">{match.venue.name}</span>
                      </div>
                      <div className="text-[10px] text-muted-foreground truncate pl-4">
                        {match.venue.street ? `${match.venue.street}, ` : ''}
                        {match.venue.postalCode} {match.venue.city}
                      </div>
                    </div>

                    {links.navigationUrl && (
                      <a
                        href={links.navigationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/20 px-2 py-1 text-[10px] font-semibold text-primary hover:bg-primary/30 transition"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Route</span>
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Ticket Footer: Quick Actions & Secondary External DBB Links */}
              <div className="shrink-0 rounded-2xl bg-card/40 p-2.5 sm:p-3 border border-border/40 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleShare}
                      className="h-7 px-2.5 text-xs font-semibold gap-1.5 border-border/60"
                    >
                      <Share2 className="h-3 w-3 text-primary" />
                      <span>Teilen</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => navigateInternal(`/story/${match.id}`)}
                      className="h-7 px-2.5 text-xs font-semibold gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                    >
                      <Camera className="h-3 w-3" />
                      <span>Story</span>
                    </Button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <MatchQuickActions match={match} size="sm" />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/30 pt-2">
                  {/* Secondary external basketball-bund.net links */}
                  <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-muted-foreground">
                    <a
                      href={links.dbbMatchInfoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                    >
                      <span>DBB Spielinfo</span>
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>

                    <a
                      href={links.dbbBoxscoreUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                    >
                      <span>DBB Boxscore</span>
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>

                    {links.dbbStandingsUrl && (
                      <a
                        href={links.dbbStandingsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                      >
                        <span>DBB Tabelle</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>

                  <button
                    type="button"
                    data-action="kiosk-submission"
                    onClick={() => openKioskModal(match)}
                    className="inline-flex h-6 items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300 transition-colors hover:border-amber-400/60 hover:bg-amber-500/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary cursor-pointer"
                  >
                    <span aria-hidden="true">🌭</span>
                    <span>Kiosk- &amp; Hallen-Info melden</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Match Stats (Finished) OR Pre-Game Preview (Upcoming) */}
          {isFinished ? (
            <MatchStatsSection
              match={match}
              stats={matchStats}
              isLoading={isStatsLoading}
              isFallback={isStatsFallback}
              onSelectPlayer={(personId) => setSelectedPlayerId(personId)}
            />
          ) : (
            <>
              {(match.isWithdrawn || match.isCancelled) && (
                <div
                  data-testid="match-withdrawn-banner"
                  className="mt-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-200"
                >
                  <div className="font-bold">
                    {match.isWithdrawn
                      ? '⚠️ Spiel findet nicht statt (Mannschaft zurückgezogen)'
                      : '⚠️ Spiel abgesagt'}
                  </div>
                  <p className="mt-1 text-[11px] opacity-90">
                    {match.homeTeam?.isWithdrawn
                      ? `${match.homeTeam.name} hat aus dem Wettbewerb zurückgezogen (DBB Verzicht). Alle offenen Spiele und Tabellenwerte wurden annulliert.`
                      : match.guestTeam?.isWithdrawn
                        ? `${match.guestTeam.name} hat aus dem Wettbewerb zurückgezogen (DBB Verzicht). Alle offenen Spiele und Tabellenwerte wurden annulliert.`
                        : 'Dieses Spiel ist beim DBB als Verzicht / abgesagt markiert und wird nicht ausgetragen.'}
                  </p>
                </div>
              )}

              <MatchPreGamePreview
                match={match}
                stats={matchStats}
                isLoading={isStatsLoading}
                isFallback={isStatsFallback}
                onNavigate={navigateInternal}
              />

              <MatchScoutingSection
                match={match}
                onSelectPlayer={(personId) => setSelectedPlayerId(personId)}
                onToast={showToast}
              />
            </>
          )}
        </div>
      </main>

      {/* Player Detail Slide-Over Drawer (triggered from Boxscore & Top Performers) */}
      <PlayerDetailDrawer
        leagueId={match.leagueId}
        personId={selectedPlayerId}
        onClose={() => setSelectedPlayerId(null)}
        onSelectTeam={(teamId) =>
          navigateInternal(`/leagues/${match.leagueId}/teams/${teamId}`)
        }
        onSelectMatch={(targetMatchId) =>
          navigateInternal(`/matches/${targetMatchId}`)
        }
      />
    </div>
  );
}
