import * as React from 'react';
import {
  Award,
  Calendar,
  ChevronRight,
  Flame,
  Loader2,
  Scale,
  Star,
  Target,
  Trophy,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { GlobalPlayerProfileResponse } from '@heimspielradar/shared-types';
import { AppHeader } from '@/components/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ShareViewButton } from '@/components/ui/ShareViewButton';
import { formatDisplayDate } from '@/lib/date-utils';
import { useFollowedPlayers } from '@/lib/followed-players-storage';
import { usePlayerCompare } from '@/lib/player-compare-storage';
import { getShareOrigin } from '@/lib/share-utils';

export interface PlayerProfileViewProps {
  personId: number;
  initialLeagueId?: number | null;
  lastSyncedAt?: string | null;
  onNavigateHome: () => void;
  onOpenNav: () => void;
  navigate: (path: string) => void;
}

const PIE_COLORS = ['#38bdf8', '#f59e0b', '#10b981'];

export function PlayerProfileView({
  personId,
  initialLeagueId = null,
  lastSyncedAt,
  onNavigateHome,
  onOpenNav,
  navigate,
}: PlayerProfileViewProps) {
  const [selectedLeagueId, setSelectedLeagueId] = React.useState<number | null>(
    initialLeagueId
  );

  const [profile, setProfile] =
    React.useState<GlobalPlayerProfileResponse | null>(null);

  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [notFound, setNotFound] = React.useState<boolean>(false);

  const { isFollowingPlayer, toggleFollowPlayer } = useFollowedPlayers();
  const { isInCompare, toggleComparePlayer } = usePlayerCompare();
  const starred = isFollowingPlayer(personId);
  const compared = isInCompare(personId);

  React.useEffect(() => {
    setSelectedLeagueId(initialLeagueId);
  }, [personId, initialLeagueId]);

  React.useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setNotFound(false);

    const qs =
      selectedLeagueId != null ? `?leagueId=${selectedLeagueId}` : '';

    fetch(`/api/players/${personId}${qs}`, { signal: controller.signal })
      .then(async (res) => {
        if (res.status === 404) {
          setNotFound(true);

          return null;
        }

        if (!res.ok) {
          return null;
        }

        // SAFETY: Backend /api/players/:personId returns GlobalPlayerProfileResponse
        return (await res.json()) as GlobalPlayerProfileResponse;
      })
      .then((json) => {
        if (json) {
          setProfile(json);
        }
      })
      .catch(() => {
        // Ignore
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [personId, selectedLeagueId]);

  const gameChartData = React.useMemo(() => {
    if (!profile) {
      return [];
    }

    return profile.gameLog.map((g, idx) => ({
      label: g.kickoffDate
        ? g.kickoffDate.slice(5).replace('-', '.')
        : `Sp.${idx + 1}`,
      pts: g.pts,
      eff: g.eff,
      opponent: g.opponentShortName,
    }));
  }, [profile]);

  const scoringMixData = React.useMemo(() => {
    if (!profile) {
      return [];
    }

    const twoPts = profile.stats.twoMade * 2;
    const threePts = profile.stats.threeMade * 3;
    const ftPts = profile.stats.ftMade;

    return [
      { name: '2er-Punkte', value: twoPts },
      { name: '3er-Punkte', value: threePts },
      { name: 'Freiwürfe', value: ftPts },
    ].filter((d) => d.value > 0);
  }, [profile]);

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden overscroll-none bg-background text-foreground">
      <AppHeader
        onOpenNav={onOpenNav}
        onNavigateHome={onNavigateHome}
        lastSyncedAt={lastSyncedAt}
        backLink={{
          label: 'Spieler',
          onClick: () => navigate('/players'),
        }}
      >
        <ShareViewButton
          ariaLabel="Spielerprofil teilen"
          copiedToastMessage="Link zum Spielerprofil kopiert!"
          getPayload={() => {
            const origin = getShareOrigin();

            const qs =
              selectedLeagueId != null ? `?leagueId=${selectedLeagueId}` : '';

            return {
              title: `${profile?.name ?? `Spieler #${personId}`} – HeimspielRadar`,
              text: `🏀 Spieler-Stats von ${profile?.name ?? `Spieler #${personId}`} auf HeimspielRadar`,
              url: `${origin}/players/${personId}${qs}`,
            };
          }}
        />
      </AppHeader>

      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-5xl space-y-5 px-3 py-4 sm:px-5 sm:py-6">
          {isLoading && !profile ? (
            <div className="flex items-center justify-center gap-2 py-20 text-xs text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span>Lade Spielerprofil…</span>
            </div>
          ) : notFound || !profile ? (
            <div className="rounded-2xl border border-dashed border-border/70 bg-card px-4 py-14 text-center space-y-3">
              <div className="text-base font-bold text-foreground">
                Spielerprofil nicht gefunden
              </div>
              <p className="text-xs text-muted-foreground">
                Für diese Spieler-ID liegen noch keine Boxscore-Daten vor.
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => navigate('/players')}
              >
                Zur Spielersuche
              </Button>
            </div>
          ) : (
            <>
              {/* Hero Card */}
              <section
                data-testid="player-profile-hero"
                className="rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-primary/5 p-4 shadow-xs sm:p-5 space-y-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary/15 font-mono text-lg font-extrabold text-primary">
                      {profile.jerseyNo ? `#${profile.jerseyNo}` : '🏀'}
                    </div>

                    <div className="min-w-0">
                      <h1 className="truncate text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                        {profile.name}
                      </h1>

                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/teams/${profile.primaryTeamId}?leagueId=${profile.primaryLeagueId}`
                            )
                          }
                          className="font-semibold text-foreground hover:text-primary cursor-pointer"
                        >
                          {profile.primaryTeamName}
                        </button>
                        <span>·</span>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/leagues/${profile.primaryLeagueId}`)
                          }
                          className="hover:text-primary cursor-pointer"
                        >
                          {profile.primaryLeagueName}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant={compared ? 'default' : 'outline'}
                      data-testid="player-profile-compare-btn"
                      onClick={() =>
                        toggleComparePlayer({
                          personId: profile.personId,
                          name: profile.name,
                          teamName: profile.primaryTeamName,
                        })
                      }
                      className="gap-1.5 cursor-pointer"
                    >
                      <Scale className="h-3.5 w-3.5" />
                      <span>{compared ? 'Im Vergleich' : 'Vergleichen'}</span>
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant={starred ? 'default' : 'outline'}
                      data-testid="player-profile-follow-btn"
                      onClick={() =>
                        toggleFollowPlayer({
                          personId: profile.personId,
                          name: profile.name,
                          teamName: profile.primaryTeamName,
                          leagueName: profile.primaryLeagueName,
                        })
                      }
                      className={`gap-1.5 cursor-pointer ${
                        starred
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : ''
                      }`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${starred ? 'fill-slate-950' : ''}`}
                      />
                      <span>{starred ? 'Gemerkt' : 'Merken'}</span>
                    </Button>
                  </div>
                </div>

                {/* Competition Pills */}
                {profile.competitions.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-3">
                    <button
                      type="button"
                      onClick={() => setSelectedLeagueId(null)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        selectedLeagueId === null
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border/70 bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Alle Wettbewerbe ({profile.competitions.length})
                    </button>

                    {profile.competitions.map((comp) => (
                      <button
                        key={comp.leagueId}
                        type="button"
                        onClick={() => setSelectedLeagueId(comp.leagueId)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          selectedLeagueId === comp.leagueId
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border/70 bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {comp.isCup ? '🏆 ' : ''}
                        {comp.leagueName} ({comp.games} Sp.)
                      </button>
                    ))}
                  </div>
                )}

                {/* KPI Grid */}
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-lg font-extrabold text-primary">
                      {profile.stats.ppg.toFixed(1)}
                    </div>
                    <div className="text-[10px] uppercase text-muted-foreground">
                      PPG
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-lg font-extrabold text-foreground">
                      {profile.stats.pts}
                    </div>
                    <div className="text-[10px] uppercase text-muted-foreground">
                      Punkte ({profile.stats.games} Sp.)
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-lg font-extrabold text-foreground">
                      {profile.stats.threePg.toFixed(1)}
                    </div>
                    <div className="text-[10px] uppercase text-muted-foreground">
                      3er / Sp. ({profile.stats.threeMade})
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-lg font-extrabold text-foreground">
                      {profile.stats.ftAtt > 0
                        ? `${profile.stats.ftPct.toFixed(0)}%`
                        : '–'}
                    </div>
                    <div className="text-[10px] uppercase text-muted-foreground">
                      FW ({profile.stats.ftMade}/{profile.stats.ftAtt})
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-lg font-extrabold text-foreground">
                      {profile.stats.effPg.toFixed(1)}
                    </div>
                    <div className="text-[10px] uppercase text-muted-foreground">
                      EFF / Sp.
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-lg font-extrabold text-foreground">
                      {profile.stats.foulsPg.toFixed(1)}
                    </div>
                    <div className="text-[10px] uppercase text-muted-foreground">
                      Fouls / Sp.
                    </div>
                  </div>
                </div>
              </section>

              {/* Season Highlights */}
              <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <button
                  type="button"
                  disabled={!profile.highlights.highPtsMatchId}
                  onClick={() =>
                    profile.highlights.highPtsMatchId &&
                    navigate(`/matches/${profile.highlights.highPtsMatchId}`)
                  }
                  className="rounded-2xl border border-border/70 bg-card p-3.5 text-left shadow-xs transition hover:border-primary/40 cursor-pointer disabled:cursor-default"
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-amber-500">
                    <Flame className="h-3.5 w-3.5" />
                    <span>Saison-Bestwert</span>
                  </div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-foreground">
                    {profile.highlights.highPts} Pkt
                  </div>
                  {profile.highlights.highPtsOpponent && (
                    <div className="truncate text-[10px] text-muted-foreground">
                      vs. {profile.highlights.highPtsOpponent}
                    </div>
                  )}
                </button>

                <div className="rounded-2xl border border-border/70 bg-card p-3.5 shadow-xs">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-primary">
                    <Target className="h-3.5 w-3.5" />
                    <span>3er-Rekord</span>
                  </div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-foreground">
                    {profile.highlights.highThree}× 3er
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    in einem Spiel
                  </div>
                </div>

                <div className="rounded-2xl border border-border/70 bg-card p-3.5 shadow-xs">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-emerald-500">
                    <Trophy className="h-3.5 w-3.5" />
                    <span>10+ Pkt Spiele</span>
                  </div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-foreground">
                    {profile.highlights.doubleDigitGames} /{' '}
                    {profile.stats.games}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    Double-Digit Games
                  </div>
                </div>

                <div className="rounded-2xl border border-border/70 bg-card p-3.5 shadow-xs">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-sky-500">
                    <Award className="h-3.5 w-3.5" />
                    <span>Top-Effizienz</span>
                  </div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-foreground">
                    {profile.highlights.highEff} EFF
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {profile.highlights.perfectFtGames > 0
                      ? `${profile.highlights.perfectFtGames}× 100% FW (3+ Att)`
                      : 'Bestes Spiel'}
                  </div>
                </div>
              </section>

              {/* Charts Row: Game-by-Game Points + Scoring Mix Donut */}
              <div className="grid gap-4 lg:grid-cols-3">
                <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs lg:col-span-2">
                  <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Punkteverlauf (Game-by-Game)
                  </h2>

                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={gameChartData}>
                        <defs>
                          <linearGradient
                            id="playerPtsFill"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor="#f59e0b"
                              stopOpacity={0.35}
                            />
                            <stop
                              offset="95%"
                              stopColor="#f59e0b"
                              stopOpacity={0}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="currentColor"
                          opacity={0.12}
                        />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 10, fill: 'currentColor' }}
                        />
                        <YAxis
                          tick={{ fontSize: 10, fill: 'currentColor' }}
                          width={28}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--color-popover, #0f172a)',
                            border: '1px solid var(--color-border, #334155)',
                            borderRadius: '0.75rem',
                            color: 'var(--color-popover-foreground, #f8fafc)',
                            fontSize: '12px',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="pts"
                          name="Punkte"
                          stroke="#f59e0b"
                          strokeWidth={2.5}
                          fill="url(#playerPtsFill)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
                  <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Scoring-Mix
                  </h2>

                  {scoringMixData.length === 0 ? (
                    <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">
                      Keine Punkte erzielt
                    </div>
                  ) : (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={scoringMixData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={48}
                            outerRadius={76}
                            paddingAngle={3}
                          >
                            {scoringMixData.map((_, i) => (
                              <Cell
                                key={`cell-${i}`}
                                fill={PIE_COLORS[i % PIE_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'var(--color-popover, #0f172a)',
                              border: '1px solid var(--color-border, #334155)',
                              borderRadius: '0.75rem',
                              color: 'var(--color-popover-foreground, #f8fafc)',
                              fontSize: '12px',
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  <div className="mt-1 flex flex-wrap justify-center gap-3 text-[11px] text-muted-foreground">
                    {scoringMixData.map((d, i) => (
                      <div key={d.name} className="flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{
                            backgroundColor: PIE_COLORS[i % PIE_COLORS.length],
                          }}
                        />
                        <span>
                          {d.name}: <strong className="text-foreground">{d.value}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              {/* Full Game Log */}
              <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs">
                <div className="flex items-center gap-2 border-b border-border/60 px-4 py-3">
                  <Calendar className="h-4 w-4 text-primary" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Game-Log ({profile.gameLog.length} Spiele)
                  </h2>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[580px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-border/60 bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground">
                        <th className="py-2 pl-3 pr-2 font-semibold">Datum</th>
                        <th className="px-2 py-2 font-semibold">Gegner</th>
                        <th className="px-2 py-2 text-center font-semibold">
                          Erg.
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          PTS
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          2er
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          3er
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          FW
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          PF
                        </th>
                        <th className="py-2 pl-2 pr-3 text-right font-semibold">
                          EFF
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {[...profile.gameLog].reverse().map((g) => (
                        <tr
                          key={g.matchId}
                          onClick={() => navigate(`/matches/${g.matchId}`)}
                          className="transition-colors hover:bg-muted/35 cursor-pointer"
                        >
                          <td className="py-2 pl-3 pr-2 font-mono text-[11px] text-muted-foreground">
                            {g.kickoffDate
                              ? formatDisplayDate(g.kickoffDate)
                              : `ST ${g.matchDay}`}
                          </td>

                          <td className="px-2 py-2">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[10px] text-muted-foreground">
                                {g.isHome ? 'vs' : '@'}
                              </span>
                              <span className="font-semibold text-foreground">
                                {g.opponentName}
                              </span>
                              <ChevronRight className="h-3 w-3 text-muted-foreground/60" />
                            </div>
                          </td>

                          <td className="px-2 py-2 text-center font-mono text-[11px]">
                            {g.teamOutcome && (
                              <Badge
                                variant="outline"
                                className={`mr-1 px-1 py-0 text-[9px] font-bold ${
                                  g.teamOutcome === 'W'
                                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                    : 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {g.teamOutcome}
                              </Badge>
                            )}
                            <span>{g.result ?? '–'}</span>
                          </td>

                          <td className="px-2 py-2 text-right font-mono font-extrabold text-primary">
                            {g.pts}
                          </td>
                          <td className="px-2 py-2 text-right font-mono">
                            {g.twoMade}
                          </td>
                          <td className="px-2 py-2 text-right font-mono">
                            {g.threeMade}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-muted-foreground">
                            {g.ftMade}/{g.ftAtt}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-muted-foreground">
                            {g.fouls}
                          </td>
                          <td className="py-2 pl-2 pr-3 text-right font-mono font-semibold">
                            {g.eff}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
