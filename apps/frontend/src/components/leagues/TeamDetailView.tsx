import * as React from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Home,
  Loader2,
  MapPin,
  Plane,
  Trophy,
} from 'lucide-react';
import type { StandingsRow } from '@sundayleague/shared-types';
import { AppHeader } from '@/components/navigation';
import { Badge } from '@/components/ui/badge';
import {
  compareMatchesChronologically,
  formatDisplayDate,
  formatKickoffTime,
} from '@/lib/date-utils';
import { useTeamDetail } from '@/lib/use-league-stats';
import { TeamCharts } from './TeamCharts';

export interface TeamDetailViewProps {
  leagueId: number;
  teamId: number;
  lastSyncedAt?: string | null;
  onNavigateHome: () => void;
  onOpenNav: () => void;
  navigate: (path: string) => void;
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

export function TeamDetailView({
  leagueId,
  teamId,
  lastSyncedAt,
  onNavigateHome,
  onOpenNav,
  navigate,
}: TeamDetailViewProps) {
  const { detail, isLoading, isFallback } = useTeamDetail(leagueId, teamId);

  const sortedMatches = React.useMemo(() => {
    if (!detail) {
      return [];
    }

    return [...detail.matches].sort(compareMatchesChronologically);
  }, [detail]);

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
          label: detail?.league.name ? 'Zur Liga' : 'Liga',
          onClick: () => navigate(`/leagues/${leagueId}`),
        }}
      />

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
                        onClick={() => navigate(`/leagues/${leagueId}`)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                      >
                        <Trophy className="h-3 w-3" />
                        <span>{detail.league.name}</span>
                      </button>

                      <h1 className="truncate text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                        {detail.team.name}
                      </h1>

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
              />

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
        </div>
      </main>
    </div>
  );
}
