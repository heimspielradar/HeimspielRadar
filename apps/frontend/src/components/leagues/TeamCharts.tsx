import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  LeagueAverages,
  PlayerSeasonStatsRow,
  RankHistoryPoint,
  StandingsRow,
  TeamGameMargin,
  TeamQuarterStats,
  TeamShootingStats,
} from '@heimspielradar/shared-types';
import { useTheme } from '@/hooks';
import {
  getLeagueChartPalette,
  getRechartsTooltipProps,
} from './chart-theme';

export interface TeamChartsProps {
  teamShortName: string;
  standing: StandingsRow | null;
  shootingStats: TeamShootingStats | null;
  leagueAverages: LeagueAverages;
  hasFullScouting: boolean;
  margins: TeamGameMargin[];
  quarterStats?: TeamQuarterStats | null;
  rankHistory?: RankHistoryPoint[];
}

function formatSigned(value: number): string {
  const rounded = Math.round(value * 10) / 10;

  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

function clampScore(value: number): number {
  return Math.max(10, Math.min(100, Math.round(value)));
}

export function TeamCharts({
  teamShortName,
  standing,
  shootingStats,
  leagueAverages,
  hasFullScouting,
  margins,
  quarterStats = null,
  rankHistory = [],
}: TeamChartsProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const pal = getLeagueChartPalette(isDark);

  const radarAxes = React.useMemo(() => {
    const teamPpg = standing?.ppg ?? leagueAverages.ppg;
    const teamOppg = standing?.oppg ?? leagueAverages.oppg;
    const games = Math.max(1, shootingStats?.games ?? standing?.games ?? 1);

    const teamThreePg = shootingStats
      ? shootingStats.threeMade / games
      : leagueAverages.threePg;

    const teamFtPct = shootingStats?.ftPct ?? leagueAverages.ftPct;
    const teamFoulsPg = shootingStats?.foulsPg ?? leagueAverages.foulsPg;

    const baseAxes = [
      {
        metric: 'Offense',
        team: clampScore((teamPpg / 95) * 100),
        league: clampScore((leagueAverages.ppg / 95) * 100),
      },
      {
        metric: 'Defense',
        team: clampScore(((100 - teamOppg) / 55) * 100),
        league: clampScore(((100 - leagueAverages.oppg) / 55) * 100),
      },
      {
        metric: '3er-Power',
        team: clampScore((teamThreePg / 8.5) * 100),
        league: clampScore((leagueAverages.threePg / 8.5) * 100),
      },
      {
        metric: 'FW %',
        team: clampScore(teamFtPct),
        league: clampScore(leagueAverages.ftPct),
      },
      {
        metric: 'Foul-Disz.',
        team: clampScore(((26 - teamFoulsPg) / 16) * 100),
        league: clampScore(((26 - leagueAverages.foulsPg) / 16) * 100),
      },
    ];

    if (!hasFullScouting) {
      return baseAxes;
    }

    const teamRpg = shootingStats?.rpg ?? leagueAverages.rpg ?? 32;
    const teamApg = shootingStats?.apg ?? leagueAverages.apg ?? 14;
    const teamSpg = shootingStats?.spg ?? leagueAverages.spg ?? 7;

    const avgRpg = leagueAverages.rpg ?? 32;
    const avgApg = leagueAverages.apg ?? 14;
    const avgSpg = leagueAverages.spg ?? 7;

    return [
      ...baseAxes,
      {
        metric: 'Rebounds',
        team: clampScore((teamRpg / 48) * 100),
        league: clampScore((avgRpg / 48) * 100),
      },
      {
        metric: 'Assists',
        team: clampScore((teamApg / 24) * 100),
        league: clampScore((avgApg / 24) * 100),
      },
      {
        metric: 'Steals',
        team: clampScore((teamSpg / 15) * 100),
        league: clampScore((avgSpg / 15) * 100),
      },
    ];
  }, [standing, shootingStats, leagueAverages, hasFullScouting]);

  const shootingProfile = React.useMemo(() => {
    if (!shootingStats) {
      return [];
    }

    return [
      { name: '2er', value: shootingStats.twoMade * 2, color: pal.accent1 },
      { name: '3er', value: shootingStats.threeMade * 3, color: pal.primary },
      { name: 'Freiwürfe', value: shootingStats.ftMade, color: pal.secondary },
    ];
  }, [shootingStats, pal]);

  return (
    <div
      className="grid grid-cols-1 gap-4 lg:grid-cols-2"
      data-testid="team-charts-grid"
    >
      {/* Chart 1: Spiel-für-Spiel Punktedifferenz (Win/Loss Margin) */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
        <div className="mb-3">
          <h3 className="text-sm font-bold text-foreground">
            Spiel-für-Spiel Punktedifferenz
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Win/Loss Margin pro Saisonspiel (Grün = Sieg, Rot = Niederlage)
          </p>
        </div>

        {margins.length === 0 ? (
          <div className="flex h-[240px] items-center justify-center text-xs text-muted-foreground">
            Noch keine beendeten Saisonspiele vorhanden.
          </div>
        ) : (
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={margins}
                margin={{ top: 12, right: 8, bottom: 4, left: -12 }}
              >
                <CartesianGrid stroke={pal.grid} strokeDasharray="3 3" />
                <XAxis
                  dataKey="opponentShortName"
                  tick={{ fontSize: 9.5, fill: pal.text }}
                />
                <YAxis tick={{ fontSize: 10, fill: pal.text }} />
                <ReferenceLine y={0} stroke={pal.text} strokeOpacity={0.5} />
                <Tooltip
                  {...getRechartsTooltipProps(pal, isDark, 'bar')}
                  formatter={(val, _, item) => {
                    // SAFETY: Recharts Bar item payload matches TeamGameMargin
                    const g = item.payload as TeamGameMargin;
                    const numeric = Number(val);
                    const signed = numeric > 0 ? `+${numeric}` : `${numeric}`;

                    return [
                      `${signed} (${g.ptsFor}:${g.ptsAgainst})`,
                      `${g.isHome ? 'vs.' : '@'} ${g.opponentName}`,
                    ];
                  }}
                />
                <Bar dataKey="margin" radius={[4, 4, 4, 4]}>
                  {margins.map((g) => (
                    <Cell
                      key={`${g.matchId}-${g.matchDay}`}
                      fill={g.margin >= 0 ? pal.positive : pal.negative}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Chart 2: Team-Profil vs. Liga-Schnitt (Radar) */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
        <div className="mb-3">
          <h3 className="text-sm font-bold text-foreground">
            Team-Profil vs. Liga-Schnitt
          </h3>
          <p className="text-[11px] text-muted-foreground">
            {hasFullScouting
              ? '8-Achsen Scouting-Profil (inkl. Rebounds, Assists & Steals)'
              : '5-Achsen Leistungsprofil im Vergleich zum Liga-Durchschnitt'}
          </p>
        </div>

        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={radarAxes} cx="50%" cy="46%" outerRadius="66%">
              <PolarGrid stroke={pal.grid} />
              <PolarAngleAxis
                dataKey="metric"
                tick={{ fontSize: 10, fill: pal.text }}
              />
              <PolarRadiusAxis
                domain={[0, 100]}
                tick={false}
                axisLine={false}
              />
              <Tooltip {...getRechartsTooltipProps(pal, isDark, 'pie')} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <Radar
                name={teamShortName}
                dataKey="team"
                stroke={pal.primary}
                fill={pal.primary}
                fillOpacity={0.28}
                strokeWidth={2}
              />
              <Radar
                name="Liga-Ø"
                dataKey="league"
                stroke={pal.secondary}
                fill={pal.secondary}
                fillOpacity={0.08}
                strokeDasharray="4 4"
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Chart 3: Viertel-Analyse Q1-Q4 */}
      <section
        className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs"
        data-testid="team-quarter-analysis"
      >
        <div className="mb-3">
          <h3 className="text-sm font-bold text-foreground">Viertel-Analyse</h3>
          <p className="text-[11px] text-muted-foreground">
            Ø erzielte vs. kassierte Punkte je Viertel
            {quarterStats && quarterStats.sampleSize > 0
              ? ` (${quarterStats.sampleSize} Spiele)`
              : ''}
          </p>
        </div>

        {!quarterStats || quarterStats.sampleSize === 0 ? (
          <div
            className="flex h-[240px] items-center justify-center text-center text-xs text-muted-foreground"
            data-testid="team-quarter-empty"
          >
            Noch keine Viertelergebnisse vorhanden.
          </div>
        ) : (
          <>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={quarterStats.quarters}
                  margin={{ top: 12, right: 8, bottom: 4, left: -12 }}
                >
                  <CartesianGrid stroke={pal.grid} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: pal.text }}
                  />
                  <YAxis tick={{ fontSize: 10, fill: pal.text }} />
                  <Tooltip {...getRechartsTooltipProps(pal, isDark, 'bar')} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Bar
                    dataKey="ptsFor"
                    name="Erzielt"
                    fill={pal.primary}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="ptsAgainst"
                    name="Kassiert"
                    fill={pal.secondary}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2 text-center font-mono text-[11px]">
              <div className="rounded-lg border border-border/60 bg-background/70 px-2 py-1.5">
                <div className="font-bold text-foreground">
                  {formatSigned(quarterStats.firstHalfDiff)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  1. Halbzeit Ø
                </div>
              </div>

              <div className="rounded-lg border border-border/60 bg-background/70 px-2 py-1.5">
                <div className="font-bold text-foreground">
                  {formatSigned(quarterStats.secondHalfDiff)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  2. Halbzeit Ø
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Chart 4: Tabellenverlauf (Rank History) */}
      <section
        className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs"
        data-testid="team-rank-history"
      >
        <div className="mb-3">
          <h3 className="text-sm font-bold text-foreground">Tabellenverlauf</h3>
          <p className="text-[11px] text-muted-foreground">
            Tabellenplatz nach Spieltag (Platz 1 oben)
          </p>
        </div>

        {rankHistory.length === 0 ? (
          <div className="flex h-[240px] items-center justify-center text-xs text-muted-foreground">
            Noch kein Tabellenverlauf vorhanden.
          </div>
        ) : (
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={rankHistory}
                margin={{ top: 12, right: 12, bottom: 4, left: -12 }}
              >
                <CartesianGrid stroke={pal.grid} strokeDasharray="3 3" />
                <XAxis
                  dataKey="matchDay"
                  tick={{ fontSize: 10, fill: pal.text }}
                  tickFormatter={(v) => `ST ${v}`}
                />
                <YAxis
                  reversed
                  allowDecimals={false}
                  domain={[1, 'dataMax']}
                  tick={{ fontSize: 10, fill: pal.text }}
                />
                <Tooltip
                  {...getRechartsTooltipProps(pal, isDark, 'line')}
                  labelFormatter={(v) => `Spieltag ${v}`}
                  formatter={(val) => [`Platz ${val}`, 'Tabelle']}
                />
                <Line
                  type="monotone"
                  dataKey="rank"
                  name="Platz"
                  stroke={pal.primary}
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: pal.primary }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Chart 5: Offense vs. Defense pro Spiel */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
        <div className="mb-3">
          <h3 className="text-sm font-bold text-foreground">
            Offense vs. Defense
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Erzielte und kassierte Punkte pro Spiel
          </p>
        </div>

        {margins.length === 0 ? (
          <div className="flex h-[240px] items-center justify-center text-xs text-muted-foreground">
            Noch keine beendeten Saisonspiele vorhanden.
          </div>
        ) : (
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={margins}
                margin={{ top: 12, right: 12, bottom: 4, left: -12 }}
              >
                <CartesianGrid stroke={pal.grid} strokeDasharray="3 3" />
                <XAxis
                  dataKey="matchDay"
                  tick={{ fontSize: 10, fill: pal.text }}
                  tickFormatter={(v) => `ST ${v}`}
                />
                <YAxis
                  domain={['dataMin - 5', 'dataMax + 5']}
                  tick={{ fontSize: 10, fill: pal.text }}
                />
                <Tooltip
                  {...getRechartsTooltipProps(pal, isDark, 'line')}
                  labelFormatter={(v) => `Spieltag ${v}`}
                />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Line
                  type="monotone"
                  dataKey="ptsFor"
                  name="Erzielt"
                  stroke={pal.primary}
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="ptsAgainst"
                  name="Kassiert"
                  stroke={pal.secondary}
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Chart 6: Wurfprofil Donut + KPIs */}
      <section
        className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs"
        data-testid="team-shooting-profile"
      >
        <div className="mb-3">
          <h3 className="text-sm font-bold text-foreground">Wurfprofil</h3>
          <p className="text-[11px] text-muted-foreground">
            Herkunft der Punkte: 2er, 3er und Freiwürfe
          </p>
        </div>

        {!shootingStats || shootingProfile.every((d) => d.value === 0) ? (
          <div className="flex h-[240px] items-center justify-center text-xs text-muted-foreground">
            Noch keine Wurfstatistiken vorhanden.
          </div>
        ) : (
          <>
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip {...getRechartsTooltipProps(pal, isDark, 'pie')} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Pie
                    data={shootingProfile}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="55%"
                    outerRadius="80%"
                    paddingAngle={2}
                    stroke="none"
                  >
                    {shootingProfile.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-2 grid grid-cols-4 gap-2 text-center font-mono text-[11px]">
              <div className="rounded-lg border border-border/60 bg-background/70 px-1 py-1.5">
                <div className="font-bold text-foreground">
                  {shootingStats.ftPct.toFixed(1)}%
                </div>
                <div className="text-[10px] text-muted-foreground">FW%</div>
              </div>

              <div className="rounded-lg border border-border/60 bg-background/70 px-1 py-1.5">
                <div className="font-bold text-foreground">
                  {(shootingStats.threeMade / Math.max(1, shootingStats.games)).toFixed(1)}
                </div>
                <div className="text-[10px] text-muted-foreground">3er/Sp</div>
              </div>

              <div className="rounded-lg border border-border/60 bg-background/70 px-1 py-1.5">
                <div className="font-bold text-foreground">
                  {(shootingStats.twoMade / Math.max(1, shootingStats.games)).toFixed(1)}
                </div>
                <div className="text-[10px] text-muted-foreground">2er/Sp</div>
              </div>

              <div className="rounded-lg border border-border/60 bg-background/70 px-1 py-1.5">
                <div className="font-bold text-foreground">
                  {shootingStats.foulsPg.toFixed(1)}
                </div>
                <div className="text-[10px] text-muted-foreground">Fouls/Sp</div>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export interface RosterScoringShareChartProps {
  players: PlayerSeasonStatsRow[];
  anonymousSummary: PlayerSeasonStatsRow | null;
  onSelectPlayer?: (personId: number) => void;
}

interface RosterBarDatum {
  personId: number;
  label: string;
  name: string;
  pts: number;
  ppg: number;
  games: number;
  sharePct: number;
  isAnonymous: boolean;
}

interface RosterTickProps {
  x?: number;
  y?: number;
  payload?: { value?: string };
  anonymousLabels: Set<string>;
  textStrong: string;
  textMuted: string;
}

function RosterAxisTick({
  x = 0,
  y = 0,
  payload,
  anonymousLabels,
  textStrong,
  textMuted,
}: RosterTickProps) {
  const label = payload?.value ?? '';
  const isAnon = anonymousLabels.has(label);

  return (
    <text
      x={x - 6}
      y={y}
      dy={3.5}
      textAnchor="end"
      fontSize={10}
      fontStyle={isAnon ? 'italic' : 'normal'}
      fill={isAnon ? textMuted : textStrong}
    >
      {label}
    </text>
  );
}

export function RosterScoringShareChart({
  players,
  anonymousSummary,
  onSelectPlayer,
}: RosterScoringShareChartProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const pal = getLeagueChartPalette(isDark);

  const chartRows: RosterBarDatum[] = React.useMemo(() => {
    const combined: PlayerSeasonStatsRow[] = [...players];

    if (anonymousSummary) {
      combined.push(anonymousSummary);
    }

    const totalPts = combined.reduce((sum, p) => sum + Math.max(0, p.pts), 0);

    return combined.map((p) => {
      const isAnon = p.isAnonymous === true || p.personId <= 0;
      const prefix = p.jerseyNo && !isAnon ? `#${p.jerseyNo} ` : '';
      const rawLabel = `${prefix}${p.name}`;

      const label =
        rawLabel.length > 20 ? `${rawLabel.slice(0, 19)}…` : rawLabel;

      const sharePct =
        totalPts > 0
          ? Number(((Math.max(0, p.pts) / totalPts) * 100).toFixed(1))
          : 0;

      return {
        personId: p.personId,
        label,
        name: p.name,
        pts: p.pts,
        ppg: p.ppg,
        games: p.games,
        sharePct,
        isAnonymous: isAnon,
      };
    });
  }, [players, anonymousSummary]);

  const anonymousLabels = React.useMemo(() => {
    const set = new Set<string>();

    for (const row of chartRows) {
      if (row.isAnonymous) {
        set.add(row.label);
      }
    }

    return set;
  }, [chartRows]);

  if (chartRows.length === 0) {
    return null;
  }

  const chartHeight = Math.max(200, chartRows.length * 28 + 36);

  return (
    <section
      className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs"
      data-testid="team-roster-scoring-chart"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-foreground">
            Kader-Scoring-Anteile
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Saisonpunkte & Team-Anteil (%) aller eingesetzten Spieler inkl.
            0-Punkte-Einsätze
          </p>
        </div>

        <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
          {chartRows.length} Einträge
        </span>
      </div>

      <div style={{ height: chartHeight }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartRows}
            layout="vertical"
            margin={{ top: 4, right: 20, bottom: 4, left: 8 }}
          >
            <CartesianGrid stroke={pal.grid} horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 10, fill: pal.text }} />
            <YAxis
              type="category"
              dataKey="label"
              width={136}
              tick={
                <RosterAxisTick
                  anonymousLabels={anonymousLabels}
                  textStrong={pal.textStrong}
                  textMuted={pal.text}
                />
              }
            />
            <Tooltip
              {...getRechartsTooltipProps(pal, isDark, 'bar')}
              formatter={(val, _, item) => {
                // SAFETY: Recharts Bar item payload matches RosterBarDatum
                const row = item.payload as RosterBarDatum;

                return [
                  `${val} PTS (${row.sharePct}% · ${row.ppg.toFixed(1)} PPG · ${row.games} Sp.)`,
                  row.name,
                ];
              }}
            />
            <Bar
              dataKey="pts"
              radius={[0, 6, 6, 0]}
              className="cursor-pointer"
              onClick={(barData) => {
                // SAFETY: Recharts Bar click payload contains RosterBarDatum fields
                const clicked = barData as {
                  personId?: number;
                  isAnonymous?: boolean;
                };

                if (
                  onSelectPlayer &&
                  !clicked.isAnonymous &&
                  clicked.personId != null &&
                  clicked.personId > 0
                ) {
                  onSelectPlayer(clicked.personId);
                }
              }}
            >
              {chartRows.map((row, idx) => {
                const fill = row.isAnonymous
                  ? isDark
                    ? '#475569'
                    : '#94a3b8'
                  : row.pts === 0
                    ? isDark
                      ? '#334155'
                      : '#cbd5e1'
                    : idx === 0
                      ? pal.primary
                      : pal.accent1;

                return (
                  <Cell
                    key={`${row.personId}-${row.label}`}
                    fill={fill}
                    fillOpacity={row.isAnonymous ? 0.65 : 0.92}
                  />
                );
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
