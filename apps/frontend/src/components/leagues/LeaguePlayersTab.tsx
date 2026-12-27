import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronRight,
  Clock,
  FileX2,
  Loader2,
  Search,
  ShieldCheck,
  Trophy,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  LeagueBoxscoreStatusResponse,
  PlayerSeasonStatsRow,
  PlayerSortMetric,
  StandingsRow,
} from '@heimspielradar/shared-types';
import { Badge } from '@/components/ui/badge';
import { useTheme } from '@/hooks';
import { useLeaguePlayers } from '@/lib/use-league-stats';
import {
  getLeagueChartPalette,
  getRechartsTooltipProps,
  getTeamColor,
} from './chart-theme';

export interface BoxscoreSyncBannerProps {
  boxscoreStatus: LeagueBoxscoreStatusResponse | null | undefined;
}

export function BoxscoreSyncBanner({
  boxscoreStatus,
}: BoxscoreSyncBannerProps) {
  if (
    !boxscoreStatus ||
    (boxscoreStatus.queueStatus !== 'queued' &&
      boxscoreStatus.queueStatus !== 'running')
  ) {
    return null;
  }

  const total = Math.max(0, boxscoreStatus.totalPlayedMatches);
  const cached = Math.min(total, Math.max(0, boxscoreStatus.cachedBoxscores));

  const pct =
    total > 0 ? Math.min(100, Math.round((cached / total) * 100)) : 0;

  const isRunning = boxscoreStatus.queueStatus === 'running';

  return (
    <div
      data-testid="boxscore-sync-banner"
      className="rounded-2xl border border-sky-500/35 bg-sky-500/10 p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {isRunning ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-500" />
          ) : (
            <Clock className="h-4 w-4 shrink-0 text-amber-500" />
          )}

          <div>
            <div className="text-xs font-bold text-foreground">
              Spieler-Boxscores werden im Hintergrund synchronisiert
            </div>
            <div className="text-[11px] text-muted-foreground">
              <span className="font-mono font-semibold text-foreground">
                {cached} / {total}
              </span>{' '}
              Boxscores geladen · Ansicht aktualisiert sich automatisch
            </div>
          </div>
        </div>

        <Badge
          variant="outline"
          className={
            isRunning
              ? 'border-sky-500/40 bg-sky-500/15 text-[10px] font-semibold text-sky-600 dark:text-sky-300'
              : 'border-amber-500/40 bg-amber-500/15 text-[10px] font-semibold text-amber-600 dark:text-amber-300'
          }
        >
          {isRunning ? 'Läuft' : 'In Warteschlange'}
        </Badge>
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-background/80">
        <div
          className="h-full rounded-full bg-sky-500 transition-all duration-500"
          style={{ width: `${Math.max(pct, isRunning ? 6 : 3)}%` }}
        />
      </div>
    </div>
  );
}

interface MetricMeta {
  key: PlayerSortMetric;
  label: string;
  shortLabel: string;
  unit?: string;
  fullOnly?: boolean;
  decimals?: number;
}

const PLAYER_METRICS: readonly MetricMeta[] = [
  { key: 'ppg', label: 'Punkte / Spiel', shortLabel: 'PPG', decimals: 1 },
  { key: 'pts', label: 'Gesamtpunkte', shortLabel: 'PTS', decimals: 0 },
  {
    key: 'effPg',
    label: 'Effektivität / Sp',
    shortLabel: 'EFF',
    decimals: 1,
  },
  { key: 'threePg', label: '3er / Spiel', shortLabel: '3er/Sp', decimals: 1 },
  { key: 'threeMade', label: '3er gesamt', shortLabel: '3er', decimals: 0 },
  {
    key: 'ftPct',
    label: 'Freiwurfquote',
    shortLabel: 'FW%',
    unit: '%',
    decimals: 1,
  },
  { key: 'foulsPg', label: 'Fouls / Spiel', shortLabel: 'PF', decimals: 1 },
  {
    key: 'rpg',
    label: 'Rebounds',
    shortLabel: 'REB',
    fullOnly: true,
    decimals: 1,
  },
  {
    key: 'apg',
    label: 'Assists',
    shortLabel: 'AST',
    fullOnly: true,
    decimals: 1,
  },
  {
    key: 'spg',
    label: 'Steals',
    shortLabel: 'STL',
    fullOnly: true,
    decimals: 1,
  },
];

const MIN_GAMES_OPTIONS = [
  { val: 1, label: 'Alle Sp.' },
  { val: 5, label: '≥ 5 Sp.' },
  { val: 8, label: '≥ 8 Sp.' },
] as const;

function getPlayerMetricValue(
  row: PlayerSeasonStatsRow,
  metric: PlayerSortMetric,
): number {
  switch (metric) {
    case 'pts':
      return row.pts;
    case 'effPg':
      return row.effPg;
    case 'threePg':
      return row.threePg;
    case 'threeMade':
      return row.threeMade;
    case 'ftPct':
      return row.ftPct;
    case 'foulsPg':
      return row.foulsPg;
    case 'rpg':
      return row.rpg ?? 0;
    case 'apg':
      return row.apg ?? 0;
    case 'spg':
      return row.spg ?? 0;
    case 'ppg':
    default:
      return row.ppg;
  }
}

function formatMetricValue(
  row: PlayerSeasonStatsRow,
  meta: MetricMeta,
): string {
  const val = getPlayerMetricValue(row, meta.key);

  const formatted =
    meta.decimals === 0 ? String(Math.round(val)) : val.toFixed(1);

  return `${formatted}${meta.unit ?? ''}`;
}

interface TopTenChartDatum {
  personId: number;
  label: string;
  name: string;
  teamName: string;
  teamShortName: string;
  games: number;
  value: number;
  color: string;
}

export interface LeaguePlayersTabProps {
  leagueId: number;
  standings: StandingsRow[];
  onSelectPlayer: (personId: number) => void;
  onSelectTeam?: (teamId: number) => void;
}

export function LeaguePlayersTab({
  leagueId,
  standings,
  onSelectPlayer,
}: LeaguePlayersTabProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const pal = getLeagueChartPalette(isDark);

  const [sortBy, setSortBy] = React.useState<PlayerSortMetric>('ppg');
  const [sortDir, setSortDir] = React.useState<'asc' | 'desc'>('desc');
  const [searchInput, setSearchInput] = React.useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = React.useState<string>('');
  const [teamFilter, setTeamFilter] = React.useState<string>('all');
  const [minGames, setMinGames] = React.useState<number>(1);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 220);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const parsedTeamId =
    teamFilter !== 'all' ? Number.parseInt(teamFilter, 10) : undefined;

  const { data, isLoading } = useLeaguePlayers(leagueId, {
    q: debouncedSearch || undefined,
    teamId:
      parsedTeamId != null && Number.isFinite(parsedTeamId)
        ? parsedTeamId
        : undefined,
    minGames: minGames > 1 ? minGames : undefined,
    sortBy,
    sortDir,
  });

  const hasFullScouting = data?.hasFullScouting === true;

  React.useEffect(() => {
    if (
      !hasFullScouting &&
      (sortBy === 'rpg' || sortBy === 'apg' || sortBy === 'spg')
    ) {
      setSortBy('ppg');
    }
  }, [hasFullScouting, sortBy]);

  const visibleMetrics = React.useMemo(
    () => PLAYER_METRICS.filter((m) => !m.fullOnly || hasFullScouting),
    [hasFullScouting],
  );

  const activeMetric =
    visibleMetrics.find((m) => m.key === sortBy) ?? visibleMetrics[0];

  const colorByTeamId = React.useMemo(() => {
    const map = new Map<number, string>();

    for (let i = 0; i < standings.length; i++) {
      const row = standings[i];
      const key = row.teamId ?? row.teamDbbId;
      map.set(key, getTeamColor(i));
    }

    return map;
  }, [standings]);

  const players = React.useMemo(() => {
    const raw = data?.players ?? [];

    return [...raw].sort((a, b) => {
      const diff =
        getPlayerMetricValue(a, sortBy) - getPlayerMetricValue(b, sortBy);

      if (diff !== 0) {
        return sortDir === 'asc' ? diff : -diff;
      }

      return b.pts - a.pts;
    });
  }, [data?.players, sortBy, sortDir]);

  const podium = React.useMemo(() => players.slice(0, 3), [players]);

  const topTenChartData: TopTenChartDatum[] = React.useMemo(
    () =>
      players.slice(0, 10).map((p, idx) => {
        const shortName =
          p.name.length > 18 ? `${p.name.slice(0, 17)}…` : p.name;

        const teamColor = colorByTeamId.get(p.teamId) ?? getTeamColor(idx);

        return {
          personId: p.personId,
          label: `${shortName} (${p.teamShortName})`,
          name: p.name,
          teamName: p.teamName,
          teamShortName: p.teamShortName,
          games: p.games,
          value: getPlayerMetricValue(p, sortBy),
          color: idx === 0 ? pal.primary : teamColor,
        };
      }),
    [players, sortBy, colorByTeamId, pal.primary],
  );

  const handleHeaderSort = (metric: PlayerSortMetric) => {
    if (sortBy === metric) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(metric);
      setSortDir('desc');
    }
  };

  const renderSortIcon = (metric: PlayerSortMetric) => {
    if (sortBy !== metric) {
      return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    }

    if (sortDir === 'asc') {
      return <ArrowUp className="h-3 w-3 text-primary" />;
    }

    return <ArrowDown className="h-3 w-3 text-primary" />;
  };

  const hasActiveFilters =
    debouncedSearch.length > 0 || teamFilter !== 'all' || minGames > 1;

  const boxscoreStatus = data?.boxscoreStatus;

  const isNoScoresheetsState =
    !isLoading &&
    !hasActiveFilters &&
    boxscoreStatus != null &&
    boxscoreStatus.totalPlayedMatches > 0 &&
    players.length === 0 &&
    boxscoreStatus.queueStatus === 'complete';

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setTeamFilter('all');
    setMinGames(1);
  };

  return (
    <div className="space-y-4" data-testid="league-players-tab">
      {/* Cold-Start Boxscore Sync Progress Banner */}
      <BoxscoreSyncBanner boxscoreStatus={boxscoreStatus} />

      {/* Category Sort Pills & Filter Bar */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-foreground">
              Liga-Leader & Spielervergleich
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Kategorie wählen oder Spalte anklicken · Klick auf Spieler öffnet
              Saisonprofil & Game-Log
            </p>
          </div>

          <Badge variant="outline" className="font-mono text-[10px]">
            {players.length} Spieler
          </Badge>
        </div>

        {/* Category Sort Pills */}
        <div
          role="group"
          aria-label="Statistik-Kategorie"
          className="flex flex-wrap gap-1.5"
        >
          {visibleMetrics.map((m) => {
            const active = sortBy === m.key;

            return (
              <button
                key={m.key}
                type="button"
                onClick={() => {
                  setSortBy(m.key);
                  setSortDir('desc');
                }}
                data-testid={`player-sort-pill-${m.key}`}
                aria-pressed={active}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  active
                    ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                    : 'border-border/70 bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Search + Team + Min-Games Filters */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Spieler oder Team suchen..."
              aria-label="Spieler oder Team suchen"
              data-testid="league-players-search"
              className="h-8 w-full rounded-lg border border-border bg-background pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />

            {searchInput && (
              <button
                type="button"
                aria-label="Suche leeren"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
                className="absolute right-2 rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            aria-label="Nach Team filtern"
            data-testid="league-players-team-filter"
            className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">Alle Teams ({standings.length})</option>
            {standings.map((t) => {
              const id = t.teamId ?? t.teamDbbId;

              return (
                <option key={id} value={String(id)}>
                  #{t.rank} {t.teamName}
                </option>
              );
            })}
          </select>

          <div
            role="group"
            aria-label="Mindestspiele"
            className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-0.5 text-[11px]"
          >
            {MIN_GAMES_OPTIONS.map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setMinGames(opt.val)}
                data-testid={`player-min-games-${opt.val}`}
                aria-pressed={minGames === opt.val}
                className={`flex-1 rounded-md py-1 font-semibold transition cursor-pointer ${
                  minGames === opt.val
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Loading State */}
      {isLoading && !data ? (
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-border/70 bg-card py-16 text-xs text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <span>Spielerstatistiken werden geladen...</span>
        </div>
      ) : isNoScoresheetsState ? (
        /* Clean Empty-State: No DBB.Scores digital scoresheets */
        <section
          data-testid="league-players-empty-scoresheets"
          className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border/70 bg-muted/60 text-muted-foreground">
            <FileX2 className="h-5 w-5" />
          </div>
          <h3 className="text-sm font-bold text-foreground">
            Keine digitalen Spielberichtsbögen (DBB.Scores) verfügbar
          </h3>
          <p className="max-w-md text-xs text-muted-foreground">
            Für die {boxscoreStatus.totalPlayedMatches} gespielten Partien
            dieser Liga liegen aktuell keine digitalen Boxscore-Daten über{' '}
            <span className="font-semibold text-foreground">DBB.Scores</span>{' '}
            vor. Sobald Spielberichte digital erfasst werden, erscheinen die
            Spieler-Leaderboards hier automatisch.
          </p>
        </section>
      ) : players.length === 0 ? (
        /* Filter Empty-State or Initial Pending State */
        <section className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
          <p className="text-xs font-medium text-muted-foreground">
            {hasActiveFilters
              ? 'Keine Spieler entsprechen den aktuellen Filterkriterien.'
              : 'Noch keine Spielerstatistiken für diese Liga vorhanden.'}
          </p>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition hover:bg-muted cursor-pointer"
            >
              Filter zurücksetzen
            </button>
          )}
        </section>
      ) : (
        <>
          {/* Top-3 Podium Cards */}
          {podium.length > 0 && (
            <div
              className="grid grid-cols-1 gap-3 sm:grid-cols-3"
              data-testid="league-players-podium"
            >
              {podium.map((p, idx) => {
                const teamColor =
                  colorByTeamId.get(p.teamId) ?? getTeamColor(idx);

                return (
                  <button
                    key={p.personId}
                    type="button"
                    onClick={() => onSelectPlayer(p.personId)}
                    data-testid={`player-podium-card-${idx + 1}`}
                    className={`group rounded-2xl border p-3.5 text-left transition cursor-pointer hover:border-primary/50 ${
                      idx === 0
                        ? 'border-amber-500/50 bg-gradient-to-br from-amber-500/15 via-card to-card shadow-xs'
                        : 'border-border/70 bg-card shadow-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                          idx === 0
                            ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {idx === 0 && <Trophy className="h-3 w-3" />}#
                        {idx + 1} {activeMetric.shortLabel}
                      </span>

                      <span className="font-mono text-[10px] text-muted-foreground">
                        {p.games} Sp.
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-foreground transition-colors group-hover:text-primary">
                          {p.jerseyNo ? `#${p.jerseyNo} ` : ''}
                          {p.name}
                        </div>

                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: teamColor }}
                          />
                          <span className="truncate">{p.teamName}</span>
                        </div>
                      </div>

                      <div className="shrink-0 font-mono text-2xl font-black text-foreground">
                        {formatMetricValue(p, activeMetric)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Dynamic Recharts Top-10 Horizontal BarChart */}
          <section
            className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs"
            data-testid="league-players-top10-chart"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Top {topTenChartData.length} Vergleich: {activeMetric.label}
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Aktualisiert sich live nach Sortierung & Filter · Klick auf
                  Balken öffnet Spielerprofil
                </p>
              </div>

              <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                {activeMetric.shortLabel}
              </span>
            </div>

            <div
              style={{ height: Math.max(220, topTenChartData.length * 30 + 36) }}
              className="w-full"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topTenChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 20, bottom: 4, left: 6 }}
                >
                  <CartesianGrid stroke={pal.grid} horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 10, fill: pal.text }}
                    unit={activeMetric.unit ?? ''}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={142}
                    tick={{ fontSize: 10, fill: pal.textStrong }}
                  />
                  <Tooltip
                    {...getRechartsTooltipProps(pal, isDark, 'bar')}
                    formatter={(val, _, item) => {
                      // SAFETY: Recharts Bar item payload matches TopTenChartDatum
                      const row = item.payload as TopTenChartDatum;
                      const numeric = Number(val);

                      const formatted =
                        activeMetric.decimals === 0
                          ? String(Math.round(numeric))
                          : numeric.toFixed(1);

                      return [
                        `${formatted}${activeMetric.unit ?? ''} (${row.games} Sp.)`,
                        `${row.name} · ${row.teamName}`,
                      ];
                    }}
                  />
                  <Bar
                    dataKey="value"
                    radius={[0, 6, 6, 0]}
                    className="cursor-pointer"
                    onClick={(barData) => {
                      // SAFETY: Recharts Bar click payload contains personId from TopTenChartDatum
                      const clicked = barData as { personId?: number };

                      if (clicked.personId != null && clicked.personId > 0) {
                        onSelectPlayer(clicked.personId);
                      }
                    }}
                  >
                    {topTenChartData.map((entry) => (
                      <Cell key={entry.personId} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Dense Sortable League Player Table */}
          <section
            className="rounded-2xl border border-border/70 bg-card shadow-xs overflow-hidden"
            data-testid="league-players-table"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/70 bg-muted/40 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    <th className="w-8 py-2.5 pl-3 pr-1.5 text-center">#</th>
                    <th className="py-2.5 pr-2">Spieler</th>
                    <th className="hidden py-2.5 px-2 sm:table-cell">Team</th>
                    <th className="px-1.5 py-2.5 text-right">Sp</th>
                    <th className="px-1.5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('pts')}
                        className="ml-auto inline-flex items-center gap-0.5 font-semibold hover:text-foreground cursor-pointer"
                      >
                        <span>PTS</span>
                        {renderSortIcon('pts')}
                      </button>
                    </th>
                    <th className="px-1.5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('ppg')}
                        className="ml-auto inline-flex items-center gap-0.5 font-semibold hover:text-foreground cursor-pointer"
                      >
                        <span>PPG</span>
                        {renderSortIcon('ppg')}
                      </button>
                    </th>
                    <th className="hidden px-1.5 py-2.5 text-right md:table-cell">
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('threeMade')}
                        className="ml-auto inline-flex items-center gap-0.5 font-semibold hover:text-foreground cursor-pointer"
                      >
                        <span>3er</span>
                        {renderSortIcon('threeMade')}
                      </button>
                    </th>
                    <th className="px-1.5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('threePg')}
                        className="ml-auto inline-flex items-center gap-0.5 font-semibold hover:text-foreground cursor-pointer"
                      >
                        <span>3er/Sp</span>
                        {renderSortIcon('threePg')}
                      </button>
                    </th>
                    <th className="px-1.5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('ftPct')}
                        className="ml-auto inline-flex items-center gap-0.5 font-semibold hover:text-foreground cursor-pointer"
                      >
                        <span>FW%</span>
                        {renderSortIcon('ftPct')}
                      </button>
                    </th>
                    <th className="hidden px-1.5 py-2.5 text-right sm:table-cell">
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('foulsPg')}
                        className="ml-auto inline-flex items-center gap-0.5 font-semibold hover:text-foreground cursor-pointer"
                      >
                        <span>PF</span>
                        {renderSortIcon('foulsPg')}
                      </button>
                    </th>
                    <th className="px-1.5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('effPg')}
                        className="ml-auto inline-flex items-center gap-0.5 font-semibold hover:text-foreground cursor-pointer"
                      >
                        <span>EFF</span>
                        {renderSortIcon('effPg')}
                      </button>
                    </th>

                    {hasFullScouting && (
                      <>
                        <th className="px-1.5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleHeaderSort('rpg')}
                            className="ml-auto inline-flex items-center gap-0.5 font-semibold hover:text-foreground cursor-pointer"
                          >
                            <span>REB</span>
                            {renderSortIcon('rpg')}
                          </button>
                        </th>
                        <th className="px-1.5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleHeaderSort('apg')}
                            className="ml-auto inline-flex items-center gap-0.5 font-semibold hover:text-foreground cursor-pointer"
                          >
                            <span>AST</span>
                            {renderSortIcon('apg')}
                          </button>
                        </th>
                        <th className="px-1.5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleHeaderSort('spg')}
                            className="ml-auto inline-flex items-center gap-0.5 font-semibold hover:text-foreground cursor-pointer"
                          >
                            <span>STL</span>
                            {renderSortIcon('spg')}
                          </button>
                        </th>
                      </>
                    )}

                    <th className="w-6 py-2.5 pr-3" />
                  </tr>
                </thead>

                <tbody className="divide-y divide-border/40">
                  {players.map((p, idx) => {
                    const teamColor =
                      colorByTeamId.get(p.teamId) ?? getTeamColor(idx);

                    return (
                      <tr
                        key={p.personId}
                        onClick={() => onSelectPlayer(p.personId)}
                        data-testid={`league-player-row-${p.personId}`}
                        className="group cursor-pointer transition-colors hover:bg-muted/40"
                      >
                        <td className="py-2.5 pl-3 pr-1.5 text-center font-mono text-[11px] font-bold text-muted-foreground">
                          {idx + 1}
                        </td>

                        <td className="py-2.5 pr-2">
                          <div className="flex items-center gap-1.5">
                            {p.jerseyNo && (
                              <span className="inline-flex min-w-[24px] justify-center rounded bg-muted px-1 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                                #{p.jerseyNo}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-foreground transition-colors group-hover:text-primary">
                                {p.name}
                              </div>
                              <div className="flex items-center gap-1 text-[10px] text-muted-foreground sm:hidden">
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: teamColor }}
                                />
                                <span className="truncate">
                                  {p.teamShortName}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="hidden px-2 py-2.5 sm:table-cell">
                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: teamColor }}
                            />
                            <span className="truncate max-w-[150px]">
                              {p.teamShortName}
                            </span>
                          </div>
                        </td>

                        <td className="px-1.5 py-2.5 text-right font-mono text-muted-foreground">
                          {p.games}
                        </td>

                        <td
                          className={`px-1.5 py-2.5 text-right font-mono ${
                            sortBy === 'pts'
                              ? 'font-extrabold text-primary'
                              : 'font-semibold text-foreground'
                          }`}
                        >
                          {p.pts}
                        </td>

                        <td
                          className={`px-1.5 py-2.5 text-right font-mono ${
                            sortBy === 'ppg'
                              ? 'font-extrabold text-primary'
                              : 'font-bold text-foreground'
                          }`}
                        >
                          {p.ppg.toFixed(1)}
                        </td>

                        <td
                          className={`hidden px-1.5 py-2.5 text-right font-mono md:table-cell ${
                            sortBy === 'threeMade'
                              ? 'font-extrabold text-primary'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {p.threeMade}
                        </td>

                        <td
                          className={`px-1.5 py-2.5 text-right font-mono ${
                            sortBy === 'threePg'
                              ? 'font-extrabold text-primary'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {p.threePg.toFixed(1)}
                        </td>

                        <td
                          className={`px-1.5 py-2.5 text-right font-mono ${
                            sortBy === 'ftPct'
                              ? 'font-extrabold text-primary'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {p.ftAtt > 0 ? `${p.ftPct.toFixed(1)}%` : '–'}
                        </td>

                        <td
                          className={`hidden px-1.5 py-2.5 text-right font-mono sm:table-cell ${
                            sortBy === 'foulsPg'
                              ? 'font-extrabold text-primary'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {p.foulsPg.toFixed(1)}
                        </td>

                        <td
                          className={`px-1.5 py-2.5 text-right font-mono ${
                            sortBy === 'effPg'
                              ? 'font-extrabold text-primary'
                              : 'font-semibold text-foreground'
                          }`}
                        >
                          {p.effPg.toFixed(1)}
                        </td>

                        {hasFullScouting && (
                          <>
                            <td
                              className={`px-1.5 py-2.5 text-right font-mono ${
                                sortBy === 'rpg'
                                  ? 'font-extrabold text-primary'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              {p.rpg != null ? p.rpg.toFixed(1) : '–'}
                            </td>
                            <td
                              className={`px-1.5 py-2.5 text-right font-mono ${
                                sortBy === 'apg'
                                  ? 'font-extrabold text-primary'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              {p.apg != null ? p.apg.toFixed(1) : '–'}
                            </td>
                            <td
                              className={`px-1.5 py-2.5 text-right font-mono ${
                                sortBy === 'spg'
                                  ? 'font-extrabold text-primary'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              {p.spg != null ? p.spg.toFixed(1) : '–'}
                            </td>
                          </>
                        )}

                        <td className="py-2.5 pr-3 text-right">
                          <ChevronRight className="ml-auto h-3.5 w-3.5 text-muted-foreground opacity-40 transition group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* DSGVO Footer */}
            <div
              data-testid="league-players-dsgvo-footer"
              className="flex items-start gap-2 border-t border-border/60 bg-muted/25 px-4 py-2.5 text-[11px] text-muted-foreground"
            >
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
              <span>
                Datenschutzhinweis (DSGVO): Spieler mit aktivierter
                Anonymisierung (<code className="font-mono">anonym: true</code>)
                werden in Liga-Bestenlisten nicht einzeln ausgewiesen
                {data && data.anonymousCount > 0
                  ? ` (${data.anonymousCount} anonymisierte Einträge in dieser Liga ausgeblendet; in den Team-Kaderstatistiken aggregiert enthalten).`
                  : '.'}
              </span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
