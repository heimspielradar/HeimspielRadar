import * as React from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crosshair,
  FileX2,
  Home,
  Loader2,
  MapPin,
  Plane,
  Trophy,
  Users,
} from 'lucide-react';
import type {
  StandingsRow,
  TeamRecordsAndStreaks,
} from '@heimspielradar/shared-types';
import { AppHeader } from '@/components/navigation';
import { FollowTeamButton } from '@/components/teams/FollowTeamButton';
import { TeamPushSettingsPopover } from '@/components/teams/TeamPushSettingsPopover';
import { Badge } from '@/components/ui/badge';
import { ShareViewButton } from '@/components/ui/ShareViewButton';
import {
  compareMatchesChronologically,
  formatDisplayDate,
  formatKickoffTime,
} from '@/lib/date-utils';
import { getCanonicalTeamShareUrl } from '@/lib/share-utils';
import { useTeamDetail, useTeamRoster } from '@/lib/use-league-stats';
import { BoxscoreSyncBanner } from './LeaguePlayersTab';
import { PlayerDetailDrawer } from './PlayerDetailDrawer';
import { RosterScoringShareChart, TeamCharts } from './TeamCharts';

export type TeamDetailTab = 'overview' | 'roster' | 'schedule';

export interface TeamDetailViewProps {
  teamId: number;
  leagueId?: number | null;
  lastSyncedAt?: string | null;
  onNavigateHome: () => void;
  onOpenNav: () => void;
  navigate: (path: string) => void;
}

const TAB_ITEMS: { key: TeamDetailTab; label: string }[] = [
  { key: 'overview', label: 'Übersicht' },
  { key: 'roster', label: 'Kader' },
  { key: 'schedule', label: 'Spielplan' },
];

function parseTabFromUrl(): TeamDetailTab {
  if (typeof window === 'undefined') {
    return 'overview';
  }

  const raw = new URLSearchParams(window.location.search).get('tab');

  if (raw === 'roster' || raw === 'schedule') {
    return raw;
  }

  return 'overview';
}

function parsePlayerFromUrl(): number | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const raw = new URLSearchParams(window.location.search).get('player');

  if (!raw) {
    return null;
  }

  const parsed = Number.parseInt(raw, 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

interface SplitCardProps {
  title: string;
  icon: React.ReactNode;
  row: StandingsRow | null;
  accentClass: string;
}

function HomeAwaySplitCard({ title, icon, row, accentClass }: SplitCardProps) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-lg border ${accentClass}`}
          >
            {icon}
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
              {title}
            </h3>
            <p className="text-[11px] text-muted-foreground">
              {row ? `Platz #${row.rank} · ${row.games} Spiele` : 'Keine Daten'}
            </p>
          </div>
        </div>

        {row && (
          <div className="text-right font-mono">
            <div className="text-base font-extrabold text-foreground">
              {row.wins}-{row.losses}
            </div>
            <div className="text-[10px] text-muted-foreground">Bilanz</div>
          </div>
        )}
      </div>

      {row && (
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border/50 pt-3 text-center">
          <div>
            <div className="font-mono text-sm font-bold text-foreground">
              {row.ppg.toFixed(1)}
            </div>
            <div className="text-[10px] text-muted-foreground">PPG</div>
          </div>

          <div>
            <div className="font-mono text-sm font-bold text-foreground">
              {row.oppg.toFixed(1)}
            </div>
            <div className="text-[10px] text-muted-foreground">OPPG</div>
          </div>

          <div>
            <div
              className={`font-mono text-sm font-bold ${
                row.diff > 0
                  ? 'text-emerald-500'
                  : row.diff < 0
                    ? 'text-rose-500'
                    : 'text-muted-foreground'
              }`}
            >
              {row.diff > 0 ? `+${row.diff}` : row.diff}
            </div>
            <div className="text-[10px] text-muted-foreground">Diff</div>
          </div>
        </div>
      )}
    </div>
  );
}

function RecordStat({
  label,
  value,
  testId,
}: {
  label: string;
  value: React.ReactNode;
  testId?: string;
}) {
  return (
    <div
      className="rounded-xl border border-border/60 bg-background/70 px-3 py-2"
      data-testid={testId}
    >
      <div className="font-mono text-sm font-extrabold text-foreground">
        {value}
      </div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
    </div>
  );
}

function RecordsSection({ records }: { records: TeamRecordsAndStreaks }) {
  const streak = records.currentStreak;

  return (
    <section
      className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs"
      data-testid="team-records-section"
    >
      <div className="mb-3">
        <h2 className="text-sm font-bold text-foreground">
          Rekorde, Serien & Crunch-Time
        </h2>
        <p className="text-[11px] text-muted-foreground">
          Crunch-Time = Spiele mit höchstens 5 Punkten Differenz
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <RecordStat
          label="Aktuelle Serie"
          value={streak ? `${streak.count}${streak.type === 'W' ? 'S' : 'N'}` : '–'}
        />
        <RecordStat label="Längste Siegserie" value={records.longestWinStreak} />
        <RecordStat
          label="Längste Niederlagenserie"
          value={records.longestLossStreak}
        />
        <RecordStat
          label="Crunch-Time"
          value={`${records.crunchTimeWins}-${records.crunchTimeLosses}`}
          testId="team-crunch-time"
        />
        <RecordStat
          label="Ø Marge"
          value={
            records.avgMargin > 0
              ? `+${records.avgMargin.toFixed(1)}`
              : records.avgMargin.toFixed(1)
          }
        />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {records.biggestWin && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Höchster Sieg
            </div>
            <div className="font-semibold text-foreground">
              {records.biggestWin.isHome ? 'vs.' : '@'}{' '}
              {records.biggestWin.opponentName}
            </div>
            <div className="font-mono text-muted-foreground">
              {records.biggestWin.ptsFor}:{records.biggestWin.ptsAgainst} (+
              {records.biggestWin.margin})
            </div>
          </div>
        )}

        {records.closestLoss && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
              Knappste Niederlage
            </div>
            <div className="font-semibold text-foreground">
              {records.closestLoss.isHome ? 'vs.' : '@'}{' '}
              {records.closestLoss.opponentName}
            </div>
            <div className="font-mono text-muted-foreground">
              {records.closestLoss.ptsFor}:{records.closestLoss.ptsAgainst} (
              {records.closestLoss.margin})
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function TeamDetailView({
  teamId,
  leagueId: leagueIdProp = null,
  lastSyncedAt,
  onNavigateHome,
  onOpenNav,
  navigate,
}: TeamDetailViewProps) {
  const [activeLeagueId, setActiveLeagueId] = React.useState<number | null>(
    leagueIdProp,
  );

  const [activeTab, setActiveTab] =
    React.useState<TeamDetailTab>(parseTabFromUrl);

  const [scheduleScope, setScheduleScope] = React.useState<'current' | 'all'>(
    'current',
  );

  const { detail, isLoading, isFallback } = useTeamDetail(
    teamId,
    activeLeagueId,
  );

  const leagueId = detail?.league.id ?? activeLeagueId ?? 0;

  const { roster, isLoading: isRosterLoading } = useTeamRoster(
    leagueId,
    teamId,
  );

  const [selectedPlayerId, setSelectedPlayerId] = React.useState<number | null>(
    parsePlayerFromUrl,
  );

  // Sync tab, player drawer and competition to the URL so views are shareable
  React.useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const url = new URL(window.location.href);

    if (activeTab !== 'overview') {
      url.searchParams.set('tab', activeTab);
    } else {
      url.searchParams.delete('tab');
    }

    if (selectedPlayerId != null) {
      url.searchParams.set('player', String(selectedPlayerId));
    } else {
      url.searchParams.delete('player');
    }

    const pathLeagueMatch = url.pathname.match(/^\/leagues\/(\d+)\/teams\/\d+/);
    const pathLeagueId = pathLeagueMatch ? Number(pathLeagueMatch[1]) : null;

    if (activeLeagueId != null && activeLeagueId !== pathLeagueId) {
      url.searchParams.set('leagueId', String(activeLeagueId));
    } else if (activeLeagueId === pathLeagueId) {
      url.searchParams.delete('leagueId');
    }

    const next = `${url.pathname}${url.search}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;

    if (next !== current) {
      window.history.replaceState(window.history.state, '', next);
    }
  }, [activeTab, selectedPlayerId, activeLeagueId]);

  const scheduleMatches = React.useMemo(() => {
    if (!detail) {
      return [];
    }

    const source =
      scheduleScope === 'all' && detail.allCompetitionMatches.length > 0
        ? detail.allCompetitionMatches
        : detail.matches;

    return [...source].sort(compareMatchesChronologically);
  }, [detail, scheduleScope]);

  const sortedMatches = scheduleMatches;

  const playedMatches = React.useMemo(
    () =>
      sortedMatches.filter((m) => Boolean(m.result && m.result.trim().length > 0)),
    [sortedMatches],
  );

  const upcomingMatches = React.useMemo(
    () =>
      sortedMatches.filter((m) => !(m.result && m.result.trim().length > 0)),
    [sortedMatches],
  );

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden overscroll-none bg-background text-foreground">
      <AppHeader
        onOpenNav={onOpenNav}
        onNavigateHome={onNavigateHome}
        lastSyncedAt={lastSyncedAt}
        backLink={{
          label: 'Teams',
          onClick: () => navigate('/teams'),
        }}
      >
        <ShareViewButton
          ariaLabel="Team-Profil teilen"
          copiedToastMessage="Link zum Team in die Zwischenablage kopiert!"
          getPayload={() => {
            const teamName = detail?.team.name ?? `Team #${teamId}`;
            const leagueName = detail?.league.name ?? 'HeimspielRadar';

            const rankPart = detail?.standing
              ? ` · Platz #${detail.standing.rank} (${detail.standing.wins}-${detail.standing.losses})`
              : '';

            const url = getCanonicalTeamShareUrl(teamId, {
              leagueId: detail?.league.id,
              tab: activeTab,
            });

            return {
              title: `${teamName} (${leagueName}) – HeimspielRadar`,
              text: `🏀 ${teamName} – ${leagueName}${rankPart}`,
              url,
            };
          }}
        />
      </AppHeader>

      <main className="flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-5 pb-10">
          {isLoading || !detail ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border/70 bg-card py-20 text-sm text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span>Team-Statistiken werden geladen...</span>
            </div>
          ) : (
            <>
              {/* Sports-App Hero Card */}
              <section
                className="rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-emerald-500/5 p-5 shadow-xs"
                data-testid="team-detail-hero"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {/* Rank Badge */}
                    <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl border border-emerald-500/35 bg-emerald-500/15 font-mono">
                      <span className="text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400">
                        Platz
                      </span>
                      <span className="text-xl font-extrabold leading-none text-foreground">
                        #{detail.standing?.rank ?? '–'}
                      </span>
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/leagues/${detail.league.id}`)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                      >
                        <Trophy className="h-3 w-3" />
                        <span>{detail.league.name}</span>
                      </button>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <h1 className="truncate text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                          {detail.team.name}
                        </h1>

                        {detail.standing?.isWithdrawn && (
                          <Badge
                            variant="outline"
                            data-testid="team-withdrawn-badge"
                            className="border-rose-500/40 bg-rose-500/15 text-[10px] font-bold uppercase tracking-wide text-rose-700 dark:text-rose-300"
                          >
                            Zurückgezogen
                          </Badge>
                        )}

                        <FollowTeamButton
                          team={{
                            teamId: detail.team.id,
                            name: detail.team.name,
                            leagueId: detail.league.id,
                            leagueName: detail.league.name,
                          }}
                          testId="team-detail-follow-button"
                        />

                        <TeamPushSettingsPopover
                          teamId={detail.team.id}
                          teamName={detail.team.name}
                          size="default"
                        />
                      </div>

                      {/* W-L & Form Badges */}
                      {detail.standing && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant="secondary"
                            className="font-mono text-xs font-bold"
                          >
                            {detail.standing.wins}S – {detail.standing.losses}N
                          </Badge>

                          <div className="flex items-center gap-1">
                            {detail.standing.form.slice(-5).map((f, i) => (
                              <span
                                key={`hero-form-${i}`}
                                className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold ${
                                  f === 'W'
                                    ? 'bg-emerald-500/20 text-emerald-500'
                                    : 'bg-rose-500/20 text-rose-500'
                                }`}
                              >
                                {f}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Key KPIs: PPG / OPPG / Diff */}
                  {detail.standing && (
                    <div className="grid grid-cols-3 gap-2 shrink-0">
                      <div className="rounded-xl border border-border/60 bg-background/80 px-3.5 py-2 text-center">
                        <div className="font-mono text-lg font-extrabold text-foreground">
                          {detail.standing.ppg.toFixed(1)}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          PPG
                        </div>
                      </div>

                      <div className="rounded-xl border border-border/60 bg-background/80 px-3.5 py-2 text-center">
                        <div className="font-mono text-lg font-extrabold text-foreground">
                          {detail.standing.oppg.toFixed(1)}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          OPPG
                        </div>
                      </div>

                      <div className="rounded-xl border border-border/60 bg-background/80 px-3.5 py-2 text-center">
                        <div
                          className={`font-mono text-lg font-extrabold ${
                            detail.standing.diff > 0
                              ? 'text-emerald-500'
                              : detail.standing.diff < 0
                                ? 'text-rose-500'
                                : 'text-muted-foreground'
                          }`}
                        >
                          {detail.standing.diff > 0
                            ? `+${detail.standing.diff}`
                            : detail.standing.diff}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          Diff
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {isFallback && (
                  <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                    Offline- / Demo-Ansicht aktiv – es werden Beispieldaten für dieses Team angezeigt.
                  </div>
                )}
              </section>

              {/* Wettbewerbs-Pills */}
              {detail.competitions.length > 1 && (
                <div
                  className="flex flex-wrap items-center gap-2"
                  data-testid="team-competition-pills"
                >
                  {detail.competitions.map((comp) => {
                    const isActive = comp.leagueId === detail.league.id;

                    return (
                      <button
                        key={comp.leagueId}
                        type="button"
                        data-testid={`team-competition-pill-${comp.leagueId}`}
                        aria-pressed={isActive}
                        onClick={() => setActiveLeagueId(comp.leagueId)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                          isActive
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground'
                        }`}
                      >
                        <Trophy className="h-3 w-3" />
                        {comp.name}
                        {comp.isCup && (
                          <span className="rounded bg-amber-500/15 px-1 text-[9px] font-bold text-amber-600 dark:text-amber-400">
                            Pokal
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Tabs */}
              <div
                role="tablist"
                className="flex gap-1 rounded-xl border border-border/70 bg-card p-1"
                data-testid="team-detail-tabs"
              >
                {TAB_ITEMS.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.key}
                    data-testid={`team-tab-${tab.key}`}
                    onClick={() => setActiveTab(tab.key)}
                    className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      activeTab === tab.key
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {activeTab === 'overview' && (
                <>
              {/* Nächster Gegner Scouting Shortcut */}
              {(() => {
                const upcoming = (
                  detail.allCompetitionMatches?.length
                    ? detail.allCompetitionMatches
                    : detail.matches
                )
                  .filter((m) => !m.result && !m.isWithdrawn && !m.isCancelled)
                  .sort(compareMatchesChronologically);

                const nextMatch = upcoming[0];

                if (!nextMatch) {
                  return null;
                }

                const isHome = nextMatch.homeTeam?.id === detail.team.id;

                const opponentName = isHome
                  ? (nextMatch.guestTeam?.name ?? 'Gegner')
                  : (nextMatch.homeTeam?.name ?? 'Gegner');

                return (
                  <div
                    data-testid="team-next-opponent-scouting-card"
                    className="flex flex-col gap-3 rounded-2xl border border-primary/35 bg-gradient-to-r from-primary/10 via-card to-card p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className="border-primary/40 bg-primary/15 px-1.5 py-0 text-[10px] font-bold text-primary"
                        >
                          Nächster Gegner
                        </Badge>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {nextMatch.kickoffDate
                            ? formatDisplayDate(nextMatch.kickoffDate)
                            : 'Termin offen'}
                          {nextMatch.kickoffTime &&
                          nextMatch.kickoffTime !== '00:00'
                            ? ` · ${formatKickoffTime(nextMatch.kickoffTime)} Uhr`
                            : ''}
                          {' · '}
                          {isHome ? 'Heimspiel' : 'Auswärts'}
                        </span>
                      </div>

                      <div className="truncate text-sm font-extrabold text-foreground sm:text-base">
                        vs. {opponentName}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="team-open-scouting-btn"
                      onClick={() => navigate(`/matches/${nextMatch.id}#scouting`)}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-xs transition hover:bg-primary/90 cursor-pointer"
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                      <span>Gegner-Scouting öffnen</span>
                    </button>
                  </div>
                );
              })()}

              {/* Heim- vs. Auswärts-Split Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <HomeAwaySplitCard
                  title="Heimbilanz"
                  icon={<Home className="h-4 w-4 text-emerald-500" />}
                  row={detail.homeStanding}
                  accentClass="border-emerald-500/35 bg-emerald-500/10"
                />

                <HomeAwaySplitCard
                  title="Auswärtsbilanz"
                  icon={<Plane className="h-4 w-4 text-orange-500" />}
                  row={detail.awayStanding}
                  accentClass="border-orange-500/35 bg-orange-500/10"
                />
              </div>

              <RecordsSection records={detail.records} />

              {/* Team Recharts Grid */}
              <TeamCharts
                teamShortName={
                  detail.team.shortName || detail.team.name.slice(0, 12)
                }
                standing={detail.standing}
                shootingStats={detail.shootingStats}
                leagueAverages={detail.leagueAverages}
                hasFullScouting={detail.hasFullScouting}
                margins={detail.margins}
                quarterStats={detail.quarterStats}
                rankHistory={detail.rankHistory}
              />

                </>
              )}

              {activeTab === 'roster' && (
                <>
              {/* Cold-Start Boxscore Sync Progress Banner */}
              <BoxscoreSyncBanner boxscoreStatus={roster?.boxscoreStatus} />

              {/* Kader-Scoring-Anteile Chart */}
              {roster &&
                (roster.players.length > 0 || roster.anonymousSummary) && (
                  <RosterScoringShareChart
                    players={roster.players}
                    anonymousSummary={roster.anonymousSummary}
                    onSelectPlayer={(pid) => setSelectedPlayerId(pid)}
                  />
                )}

              {/* Dense Kader-Statistiktabelle */}
              <section
                className="rounded-2xl border border-border/70 bg-card shadow-xs overflow-hidden"
                data-testid="team-roster-table"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/30 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    <div>
                      <h2 className="text-sm font-bold text-foreground">
                        Kader-Statistiken
                      </h2>
                      <p className="text-[11px] text-muted-foreground">
                        Saisonwerte aus digitalen Spielberichten · Klick auf
                        Spieler öffnet Profil & Game-Log
                      </p>
                    </div>
                  </div>

                  {roster && (
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {roster.players.length} Spieler
                    </Badge>
                  )}
                </div>

                {isRosterLoading && !roster ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    <span>Kader-Statistiken werden geladen...</span>
                  </div>
                ) : !roster ||
                  (roster.players.length === 0 && !roster.anonymousSummary) ? (
                  <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-xs text-muted-foreground">
                    <FileX2 className="h-5 w-5 opacity-60" />
                    <span>
                      {roster?.boxscoreStatus.totalPlayedMatches &&
                      roster.boxscoreStatus.queueStatus === 'complete'
                        ? 'Für diese Liga liegen keine digitalen Spielberichtsbögen (DBB.Scores) vor.'
                        : 'Noch keine Kader-Boxscores für dieses Team vorhanden.'}
                    </span>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-border/70 bg-muted/40 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                          <th className="w-10 py-2.5 pl-4 pr-1.5 text-center">
                            #
                          </th>
                          <th className="py-2.5 pr-2">Spieler</th>
                          <th className="px-1.5 py-2.5 text-right">Sp</th>
                          <th className="px-1.5 py-2.5 text-right">PTS</th>
                          <th className="px-1.5 py-2.5 text-right">PPG</th>
                          <th className="px-1.5 py-2.5 text-right">3er</th>
                          <th className="px-1.5 py-2.5 text-right">FW%</th>
                          <th className="px-1.5 py-2.5 text-right">EFF</th>

                          {roster.hasFullScouting && (
                            <>
                              <th className="px-1.5 py-2.5 text-right">REB</th>
                              <th className="px-1.5 py-2.5 text-right">AST</th>
                              <th className="px-1.5 py-2.5 text-right">STL</th>
                            </>
                          )}

                          <th className="w-6 py-2.5 pr-3" />
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-border/40">
                        {roster.players.map((p) => {
                          const canOpenProfile =
                            p.isAnonymous !== true && p.personId > 0;

                          return (
                            <tr
                              key={p.personId}
                              onClick={() => {
                                if (canOpenProfile) {
                                  setSelectedPlayerId(p.personId);
                                }
                              }}
                              data-testid={`team-roster-row-${p.personId}`}
                              className={`group transition-colors ${
                                canOpenProfile
                                  ? 'cursor-pointer hover:bg-muted/40'
                                  : ''
                              }`}
                            >
                              <td className="py-2.5 pl-4 pr-1.5 text-center font-mono text-[11px] text-muted-foreground">
                                {p.jerseyNo ? `#${p.jerseyNo}` : '–'}
                              </td>

                              <td className="py-2.5 pr-2 font-semibold text-foreground transition-colors group-hover:text-primary">
                                {p.name}
                              </td>

                              <td className="px-1.5 py-2.5 text-right font-mono text-muted-foreground">
                                {p.games}
                              </td>

                              <td className="px-1.5 py-2.5 text-right font-mono font-bold text-foreground">
                                {p.pts}
                              </td>

                              <td className="px-1.5 py-2.5 text-right font-mono font-semibold text-foreground">
                                {p.ppg.toFixed(1)}
                              </td>

                              <td className="px-1.5 py-2.5 text-right font-mono text-muted-foreground">
                                {p.threeMade}
                              </td>

                              <td className="px-1.5 py-2.5 text-right font-mono text-muted-foreground">
                                {p.ftAtt > 0 ? `${p.ftPct.toFixed(1)}%` : '–'}
                              </td>

                              <td className="px-1.5 py-2.5 text-right font-mono font-semibold text-foreground">
                                {p.effPg.toFixed(1)}
                              </td>

                              {roster.hasFullScouting && (
                                <>
                                  <td className="px-1.5 py-2.5 text-right font-mono text-muted-foreground">
                                    {p.rpg != null ? p.rpg.toFixed(1) : '–'}
                                  </td>
                                  <td className="px-1.5 py-2.5 text-right font-mono text-muted-foreground">
                                    {p.apg != null ? p.apg.toFixed(1) : '–'}
                                  </td>
                                  <td className="px-1.5 py-2.5 text-right font-mono text-muted-foreground">
                                    {p.spg != null ? p.spg.toFixed(1) : '–'}
                                  </td>
                                </>
                              )}

                              <td className="py-2.5 pr-3 text-right">
                                {canOpenProfile && (
                                  <ChevronRight className="ml-auto h-3.5 w-3.5 text-muted-foreground opacity-40 transition group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" />
                                )}
                              </td>
                            </tr>
                          );
                        })}

                        {roster.anonymousSummary && (
                          <tr
                            data-testid="team-roster-anonymous-row"
                            className="bg-muted/20 italic text-muted-foreground"
                          >
                            <td className="py-2.5 pl-4 pr-1.5 text-center font-mono text-[11px]">
                              –
                            </td>

                            <td className="py-2.5 pr-2 font-medium">
                              {roster.anonymousSummary.name}
                            </td>

                            <td className="px-1.5 py-2.5 text-right font-mono">
                              {roster.anonymousSummary.games}
                            </td>

                            <td className="px-1.5 py-2.5 text-right font-mono font-semibold">
                              {roster.anonymousSummary.pts}
                            </td>

                            <td className="px-1.5 py-2.5 text-right font-mono">
                              {roster.anonymousSummary.ppg.toFixed(1)}
                            </td>

                            <td className="px-1.5 py-2.5 text-right font-mono">
                              {roster.anonymousSummary.threeMade}
                            </td>

                            <td className="px-1.5 py-2.5 text-right font-mono">
                              {roster.anonymousSummary.ftAtt > 0
                                ? `${roster.anonymousSummary.ftPct.toFixed(1)}%`
                                : '–'}
                            </td>

                            <td className="px-1.5 py-2.5 text-right font-mono">
                              {roster.anonymousSummary.effPg.toFixed(1)}
                            </td>

                            {roster.hasFullScouting && (
                              <>
                                <td className="px-1.5 py-2.5 text-right font-mono">
                                  {roster.anonymousSummary.rpg != null
                                    ? roster.anonymousSummary.rpg.toFixed(1)
                                    : '–'}
                                </td>
                                <td className="px-1.5 py-2.5 text-right font-mono">
                                  {roster.anonymousSummary.apg != null
                                    ? roster.anonymousSummary.apg.toFixed(1)
                                    : '–'}
                                </td>
                                <td className="px-1.5 py-2.5 text-right font-mono">
                                  {roster.anonymousSummary.spg != null
                                    ? roster.anonymousSummary.spg.toFixed(1)
                                    : '–'}
                                </td>
                              </>
                            )}

                            <td className="py-2.5 pr-3" />
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

                </>
              )}

              {activeTab === 'schedule' && (
                <>
              {/* Team-Spielplan: Kommende & Gespielte Spiele */}
              <section
                className="rounded-2xl border border-border/70 bg-card shadow-xs overflow-hidden"
                data-testid="team-schedule-section"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/30 px-4 py-3">
                  <div>
                    <h2 className="text-sm font-bold text-foreground">
                      Team-Spielplan
                    </h2>
                    <p className="text-[11px] text-muted-foreground">
                      {upcomingMatches.length} kommende · {playedMatches.length}{' '}
                      gespielte Partien
                    </p>
                  </div>

                  <div
                    className="flex gap-1 rounded-lg border border-border/70 bg-background p-0.5"
                    data-testid="team-schedule-scope-toggle"
                  >
                    {(
                      [
                        ['current', 'Aktueller Wettbewerb'],
                        ['all', 'Alle Wettbewerbe'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={scheduleScope === key}
                        onClick={() => setScheduleScope(key)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          scheduleScope === key
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {sortedMatches.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    Keine Spiele für dieses Team geladen.
                  </div>
                ) : (
                  <div className="divide-y divide-border/40">
                    {sortedMatches.map((match) => {
                      const isHome =
                        match.homeTeam.id === detail.team.id ||
                        match.homeTeam.dbbId === detail.team.dbbId;

                      const finished = Boolean(
                        match.result && match.result.trim().length > 0,
                      );

                      return (
                        <button
                          key={`tm-${match.id}`}
                          type="button"
                          onClick={() => navigate(`/matches/${match.id}`)}
                          className="group flex w-full flex-col gap-2 px-4 py-3 text-left transition hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between cursor-pointer"
                        >
                          <div className="flex shrink-0 items-center gap-3 text-[11px] text-muted-foreground sm:w-40 sm:flex-col sm:items-start sm:gap-0.5">
                            <span className="inline-flex items-center gap-1 font-medium text-foreground/90">
                              <Calendar className="h-3 w-3 text-primary" />
                              ST {match.matchDay} ·{' '}
                              {formatDisplayDate(match.kickoffDate)}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                              <Clock className="h-3 w-3 opacity-70" />
                              {formatKickoffTime(match.kickoffTime)}
                            </span>
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-sm">
                              <Badge
                                variant="outline"
                                className={`text-[10px] font-bold ${
                                  isHome
                                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                    : 'border-orange-500/40 bg-orange-500/10 text-orange-600 dark:text-orange-400'
                                }`}
                              >
                                {isHome ? 'HEIM' : 'GAST'}
                              </Badge>

                              <span className="font-semibold text-foreground group-hover:text-primary transition-colors">
                                {match.homeTeam.name}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                vs.
                              </span>
                              <span className="font-semibold text-foreground">
                                {match.guestTeam.name}
                              </span>
                            </div>

                            {match.venue?.name && (
                              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                <MapPin className="h-3 w-3 shrink-0 opacity-70" />
                                <span className="truncate">
                                  {match.venue.name}
                                  {match.venue.city
                                    ? ` · ${match.venue.city}`
                                    : ''}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
                            {finished ? (
                              <div className="flex items-center gap-1.5">
                                <span className="rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 font-mono text-xs font-extrabold text-foreground">
                                  {match.result}
                                </span>

                                {match.confirmed && (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                                )}
                              </div>
                            ) : (
                              <Badge variant="secondary" className="text-[10px]">
                                Angesetzt
                              </Badge>
                            )}

                            <ChevronRight className="h-4 w-4 text-muted-foreground opacity-50 transition group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
                </>
              )}
            </>
          )}
        </div>
      </main>

      <PlayerDetailDrawer
        leagueId={leagueId}
        teamId={teamId}
        personId={selectedPlayerId}
        onClose={() => setSelectedPlayerId(null)}
        onSelectTeam={(nextTeamId) => {
          if (nextTeamId !== teamId) {
            navigate(`/teams/${nextTeamId}?leagueId=${leagueId}`);
          }
        }}
        onSelectMatch={(matchId) => navigate(`/matches/${matchId}`)}
      />
    </div>
  );
}
