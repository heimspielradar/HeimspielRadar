import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import type {
  LeagueAverages,
  RankHistoryEntry,
  StandingsRow,
  TeamShootingStats,
} from '@heimspielradar/shared-types';
import { useTheme } from '@/hooks';
import {
  getLeagueChartPalette,
  getRechartsTooltipProps,
  getTeamColor,
} from './chart-theme';

export interface LeagueChartsProps {
  overallStandings: StandingsRow[];
  homeStandings: StandingsRow[];
  awayStandings: StandingsRow[];
  averages: LeagueAverages;
  rankHistory: RankHistoryEntry[];
  teamStats: TeamShootingStats[];
}

interface QuadrantDatum {
  key: string;
  name: string;
  shortName: string;
  ppg: number;
  oppg: number;
  wins: number;
  losses: number;
  color: string;
}

interface RankTrajectoryRow {
  day: string;
  [teamKey: string]: string | number;
}

interface ChartCardProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

function ChartCard({ title, subtitle, children }: ChartCardProps) {
  return (
    <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
      <div className="mb-3">
        <h3 className="text-sm font-bold text-foreground">{title}</h3>
        <p className="text-[11px] text-muted-foreground">{subtitle}</p>
      </div>

      {children}
    </section>
  );
}

export function LeagueCharts({
  overallStandings,
  homeStandings,
  awayStandings,
  averages,
  rankHistory,
  teamStats,
}: LeagueChartsProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const pal = getLeagueChartPalette(isDark);

  // 1. Offense vs Defense Quadrant data
  const quadrantData = React.useMemo<QuadrantDatum[]>(() => {
    const items: QuadrantDatum[] = [];

    for (let i = 0; i < overallStandings.length; i++) {
      const r = overallStandings[i];

      if (r.games <= 0) {
        continue;
      }

      items.push({
        key: String(r.teamId ?? r.teamDbbId),
        name: r.teamName,
        shortName: r.shortName ?? r.teamName.slice(0, 8),
        ppg: Number(r.ppg.toFixed(1)),
        oppg: Number(r.oppg.toFixed(1)),
        wins: r.wins,
        losses: r.losses,
        color: getTeamColor(i),
      });
    }

    return items;
  }, [overallStandings]);

  const quadrantDomains = React.useMemo<{
    xDomain: [number, number];
    yDomain: [number, number];
  }>(() => {
    if (quadrantData.length === 0) {
      return {
        xDomain: [40, 100],
        yDomain: [40, 100],
      };
    }

    let minX = quadrantData[0].ppg;
    let maxX = quadrantData[0].ppg;
    let minY = quadrantData[0].oppg;
    let maxY = quadrantData[0].oppg;

    for (const d of quadrantData) {
      if (d.ppg < minX) {
        minX = d.ppg;
      }

      if (d.ppg > maxX) {
        maxX = d.ppg;
      }

      if (d.oppg < minY) {
        minY = d.oppg;
      }

      if (d.oppg > maxY) {
        maxY = d.oppg;
      }
    }

    return {
      xDomain: [Math.max(0, Math.floor(minX - 6)), Math.ceil(maxX + 6)],
      yDomain: [Math.max(0, Math.floor(minY - 6)), Math.ceil(maxY + 6)],
    };
  }, [quadrantData]);

  // 2. Tabellenplatz-Verlauf (top 6 teams)
  const topHistoryTeams = React.useMemo(() => {
    return rankHistory.slice(0, 6);
  }, [rankHistory]);

  const rankTrajectoryRows = React.useMemo(() => {
    const matchDaySet = new Set<number>();

    for (const team of topHistoryTeams) {
      for (const pt of team.ranks) {
        matchDaySet.add(pt.matchDay);
      }
    }

    const sortedDays = Array.from(matchDaySet).sort((a, b) => a - b);
    const rows: RankTrajectoryRow[] = [];

    for (const md of sortedDays) {
      const row: RankTrajectoryRow = { day: `ST ${md}` };

      for (const team of topHistoryTeams) {
        const found = team.ranks.find((r) => r.matchDay === md);

        if (found) {
          row[team.shortName] = found.rank;
        }
      }

      rows.push(row);
    }

    return rows;
  }, [topHistoryTeams]);

  const maxRankDomain = React.useMemo(() => {
    let maxRank = Math.max(6, topHistoryTeams.length);

    for (const team of topHistoryTeams) {
      for (const pt of team.ranks) {
        if (pt.rank > maxRank) {
          maxRank = pt.rank;
        }
      }
    }

    return Math.min(maxRank + 1, Math.max(overallStandings.length, maxRank));
  }, [topHistoryTeams, overallStandings.length]);

  // 3. Liga Scoring-Mix (2er / 3er / Freiwürfe)
  const scoringMixRows = React.useMemo(() => {
    const rows: Array<{
      team: string;
      fullName: string;
      p2: number;
      p3: number;
      pFt: number;
    }> = [];

    for (const t of teamStats.slice(0, 8)) {
      const pts2 = t.twoMade * 2;
      const pts3 = t.threeMade * 3;
      const ptsFt = t.ftMade;
      const sum = pts2 + pts3 + ptsFt;

      if (sum <= 0) {
        continue;
      }

      const p2 = Math.round((pts2 / sum) * 100);
      const p3 = Math.round((pts3 / sum) * 100);
      const pFt = Math.max(0, 100 - p2 - p3);

      rows.push({
        team: t.shortName || t.teamName.slice(0, 7),
        fullName: t.teamName,
        p2,
        p3,
        pFt,
      });
    }

    return rows;
  }, [teamStats]);

  // 4. Heim- vs. Auswärts-Korbdifferenz (avg diff per game)
  const homeAwayRows = React.useMemo(() => {
    const homeMap = new Map<string, StandingsRow>();
    const awayMap = new Map<string, StandingsRow>();

    for (const r of homeStandings) {
      homeMap.set(String(r.teamId ?? r.teamDbbId), r);
    }

    for (const r of awayStandings) {
      awayMap.set(String(r.teamId ?? r.teamDbbId), r);
    }

    const rows: Array<{
      team: string;
      homeDiff: number;
      awayDiff: number;
    }> = [];

    for (const r of overallStandings.slice(0, 8)) {
      const key = String(r.teamId ?? r.teamDbbId);
      const h = homeMap.get(key);
      const a = awayMap.get(key);

      const homeDiff =
        h && h.games > 0 ? Number((h.diff / h.games).toFixed(1)) : 0;

      const awayDiff =
        a && a.games > 0 ? Number((a.diff / a.games).toFixed(1)) : 0;

      rows.push({
        team: r.shortName ?? r.teamName.slice(0, 7),
        homeDiff,
        awayDiff,
      });
    }

    return rows;
  }, [overallStandings, homeStandings, awayStandings]);

  return (
    <div
      className="grid grid-cols-1 gap-4 lg:grid-cols-2"
      data-testid="league-charts-grid"
    >
      {/* Chart 1: Offense vs Defense Quadrant */}
      <ChartCard
        title="Offense vs. Defense Quadrant"
        subtitle="Oben rechts = hohe Offense (PPG) & starke Defense (wenig OPPG)"
      >
        {quadrantData.length === 0 ? (
          <div className="flex h-[250px] items-center justify-center text-xs text-muted-foreground">
            Noch keine abgeschlossenen Spiele für die Auswertung vorhanden.
          </div>
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 16, right: 16, bottom: 20, left: 0 }}>
                <CartesianGrid stroke={pal.grid} strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="ppg"
                  name="Offense"
                  domain={quadrantDomains.xDomain}
                  tick={{ fontSize: 10, fill: pal.text }}
                  unit=" P"
                />
                <YAxis
                  type="number"
                  dataKey="oppg"
                  name="Defense"
                  domain={quadrantDomains.yDomain}
                  reversed
                  tick={{ fontSize: 10, fill: pal.text }}
                />
                <ZAxis type="number" dataKey="wins" range={[60, 190]} />
                <ReferenceLine
                  x={averages.ppg}
                  stroke={pal.text}
                  strokeDasharray="4 4"
                  strokeOpacity={0.5}
                />
                <ReferenceLine
                  y={averages.oppg}
                  stroke={pal.text}
                  strokeDasharray="4 4"
                  strokeOpacity={0.5}
                />
                <Tooltip
                  {...getRechartsTooltipProps(pal, isDark, 'scatter')}
                  formatter={(val, name) => [
                    `${val}`,
                    name === 'Offense' ? 'PPG (Offense)' : 'OPPG (Defense)',
                  ]}
                  labelFormatter={(_, payload) => {
                    // SAFETY: Recharts tooltip payload entry contains the QuadrantDatum row
                    const row = payload?.[0]?.payload as
                      | QuadrantDatum
                      | undefined;

                    return row
                      ? `${row.name} (${row.wins}-${row.losses})`
                      : '';
                  }}
                />
                <Scatter data={quadrantData}>
                  {quadrantData.map((t) => (
                    <Cell key={t.key} fill={t.color} />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartCard>

      {/* Chart 2: Tabellenplatz-Verlauf */}
      <ChartCard
        title="Tabellenplatz-Verlauf"
        subtitle="Entwicklung der Top-Teams über die bisherigen Spieltage"
      >
        {rankTrajectoryRows.length === 0 || topHistoryTeams.length === 0 ? (
          <div className="flex h-[250px] items-center justify-center text-xs text-muted-foreground">
            Tabellenverlauf verfügbar, sobald mehrere Spieltage gespielt wurden.
          </div>
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={rankTrajectoryRows}
                margin={{ top: 10, right: 12, bottom: 4, left: -16 }}
              >
                <CartesianGrid stroke={pal.grid} strokeDasharray="3 3" />
                <XAxis dataKey="day" tick={{ fontSize: 10, fill: pal.text }} />
                <YAxis
                  reversed
                  allowDecimals={false}
                  domain={[1, maxRankDomain]}
                  tick={{ fontSize: 10, fill: pal.text }}
                />
                <Tooltip {...getRechartsTooltipProps(pal, isDark, 'line')} />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                {topHistoryTeams.map((t, idx) => (
                  <Line
                    key={t.teamId}
                    type="monotone"
                    dataKey={t.shortName}
                    stroke={getTeamColor(idx)}
                    strokeWidth={idx === 0 ? 2.8 : 1.8}
                    dot={{ r: idx === 0 ? 3.5 : 2 }}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartCard>

      {/* Chart 3: Liga Scoring-Mix (2er / 3er / Freiwürfe) */}
      <ChartCard
        title="Liga Scoring-Mix (2er / 3er / Freiwürfe)"
        subtitle="Prozentuale Verteilung der erzielten Punkte nach Wurfart"
      >
        {scoringMixRows.length === 0 ? (
          <div className="flex h-[250px] flex-col items-center justify-center px-4 text-center text-xs text-muted-foreground">
            <p className="font-medium text-foreground/80">
              Keine digitalen Spielberichtsbögen für diese Liga verfügbar
            </p>
            <p className="mt-1 text-[11px]">
              Sobald Boxscore-Wurfdaten (2er, 3er, Freiwürfe) vorliegen, erscheint
              hier die Scoring-Verteilung.
            </p>
          </div>
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={scoringMixRows}
                layout="vertical"
                margin={{ top: 4, right: 12, bottom: 4, left: 4 }}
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
                  dataKey="team"
                  width={54}
                  tick={{ fontSize: 10, fill: pal.textStrong }}
                />
                <Tooltip
                  {...getRechartsTooltipProps(pal, isDark, 'bar')}
                  formatter={(val) => `${val}%`}
                />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Bar
                  dataKey="p2"
                  name="2er-Punkte"
                  stackId="mix"
                  fill={pal.accent1}
                />
                <Bar
                  dataKey="p3"
                  name="3er-Punkte"
                  stackId="mix"
                  fill={pal.accent2}
                />
                <Bar
                  dataKey="pFt"
                  name="Freiwürfe"
                  stackId="mix"
                  fill={pal.accent3}
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartCard>

      {/* Chart 4: Heim- vs. Auswärts-Korbdifferenz */}
      <ChartCard
        title="Heim- vs. Auswärts-Korbdifferenz"
        subtitle="Durchschnittliche Punktedifferenz pro Spiel (Heim vs. Gast)"
      >
        {homeAwayRows.length === 0 ? (
          <div className="flex h-[250px] items-center justify-center text-xs text-muted-foreground">
            Noch keine Heim-/Auswärtsdaten vorhanden.
          </div>
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={homeAwayRows}
                margin={{ top: 10, right: 8, bottom: 4, left: -12 }}
              >
                <CartesianGrid stroke={pal.grid} strokeDasharray="3 3" />
                <XAxis dataKey="team" tick={{ fontSize: 10, fill: pal.text }} />
                <YAxis tick={{ fontSize: 10, fill: pal.text }} />
                <ReferenceLine y={0} stroke={pal.text} strokeOpacity={0.5} />
                <Tooltip {...getRechartsTooltipProps(pal, isDark, 'bar')} />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Bar
                  dataKey="homeDiff"
                  name="Heim Ø-Diff"
                  fill={pal.positive}
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="awayDiff"
                  name="Auswärts Ø-Diff"
                  fill={pal.accent2}
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartCard>
    </div>
  );
}
