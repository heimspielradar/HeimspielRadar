import * as React from 'react';
import {
  Activity,
  Award,
  BarChart3,
  ChevronRight,
  Info,
  Loader2,
  Table2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  Match,
  MatchBoxscorePlayerRow,
  MatchStatsResponse,
} from '@heimspielradar/shared-types';
import {
  getLeagueChartPalette,
  getRechartsTooltipProps,
} from '@/components/leagues/chart-theme';
import { Badge } from '@/components/ui/badge';
import { useTheme } from '@/hooks';

export interface MatchStatsSectionProps {
  match: Match;
  stats: MatchStatsResponse | null;
  isLoading: boolean;
  isFallback?: boolean;
  onSelectPlayer: (personId: number) => void;
}

interface NormalizedComparisonRow {
  key: string;
  label: string;
  homePct: number;
  guestPct: number;
  homeRaw: string;
  guestRaw: string;
  homeVal: number;
  guestVal: number;
  lowerIsBetter: boolean;
}

interface TopPerformerChartRow {
  key: string;
  personId: number;
  name: string;
  shortLabel: string;
  isHome: boolean;
  isAnonymous: boolean;
  pts: number;
  eff: number;
  twoMade: number;
  threeMade: number;
  ftMade: number;
  ftAtt: number;
}

function sumBoxscoreRows(rows: MatchBoxscorePlayerRow[]) {
  const pts = rows.reduce((sum, r) => sum + r.pts, 0);
  const twoMade = rows.reduce((sum, r) => sum + r.twoMade, 0);
  const threeMade = rows.reduce((sum, r) => sum + r.threeMade, 0);
  const ftMade = rows.reduce((sum, r) => sum + r.ftMade, 0);
  const ftAtt = rows.reduce((sum, r) => sum + r.ftAtt, 0);
  const fouls = rows.reduce((sum, r) => sum + r.fouls, 0);
  const eff = rows.reduce((sum, r) => sum + r.eff, 0);
  const rebTotal = rows.reduce((sum, r) => sum + (r.rebTotal ?? 0), 0);
  const assists = rows.reduce((sum, r) => sum + (r.assists ?? 0), 0);
  const steals = rows.reduce((sum, r) => sum + (r.steals ?? 0), 0);

  return {
    pts,
    twoMade,
    threeMade,
    ftMade,
    ftAtt,
    fouls,
    eff,
    rebTotal,
    assists,
    steals,
  };
}

export function MatchStatsSection({
  match,
  stats,
  isLoading,
  isFallback = false,
  onSelectPlayer,
}: MatchStatsSectionProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const pal = getLeagueChartPalette(isDark);

  const [activeTeam, setActiveTeam] = React.useState<'home' | 'guest'>('home');

  const homeColor = pal.primary;
  const guestColor = pal.secondary;

  const homeShort =
    match.homeTeam.shortName?.trim() || match.homeTeam.name;

  const guestShort =
    match.guestTeam.shortName?.trim() || match.guestTeam.name;

  const visibleComparison = React.useMemo(() => {
    if (!stats) {
      return [];
    }

    return stats.teamComparison.filter(
      (row) => !row.fullScoutingOnly || stats.hasFullScouting,
    );
  }, [stats]);

  const normalizedComparison: NormalizedComparisonRow[] = React.useMemo(() => {
    return visibleComparison.map((row) => {
      const sum = Math.abs(row.home) + Math.abs(row.guest);

      const homeShare =
        sum > 0 ? Math.round((Math.max(0, row.home) / sum) * 100) : 0;

      const guestShare =
        sum > 0 ? Math.round((Math.max(0, row.guest) / sum) * 100) : 0;

      const suffix = row.unit ?? '';

      return {
        key: row.key,
        label: row.label,
        homePct: -homeShare,
        guestPct: guestShare,
        homeRaw: `${row.home}${suffix}`,
        guestRaw: `${row.guest}${suffix}`,
        homeVal: row.home,
        guestVal: row.guest,
        lowerIsBetter: Boolean(row.lowerIsBetter),
      };
    });
  }, [visibleComparison]);

  const sortedTopPerformers: TopPerformerChartRow[] = React.useMemo(() => {
    if (!stats || stats.topPerformers.length === 0) {
      return [];
    }

    return [...stats.topPerformers]
      .sort((a, b) => (b.pts !== a.pts ? b.pts - a.pts : b.eff - a.eff))
      .slice(0, 6)
      .map((p, idx) => {
        const displayName = p.isAnonymous ? 'Anonymer Spieler' : p.name;

        const shortLabel =
          displayName.length > 18
            ? `${displayName.slice(0, 17)}…`
            : displayName;

        return {
          key: `${p.isHome ? 'h' : 'g'}-${p.personId}-${idx}`,
          personId: p.personId,
          name: displayName,
          shortLabel,
          isHome: p.isHome,
          isAnonymous: p.isAnonymous || p.personId <= 0,
          pts: p.pts,
          eff: p.eff,
          twoMade: p.twoMade,
          threeMade: p.threeMade,
          ftMade: p.ftMade,
          ftAtt: p.ftAtt,
        };
      });
  }, [stats]);

  const homeTotals = React.useMemo(
    () => sumBoxscoreRows(stats?.homeBoxscore ?? []),
    [stats?.homeBoxscore],
  );

  const guestTotals = React.useMemo(
    () => sumBoxscoreRows(stats?.guestBoxscore ?? []),
    [stats?.guestBoxscore],
  );

  const activeRows =
    activeTeam === 'home'
      ? (stats?.homeBoxscore ?? [])
      : (stats?.guestBoxscore ?? []);

  const activeTotals = activeTeam === 'home' ? homeTotals : guestTotals;

  if (isLoading) {
    return (
      <section
        id="boxscore"
        data-testid="match-stats-section"
        className="w-full rounded-2xl border border-border/70 bg-card p-6 shadow-xs"
      >
        <div className="flex flex-col items-center justify-center gap-2.5 py-10 text-xs text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <span>Lade Spielstatistiken &amp; Boxscore...</span>
        </div>
      </section>
    );
  }

  if (!stats || (!stats.hasBoxscore && stats.quarters.length === 0)) {
    return (
      <section
        id="boxscore"
        data-testid="match-stats-section"
        className="w-full rounded-2xl border border-border/70 bg-card/80 p-5 shadow-xs"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-muted/60 text-muted-foreground">
            <Info className="h-4 w-4" />
          </div>

          <div className="space-y-1">
            <h2 className="text-sm font-bold text-foreground">
              Noch kein digitaler Boxscore verfügbar
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Für dieses Spiel liegen aktuell noch keine digitalen Viertelstände
              oder Spielerstatistiken aus dem DBB-Scouting vor. Sobald das
              Spielprotokoll erfasst wurde, erscheinen hier automatisch
              Führungsverlauf, Team-Vergleich und Boxscore.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const hasBoxscoreTables =
    stats.hasBoxscore &&
    (stats.homeBoxscore.length > 0 || stats.guestBoxscore.length > 0);

  return (
    <section
      id="boxscore"
      data-testid="match-stats-section"
      className="w-full space-y-4"
    >
      {/* Section Heading & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-primary" />
          <h2 className="text-base font-extrabold tracking-tight text-foreground">
            Spielanalyse &amp; Boxscore
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-card px-2.5 py-0.5 text-foreground">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: homeColor }}
            />
            {homeShort}
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-card px-2.5 py-0.5 text-foreground">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: guestColor }}
            />
            {guestShort}
          </span>
        </div>
      </div>

      {isFallback && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-[11px] text-amber-800 dark:text-amber-300">
          Offline- / Demo-Ansicht aktiv – es werden Beispiel-Statistiken für
          dieses Spiel angezeigt.
        </div>
      )}

      {/* 1. Viertel-Scoring & Führungsverlauf (Lead Worm) */}
      {stats.quarters.length > 0 && (
        <div
          className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-4"
          data-testid="match-quarter-chart"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                <Activity className="h-4 w-4 text-primary" />
                <span>Viertel-Scoring &amp; Führungsverlauf</span>
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Punkte pro Viertel &amp; kumulierter Vorsprung („Lead Worm“)
              </p>
            </div>

            <Badge variant="outline" className="font-mono text-[10px]">
              {stats.quarters.length === 4
                ? '4 Viertel'
                : `${stats.quarters.length} Abschnitte`}
            </Badge>
          </div>

          {/* Quarter Score Strip */}
          <div
            className={`grid gap-2 ${
              stats.quarters.length <= 4
                ? 'grid-cols-2 sm:grid-cols-4'
                : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
            }`}
          >
            {stats.quarters.map((q) => {
              const homeWonQ = q.homePts > q.guestPts;
              const guestWonQ = q.guestPts > q.homePts;

              return (
                <div
                  key={q.label}
                  className="rounded-xl border border-border/60 bg-background/70 px-3 py-2 text-center"
                >
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {q.label}
                  </div>

                  <div className="mt-1 font-mono text-sm font-extrabold">
                    <span
                      style={{
                        color: homeWonQ ? homeColor : pal.textStrong,
                      }}
                    >
                      {q.homePts}
                    </span>
                    <span className="mx-1 text-muted-foreground">:</span>
                    <span
                      style={{
                        color: guestWonQ ? guestColor : pal.textStrong,
                      }}
                    >
                      {q.guestPts}
                    </span>
                  </div>

                  <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                    Stand {q.homeCum}:{q.guestCum}
                  </div>
                </div>
              );
            })}
          </div>

          {/* ComposedChart: Quarter Bars + Lead Worm Line */}
          <div className="h-[235px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={stats.quarters}
                margin={{ top: 10, right: 8, bottom: 4, left: -12 }}
              >
                <CartesianGrid stroke={pal.grid} strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: pal.textStrong }}
                />
                <YAxis
                  yAxisId="pts"
                  tick={{ fontSize: 10, fill: pal.text }}
                />
                <YAxis
                  yAxisId="lead"
                  orientation="right"
                  tick={{ fontSize: 10, fill: pal.text }}
                />
                <ReferenceLine
                  yAxisId="lead"
                  y={0}
                  stroke={pal.text}
                  strokeDasharray="3 3"
                  strokeOpacity={0.55}
                />
                <Tooltip
                  {...getRechartsTooltipProps(pal, isDark, 'bar')}
                  formatter={(value, name) => {
                    if (String(name).startsWith('Führung')) {
                      const num = Number(value);

                      return [
                        num > 0 ? `+${num} Pkt` : `${num} Pkt`,
                        String(name),
                      ];
                    }

                    return [`${value} Pkt`, String(name)];
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar
                  yAxisId="pts"
                  dataKey="homePts"
                  name={homeShort}
                  fill={homeColor}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  yAxisId="pts"
                  dataKey="guestPts"
                  name={guestShort}
                  fill={guestColor}
                  radius={[4, 4, 0, 0]}
                />
                <Line
                  yAxisId="lead"
                  type="monotone"
                  dataKey="leadDiff"
                  name={`Führung (${homeShort})`}
                  stroke={pal.textStrong}
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: pal.textStrong }}
                  activeDot={{ r: 6, fill: homeColor }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* 2 & 3: Team-Stat-Vergleich (Butterfly) + Top-Performer */}
      {(normalizedComparison.length > 0 || sortedTopPerformers.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Team-Stat-Vergleich (Butterfly / Tornado) */}
          {normalizedComparison.length > 0 && (
            <div
              className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-4"
              data-testid="match-team-comparison"
            >
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Team-Stat-Vergleich
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Direkter Vergleich ({homeShort} vs. {guestShort})
                </p>
              </div>

              {/* Recharts Butterfly BarChart */}
              <div
                style={{
                  height: Math.max(195, normalizedComparison.length * 30),
                }}
                className="w-full"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={normalizedComparison}
                    layout="vertical"
                    stackOffset="sign"
                    margin={{ top: 4, right: 12, bottom: 4, left: 4 }}
                  >
                    <CartesianGrid stroke={pal.grid} horizontal={false} />
                    <XAxis type="number" domain={[-100, 100]} hide />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={78}
                      tick={{ fontSize: 10, fill: pal.textStrong }}
                    />
                    <ReferenceLine
                      x={0}
                      stroke={pal.text}
                      strokeOpacity={0.5}
                    />
                    <Tooltip
                      {...getRechartsTooltipProps(pal, isDark, 'bar')}
                      formatter={(_, name, item) => {
                        // SAFETY: Recharts Bar item payload matches NormalizedComparisonRow
                        const row = item.payload as NormalizedComparisonRow;

                        return [
                          name === homeShort ? row.homeRaw : row.guestRaw,
                          String(name),
                        ];
                      }}
                    />
                    <Bar
                      dataKey="homePct"
                      name={homeShort}
                      stackId="bf"
                      fill={homeColor}
                      radius={[4, 0, 0, 4]}
                    />
                    <Bar
                      dataKey="guestPct"
                      name={guestShort}
                      stackId="bf"
                      fill={guestColor}
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Crisp Metric Value Rows */}
              <div className="space-y-1.5 border-t border-border/50 pt-3">
                {normalizedComparison.map((row) => {
                  const homeBetter = row.lowerIsBetter
                    ? row.homeVal <= row.guestVal
                    : row.homeVal >= row.guestVal;

                  const guestBetter = row.lowerIsBetter
                    ? row.guestVal <= row.homeVal
                    : row.guestVal >= row.homeVal;

                  return (
                    <div
                      key={row.key}
                      className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-lg bg-background/60 px-2.5 py-1 text-xs"
                    >
                      <span
                        className={`font-mono ${
                          homeBetter
                            ? 'font-bold text-emerald-600 dark:text-emerald-400'
                            : 'text-muted-foreground'
                        }`}
                      >
                        {row.homeRaw}
                      </span>

                      <span className="text-[11px] font-semibold text-muted-foreground">
                        {row.label}
                      </span>

                      <span
                        className={`text-right font-mono ${
                          guestBetter
                            ? 'font-bold text-orange-600 dark:text-orange-400'
                            : 'text-muted-foreground'
                        }`}
                      >
                        {row.guestRaw}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Top-Performer & Boxscore-Impact */}
          {sortedTopPerformers.length > 0 && (
            <div
              className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-3"
              data-testid="match-top-performers"
            >
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <Award className="h-4 w-4 text-primary" />
                  <span>Top-Performer &amp; Boxscore-Impact</span>
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Top-Scorer beider Teams – Klick auf einen Spieler öffnet das
                  Profil
                </p>
              </div>

              <div className="h-[225px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={sortedTopPerformers}
                    layout="vertical"
                    margin={{ top: 4, right: 18, bottom: 4, left: 4 }}
                  >
                    <CartesianGrid stroke={pal.grid} horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 10, fill: pal.text }}
                    />
                    <YAxis
                      type="category"
                      dataKey="shortLabel"
                      width={112}
                      tick={{ fontSize: 10, fill: pal.textStrong }}
                    />
                    <Tooltip
                      {...getRechartsTooltipProps(pal, isDark, 'bar')}
                      formatter={(value, _, item) => {
                        // SAFETY: Recharts Bar item payload matches TopPerformerChartRow
                        const row = item.payload as TopPerformerChartRow;

                        return [
                          `${value} PTS (EFF ${row.eff} · 2er: ${row.twoMade}, 3er: ${row.threeMade}, FW: ${row.ftMade}/${row.ftAtt})`,
                          row.isHome ? homeShort : guestShort,
                        ];
                      }}
                    />
                    <Bar dataKey="pts" name="Punkte" radius={[0, 5, 5, 0]}>
                      {sortedTopPerformers.map((p) => (
                        <Cell
                          key={p.key}
                          fill={p.isHome ? homeColor : guestColor}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Quick clickable chips */}
              <div className="flex flex-wrap gap-1.5 border-t border-border/50 pt-3">
                {sortedTopPerformers.map((p) => {
                  const dotColor = p.isHome ? homeColor : guestColor;

                  if (p.isAnonymous) {
                    return (
                      <span
                        key={p.key}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border/50 bg-muted/40 px-2 py-1 text-[11px] italic text-muted-foreground"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                        <span>Anonymer Spieler</span>
                        <span className="font-mono not-italic font-bold text-foreground">
                          {p.pts} P
                        </span>
                      </span>
                    );
                  }

                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => onSelectPlayer(p.personId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-background/80 px-2 py-1 text-[11px] transition hover:border-primary/50 hover:bg-primary/5 cursor-pointer"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: dotColor }}
                      />
                      <span className="font-semibold text-foreground">
                        {p.name}
                      </span>
                      <span className="font-mono font-bold text-primary">
                        {p.pts} P
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        · EFF {p.eff}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. Klassische Boxscore-Tabellen */}
      {hasBoxscoreTables && (
        <div
          className="rounded-2xl border border-border/70 bg-card shadow-xs overflow-hidden"
          data-testid="match-boxscore-table"
        >
          <div className="flex flex-col gap-3 border-b border-border/60 bg-muted/30 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <div className="flex items-center gap-2">
              <Table2 className="h-4 w-4 text-primary" />
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Spieler-Boxscore
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Klick auf einen Spieler öffnet das Saisonprofil
                </p>
              </div>
            </div>

            {/* Home / Guest Team Toggle */}
            <div
              role="tablist"
              aria-label="Team Boxscore Auswahl"
              className="grid grid-cols-2 gap-1 rounded-xl border border-border/70 bg-background p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTeam === 'home'}
                data-testid="boxscore-tab-home"
                onClick={() => setActiveTeam('home')}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeTeam === 'home'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/35'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span className="truncate max-w-[120px] sm:max-w-[160px]">
                  {match.homeTeam.name}
                </span>
                <span className="font-mono text-[11px] opacity-80">
                  ({homeTotals.pts})
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTeam === 'guest'}
                data-testid="boxscore-tab-guest"
                onClick={() => setActiveTeam('guest')}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeTeam === 'guest'
                    ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300 ring-1 ring-orange-500/35'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span className="truncate max-w-[120px] sm:max-w-[160px]">
                  {match.guestTeam.name}
                </span>
                <span className="font-mono text-[11px] opacity-80">
                  ({guestTotals.pts})
                </span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border/70 bg-muted/40 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 pl-3 pr-1.5 w-10">#</th>
                  <th className="py-2 pr-2">Spieler</th>
                  <th className="px-1.5 py-2 text-right">PTS</th>
                  <th className="px-1.5 py-2 text-right">2er</th>
                  <th className="px-1.5 py-2 text-right">3er</th>
                  <th className="px-1.5 py-2 text-right">FW</th>
                  <th className="px-1.5 py-2 text-right">PF</th>
                  <th className="px-1.5 py-2 text-right">EFF</th>

                  {stats.hasFullScouting && (
                    <>
                      <th className="px-1.5 py-2 text-right">REB</th>
                      <th className="px-1.5 py-2 text-right">AST</th>
                      <th className="px-1.5 py-2 text-right">STL</th>
                    </>
                  )}

                  <th className="w-6 py-2 pr-2" />
                </tr>
              </thead>

              <tbody className="divide-y divide-border/40">
                {activeRows.map((row, idx) => {
                  const isAnon = row.isAnonymous || row.personId <= 0;

                  const handleRowKeyDown = (e: React.KeyboardEvent) => {
                    if (!isAnon && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onSelectPlayer(row.personId);
                    }
                  };

                  return (
                    <tr
                      key={`${row.teamId}-${row.personId}-${idx}`}
                      onClick={
                        isAnon ? undefined : () => onSelectPlayer(row.personId)
                      }
                      onKeyDown={isAnon ? undefined : handleRowKeyDown}
                      tabIndex={isAnon ? undefined : 0}
                      role={isAnon ? undefined : 'button'}
                      data-testid={
                        isAnon
                          ? 'boxscore-row-anonymous'
                          : `boxscore-row-${row.personId}`
                      }
                      className={`group transition-colors ${
                        isAnon
                          ? 'bg-muted/15 text-muted-foreground'
                          : 'cursor-pointer hover:bg-muted/40 focus-visible:bg-muted/50 focus-visible:outline-none'
                      }`}
                    >
                      <td className="py-2 pl-3 pr-1.5 font-mono text-[11px] text-muted-foreground">
                        {row.jerseyNo ? `#${row.jerseyNo}` : '–'}
                      </td>

                      <td className="py-2 pr-2">
                        {isAnon ? (
                          <span className="italic text-muted-foreground">
                            Anonymer Spieler
                          </span>
                        ) : (
                          <span className="font-semibold text-foreground transition-colors group-hover:text-primary">
                            {row.name}
                          </span>
                        )}
                      </td>

                      <td className="px-1.5 py-2 text-right font-mono font-bold text-foreground">
                        {row.pts}
                      </td>

                      <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                        {row.twoMade}
                      </td>

                      <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                        {row.threeMade}
                      </td>

                      <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                        {row.ftMade}/{row.ftAtt}
                      </td>

                      <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                        {row.fouls}
                      </td>

                      <td className="px-1.5 py-2 text-right font-mono font-semibold text-foreground">
                        {row.eff}
                      </td>

                      {stats.hasFullScouting && (
                        <>
                          <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                            {row.rebTotal ?? '–'}
                          </td>
                          <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                            {row.assists ?? '–'}
                          </td>
                          <td className="px-1.5 py-2 text-right font-mono text-muted-foreground">
                            {row.steals ?? '–'}
                          </td>
                        </>
                      )}

                      <td className="py-2 pr-2 text-right">
                        {!isAnon && (
                          <ChevronRight className="ml-auto h-3.5 w-3.5 text-muted-foreground opacity-40 transition group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>

              <tfoot>
                <tr className="border-t border-border/70 bg-muted/40 font-mono text-xs font-bold text-foreground">
                  <td className="py-2 pl-3 pr-1.5" />
                  <td className="py-2 pr-2 font-sans text-[11px] uppercase tracking-wider text-muted-foreground">
                    Gesamt
                  </td>
                  <td className="px-1.5 py-2 text-right">{activeTotals.pts}</td>
                  <td className="px-1.5 py-2 text-right">
                    {activeTotals.twoMade}
                  </td>
                  <td className="px-1.5 py-2 text-right">
                    {activeTotals.threeMade}
                  </td>
                  <td className="px-1.5 py-2 text-right">
                    {activeTotals.ftMade}/{activeTotals.ftAtt}
                  </td>
                  <td className="px-1.5 py-2 text-right">
                    {activeTotals.fouls}
                  </td>
                  <td className="px-1.5 py-2 text-right">{activeTotals.eff}</td>

                  {stats.hasFullScouting && (
                    <>
                      <td className="px-1.5 py-2 text-right">
                        {activeTotals.rebTotal}
                      </td>
                      <td className="px-1.5 py-2 text-right">
                        {activeTotals.assists}
                      </td>
                      <td className="px-1.5 py-2 text-right">
                        {activeTotals.steals}
                      </td>
                    </>
                  )}

                  <td className="py-2 pr-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
