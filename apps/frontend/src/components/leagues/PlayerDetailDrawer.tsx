import * as React from 'react';
import {
  ChevronRight,
  Loader2,
  Scale,
  Trophy,
  User,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PlayerGameLogEntry } from '@heimspielradar/shared-types';
import { Badge } from '@/components/ui/badge';
import { ShareViewButton } from '@/components/ui/ShareViewButton';
import { useTheme } from '@/hooks';
import { usePlayerCompare } from '@/lib/player-compare-storage';
import { getPlayerShareUrl } from '@/lib/share-utils';
import { usePlayerDetail } from '@/lib/use-league-stats';
import {
  getLeagueChartPalette,
  getRechartsTooltipProps,
} from './chart-theme';

export interface PlayerDetailDrawerProps {
  leagueId: number;
  personId: number | null;
  teamId?: number;
  onClose: () => void;
  onSelectTeam?: (teamId: number) => void;
  onSelectMatch?: (matchId: number) => void;
}

interface GameChartPoint {
  matchDayLabel: string;
  matchDay: number;
  opponentName: string;
  opponentShortName: string;
  isHome: boolean;
  pts: number;
  twoMade: number;
  threeMade: number;
  ftMade: number;
  ftAtt: number;
  eff: number;
}

interface ScoringSlice {
  name: string;
  pts: number;
  sharePct: number;
  color: string;
}

interface PercentileBarItem {
  label: string;
  pct: number;
  raw: string;
}

export function PlayerDetailDrawer({
  leagueId,
  personId,
  teamId,
  onClose,
  onSelectTeam,
  onSelectMatch,
}: PlayerDetailDrawerProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const pal = getLeagueChartPalette(isDark);

  const { detail, isLoading, isFallback } = usePlayerDetail(leagueId, personId);
  const { isInCompare, toggleComparePlayer } = usePlayerCompare();

  React.useEffect(() => {
    if (personId == null) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [personId, onClose]);

  const gameChartData: GameChartPoint[] = React.useMemo(() => {
    if (!detail) {
      return [];
    }

    return [...detail.gameLog]
      .sort((a, b) => a.matchDay - b.matchDay)
      .map((g) => ({
        matchDayLabel: `ST ${g.matchDay}`,
        matchDay: g.matchDay,
        opponentName: g.opponentName,
        opponentShortName: g.opponentShortName,
        isHome: g.isHome,
        pts: g.pts,
        twoMade: g.twoMade,
        threeMade: g.threeMade,
        ftMade: g.ftMade,
        ftAtt: g.ftAtt,
        eff: g.eff,
      }));
  }, [detail]);

  const scoringBreakdown: ScoringSlice[] = React.useMemo(() => {
    if (!detail) {
      return [];
    }

    const twoPts = Math.max(0, detail.player.twoMade * 2);
    const threePts = Math.max(0, detail.player.threeMade * 3);
    const ftPts = Math.max(0, detail.player.ftMade);
    const total = twoPts + threePts + ftPts;

    if (total <= 0) {
      return [];
    }

    return [
      {
        name: '2er',
        pts: twoPts,
        sharePct: Number(((twoPts / total) * 100).toFixed(1)),
        color: pal.accent1,
      },
      {
        name: '3er',
        pts: threePts,
        sharePct: Number(((threePts / total) * 100).toFixed(1)),
        color: pal.primary,
      },
      {
        name: 'Freiwürfe',
        pts: ftPts,
        sharePct: Number(((ftPts / total) * 100).toFixed(1)),
        color: pal.accent2,
      },
    ].filter((slice) => slice.pts > 0);
  }, [detail, pal.accent1, pal.primary, pal.accent2]);

  const percentileBars: PercentileBarItem[] = React.useMemo(() => {
    if (!detail) {
      return [];
    }

    const { player, percentiles, hasFullScouting } = detail;

    const base: PercentileBarItem[] = [
      {
        label: 'Punkte / Sp',
        pct: percentiles.ppg,
        raw: `${player.ppg.toFixed(1)} PPG`,
      },
      {
        label: '3er / Spiel',
        pct: percentiles.threePg,
        raw: `${player.threePg.toFixed(1)} / Sp`,
      },
      {
        label: 'Freiwurfquote',
        pct: percentiles.ftPct,
        raw: player.ftAtt > 0 ? `${player.ftPct.toFixed(1)}%` : '–',
      },
      {
        label: 'Effektivität',
        pct: percentiles.effPg,
        raw: `${player.effPg.toFixed(1)} EFF`,
      },
      {
        label: 'Foul-Disziplin',
        pct: percentiles.foulDiscipline,
        raw: `${player.foulsPg.toFixed(1)} PF`,
      },
    ];

    if (!hasFullScouting) {
      return base;
    }

    return [
      ...base,
      {
        label: 'Rebounds',
        pct: percentiles.rpg ?? 50,
        raw: `${(player.rpg ?? 0).toFixed(1)} RPG`,
      },
      {
        label: 'Assists',
        pct: percentiles.apg ?? 50,
        raw: `${(player.apg ?? 0).toFixed(1)} APG`,
      },
      {
        label: 'Steals',
        pct: percentiles.spg ?? 50,
        raw: `${(player.spg ?? 0).toFixed(1)} SPG`,
      },
    ];
  }, [detail]);

  const sortedGameLog: PlayerGameLogEntry[] = React.useMemo(() => {
    if (!detail) {
      return [];
    }

    return [...detail.gameLog].sort((a, b) => b.matchDay - a.matchDay);
  }, [detail]);

  if (personId == null) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Spielerprofil"
      data-testid="player-detail-drawer"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over Panel */}
      <aside className="relative z-10 flex h-dvh w-full max-w-2xl flex-col overflow-hidden border-l border-border bg-background shadow-2xl">
        {/* Sticky Drawer Header */}
        <div className="flex items-center justify-between border-b border-border/70 bg-card/95 px-4 py-3 backdrop-blur-md sm:px-5">
          <div className="flex items-center gap-2 min-w-0">
            <User className="h-4 w-4 shrink-0 text-primary" />
            <span className="truncate text-sm font-bold text-foreground">
              {detail ? detail.player.name : 'Spielerprofil'}
            </span>
            {detail?.player.jerseyNo && (
              <Badge variant="secondary" className="font-mono text-[10px]">
                #{detail.player.jerseyNo}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {personId != null && (
              <>
                <button
                  type="button"
                  data-testid="player-drawer-compare-toggle"
                  onClick={() =>
                    toggleComparePlayer({
                      personId,
                      name: detail?.player.name ?? `Spieler #${personId}`,
                      teamName: detail?.player.teamName,
                    })
                  }
                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition cursor-pointer ${
                    isInCompare(personId)
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border/70 bg-background text-muted-foreground hover:border-primary/40 hover:text-primary'
                  }`}
                  title="Zum Spielervergleich hinzufügen"
                >
                  <Scale className="h-3 w-3" />
                  <span className="hidden sm:inline">
                    {isInCompare(personId) ? 'Im Vgl.' : 'Vergleichen'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="player-drawer-open-full-profile"
                  onClick={() => {
                    onClose();

                    if (typeof window !== 'undefined') {
                      window.history.pushState(
                        {},
                        '',
                        `/players/${personId}?leagueId=${leagueId}`
                      );
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2.5 text-[11px] font-semibold text-primary transition hover:bg-primary/20 cursor-pointer"
                >
                  <span>Vollprofil</span>
                  <ChevronRight className="h-3 w-3" />
                </button>
              </>
            )}

            <ShareViewButton
              testId="player-detail-share-button"
              ariaLabel="Spielerprofil teilen"
              copiedToastMessage="Link zum Spielerprofil in die Zwischenablage kopiert!"
              getPayload={() => {
                const playerName = detail?.player.name ?? `Spieler #${personId}`;

                const teamPart = detail?.player.teamName
                  ? ` (${detail.player.teamName})`
                  : '';

                const ppgPart = detail
                  ? ` · ${detail.player.ppg.toFixed(1)} PPG`
                  : '';

                const url = getPlayerShareUrl(leagueId, personId, { teamId });

                return {
                  title: `${playerName}${teamPart} – HeimspielRadar`,
                  text: `🏀 ${playerName}${teamPart}${ppgPart}${detail?.leagueName ? ` – ${detail.leagueName}` : ''}`,
                  url,
                };
              }}
            />

            <button
              type="button"
              onClick={onClose}
              aria-label="Spielerprofil schließen"
              data-testid="player-detail-drawer-close"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/70 bg-background text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4 sm:p-5">
          {isLoading || !detail ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-24 text-xs text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span>Spielerprofil wird geladen...</span>
            </div>
          ) : (
            <>
              {/* Hero Header */}
              <section className="rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-emerald-500/5 p-4 shadow-xs space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary/35 bg-primary/15 font-mono text-lg font-black text-primary">
                      {detail.player.jerseyNo
                        ? `#${detail.player.jerseyNo}`
                        : '–'}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <h2 className="truncate text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
                        {detail.player.name}
                      </h2>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {onSelectTeam ? (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onSelectTeam(detail.player.teamId);
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline cursor-pointer"
                          >
                            <span>{detail.player.teamName}</span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <span className="font-semibold text-foreground">
                            {detail.player.teamName}
                          </span>
                        )}

                        <span className="text-muted-foreground">·</span>

                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Trophy className="h-3 w-3 text-primary" />
                          <span className="truncate">{detail.leagueName}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <Badge
                    variant="outline"
                    className="shrink-0 font-mono text-[10px]"
                  >
                    {detail.player.games} Sp.
                  </Badge>
                </div>

                {/* Season KPI Tiles */}
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-base font-extrabold text-emerald-500">
                      {detail.player.ppg.toFixed(1)}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      PPG
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-base font-extrabold text-foreground">
                      {detail.player.effPg.toFixed(1)}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      EFF
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-base font-extrabold text-foreground">
                      {detail.player.ftAtt > 0
                        ? `${detail.player.ftPct.toFixed(0)}%`
                        : '–'}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      FW%
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-base font-extrabold text-foreground">
                      {detail.player.foulsPg.toFixed(1)}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      PF
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-base font-extrabold text-orange-500">
                      {detail.seasonHighPts}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Season-High
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-background/80 p-2.5 text-center">
                    <div className="font-mono text-base font-extrabold text-foreground">
                      {detail.doubleDigitGames}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      10+ Pkt
                    </div>
                  </div>
                </div>

                {isFallback && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                    Offline- / Demo-Ansicht aktiv – es werden Beispielwerte für
                    dieses Spielerprofil angezeigt.
                  </div>
                )}
              </section>

              {/* Chart 1: Game-by-Game Punkteverlauf (AreaChart with PPG ReferenceLine) */}
              <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">
                      Game-by-Game Punkteverlauf
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Punkte pro Spieltag im Vergleich zum Saisonschnitt (Ø{' '}
                      {detail.player.ppg.toFixed(1)} PPG)
                    </p>
                  </div>

                  <span className="font-mono text-[10px] text-muted-foreground">
                    {detail.player.pts} PTS ges.
                  </span>
                </div>

                {gameChartData.length === 0 ? (
                  <div className="flex h-[200px] items-center justify-center text-xs text-muted-foreground">
                    Noch keine Spielverlaufsdaten vorhanden.
                  </div>
                ) : (
                  <div className="h-[220px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={gameChartData}
                        margin={{ top: 12, right: 12, bottom: 4, left: -16 }}
                      >
                        <defs>
                          <linearGradient
                            id="playerPtsGradient"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor={pal.primary}
                              stopOpacity={0.35}
                            />
                            <stop
                              offset="95%"
                              stopColor={pal.primary}
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke={pal.grid} strokeDasharray="3 3" />
                        <XAxis
                          dataKey="matchDayLabel"
                          tick={{ fontSize: 10, fill: pal.text }}
                        />
                        <YAxis tick={{ fontSize: 10, fill: pal.text }} />
                        <ReferenceLine
                          y={detail.player.ppg}
                          stroke={pal.secondary}
                          strokeDasharray="4 4"
                          label={{
                            value: `Ø ${detail.player.ppg.toFixed(1)}`,
                            position: 'insideTopRight',
                            fill: pal.secondary,
                            fontSize: 10,
                          }}
                        />
                        <Tooltip
                          {...getRechartsTooltipProps(pal, isDark, 'line')}
                          formatter={(val, _, item) => {
                            // SAFETY: Recharts Area item payload matches GameChartPoint
                            const g = item.payload as GameChartPoint;

                            return [
                              `${val} PTS (2er: ${g.twoMade}, 3er: ${g.threeMade}, FW: ${g.ftMade}/${g.ftAtt}, EFF: ${g.eff})`,
                              `${g.isHome ? 'vs.' : '@'} ${g.opponentName}`,
                            ];
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="pts"
                          name="Punkte"
                          stroke={pal.primary}
                          strokeWidth={2.5}
                          fill="url(#playerPtsGradient)"
                          dot={{
                            r: 3.5,
                            fill: pal.primary,
                            stroke: pal.tooltipBg,
                            strokeWidth: 1.5,
                          }}
                          activeDot={{ r: 5.5, fill: pal.secondary }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </section>

              {/* Charts 2 & 3 Grid: Scoring-Breakdown Donut + Liga-Perzentil-Ranking */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Scoring-Breakdown Donut */}
                <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
                  <div className="mb-2">
                    <h3 className="text-sm font-bold text-foreground">
                      Scoring-Breakdown
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Punkteverteilung nach 2er, 3er & Freiwürfen
                    </p>
                  </div>

                  {scoringBreakdown.length === 0 ? (
                    <div className="flex h-[200px] items-center justify-center text-xs text-muted-foreground">
                      Keine Punkte erzielt.
                    </div>
                  ) : (
                    <>
                      <div className="h-[180px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={scoringBreakdown}
                              dataKey="pts"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              innerRadius={46}
                              outerRadius={72}
                              paddingAngle={3}
                            >
                              {scoringBreakdown.map((slice) => (
                                <Cell key={slice.name} fill={slice.color} />
                              ))}
                            </Pie>
                            <Tooltip
                              {...getRechartsTooltipProps(pal, isDark, 'pie')}
                              formatter={(val, name, item) => {
                                // SAFETY: Recharts Pie item payload matches ScoringSlice
                                const slice = item.payload as ScoringSlice;

                                return [
                                  `${val} PTS (${slice.sharePct}%)`,
                                  String(name),
                                ];
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>

                      <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                        {scoringBreakdown.map((slice) => (
                          <div
                            key={slice.name}
                            className="rounded-lg border border-border/50 bg-background/60 px-1.5 py-1.5"
                          >
                            <div className="flex items-center justify-center gap-1 text-[10px] text-muted-foreground">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: slice.color }}
                              />
                              <span>{slice.name}</span>
                            </div>
                            <div className="font-mono text-xs font-bold text-foreground">
                              {slice.pts}
                            </div>
                            <div className="font-mono text-[10px] text-muted-foreground">
                              {slice.sharePct}%
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </section>

                {/* Liga-Perzentil-Ranking (0-99%) */}
                <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
                  <div className="mb-2">
                    <h3 className="text-sm font-bold text-foreground">
                      Liga-Perzentil-Ranking
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Einordnung (0–99%) im Vergleich zu allen Ligaspielern
                    </p>
                  </div>

                  <div
                    style={{
                      height: detail.hasFullScouting ? 255 : 210,
                    }}
                    className="w-full"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={percentileBars}
                        layout="vertical"
                        margin={{ top: 4, right: 16, bottom: 4, left: 4 }}
                      >
                        <CartesianGrid stroke={pal.grid} horizontal={false} />
                        <XAxis
                          type="number"
                          domain={[0, 100]}
                          unit="%"
                          tick={{ fontSize: 10, fill: pal.text }}
                        />
                        <YAxis
                          type="category"
                          dataKey="label"
                          width={86}
                          tick={{ fontSize: 10, fill: pal.textStrong }}
                        />
                        <Tooltip
                          {...getRechartsTooltipProps(pal, isDark, 'bar')}
                          formatter={(val, _, item) => {
                            // SAFETY: Recharts Bar item payload matches PercentileBarItem
                            const row = item.payload as PercentileBarItem;

                            return [
                              `${val}. Perzentil (${row.raw})`,
                              'Liga-Vergleich',
                            ];
                          }}
                        />
                        <Bar dataKey="pct" radius={[0, 6, 6, 0]}>
                          {percentileBars.map((item) => {
                            const barColor =
                              item.pct >= 80
                                ? pal.positive
                                : item.pct >= 50
                                  ? pal.accent1
                                  : pal.negative;

                            return <Cell key={item.label} fill={barColor} />;
                          })}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              {/* Dense Game-by-Game-Log Table */}
              <section
                className="rounded-2xl border border-border/70 bg-card shadow-xs overflow-hidden"
                data-testid="player-gamelog-table"
              >
                <div className="flex items-center justify-between border-b border-border/60 bg-muted/30 px-4 py-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">
                      Game-by-Game-Log
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Klick auf ein Spiel öffnet die Spiel-Detailansicht
                    </p>
                  </div>

                  <Badge variant="outline" className="font-mono text-[10px]">
                    {sortedGameLog.length} Partien
                  </Badge>
                </div>

                {sortedGameLog.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    Keine Einsätze im Boxscore-Log gefunden.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-border/70 bg-muted/40 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                          <th className="py-2 pl-3 pr-1.5">ST</th>
                          <th className="py-2 pr-2">Gegner</th>
                          <th className="px-1.5 py-2 text-right">Erg.</th>
                          <th className="px-1.5 py-2 text-right">PTS</th>
                          <th className="px-1.5 py-2 text-right">2er</th>
                          <th className="px-1.5 py-2 text-right">3er</th>
                          <th className="px-1.5 py-2 text-right">FW</th>
                          <th className="px-1.5 py-2 text-right">PF</th>
                          <th className="px-1.5 py-2 text-right">EFF</th>

                          {detail.hasFullScouting && (
                            <>
                              <th className="px-1.5 py-2 text-right">REB</th>
                              <th className="px-1.5 py-2 text-right">AST</th>
                              <th className="px-1.5 py-2 text-right">STL</th>
                            </>
                          )}

                          <th className="w-5 py-2 pr-2" />
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-border/40">
                        {sortedGameLog.map((entry) => {
                          const hasScore =
                            entry.teamScore != null && entry.oppScore != null;

                          const won =
                            hasScore &&
                            entry.teamScore != null &&
                            entry.oppScore != null &&
                            entry.teamScore > entry.oppScore;

                          const isSeasonHigh =
                            detail.seasonHighPts > 0 &&
                            entry.pts === detail.seasonHighPts;

                          return (
                            <tr
                              key={`${entry.matchId}-${entry.matchDay}`}
                              onClick={() => {
                                if (onSelectMatch) {
                                  onClose();
                                  onSelectMatch(entry.matchId);
                                }
                              }}
                              className={`group transition-colors ${
                                onSelectMatch
                                  ? 'cursor-pointer hover:bg-muted/40'
                                  : ''
                              }`}
                            >
                              <td className="py-2 pl-3 pr-1.5 font-mono text-[11px] text-muted-foreground">
                                ST {entry.matchDay}
                              </td>

                              <td className="py-2 pr-2">
                                <span className="mr-1 font-mono text-[10px] text-muted-foreground">
                                  {entry.isHome ? 'vs.' : '@'}
                                </span>
                                <span className="font-medium text-foreground transition-colors group-hover:text-primary">
                                  {entry.opponentShortName ||
                                    entry.opponentName}
                                </span>
                              </td>

                              <td className="px-1.5 py-2 text-right font-mono text-[11px]">
                                {hasScore ? (
                                  <span
                                    className={
                                      won
                                        ? 'font-semibold text-emerald-500'
                                        : 'font-semibold text-rose-500'
                                    }
                                  >
                                    {entry.teamScore}:{entry.oppScore}
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">
                                    –
                                  </span>
                                )}
                              </td>

                              <td
                                className={`px-1.5 py-2 text-right font-mono font-bold ${
                                  isSeasonHigh
                                    ? 'text-orange-500'
                                    : 'text-foreground'
                                }`}
                              >
                                {entry.pts}
                              </td>

                              <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                                {entry.twoMade}
                              </td>

                              <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                                {entry.threeMade}
                              </td>

                              <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                                {entry.ftMade}/{entry.ftAtt}
                              </td>

                              <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                                {entry.fouls}
                              </td>

                              <td className="px-1.5 py-2 text-right font-mono font-semibold text-foreground">
                                {entry.eff}
                              </td>

                              {detail.hasFullScouting && (
                                <>
                                  <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                                    {entry.reb ?? '–'}
                                  </td>
                                  <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                                    {entry.ast ?? '–'}
                                  </td>
                                  <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                                    {entry.stl ?? '–'}
                                  </td>
                                </>
                              )}

                              <td className="py-2 pr-2 text-right">
                                {onSelectMatch && (
                                  <ChevronRight className="ml-auto h-3.5 w-3.5 text-muted-foreground opacity-40 transition group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" />
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
