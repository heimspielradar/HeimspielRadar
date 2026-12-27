import * as React from 'react';
import {
  Loader2,
  Plus,
  Scale,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  GlobalPlayersResponse,
  GlobalPlayerSummary,
} from '@heimspielradar/shared-types';
import { AppHeader } from '@/components/navigation';
import { Badge } from '@/components/ui/badge';
import { ShareViewButton } from '@/components/ui/ShareViewButton';
import {
  MAX_COMPARE_PLAYERS,
  usePlayerCompare,
} from '@/lib/player-compare-storage';
import { getShareOrigin } from '@/lib/share-utils';

export interface PlayerCompareViewProps {
  lastSyncedAt?: string | null;
  onNavigateHome: () => void;
  onOpenNav: () => void;
  navigate: (path: string) => void;
}

const PLAYER_COLORS = ['#f59e0b', '#38bdf8', '#10b981', '#a78bfa'];

function parseIdsFromUrl(): number[] {
  if (typeof window === 'undefined') {
    return [];
  }

  const raw = new URLSearchParams(window.location.search).get('ids');

  if (!raw) {
    return [];
  }

  const seen = new Set<number>();
  const out: number[] = [];

  for (const part of raw.split(',')) {
    const id = Number.parseInt(part.trim(), 10);

    if (Number.isFinite(id) && id > 0 && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }

    if (out.length >= MAX_COMPARE_PLAYERS) {
      break;
    }
  }

  return out;
}

interface CompareMetricRow {
  key: string;
  label: string;
  lowerIsBetter?: boolean;
  getValue: (p: GlobalPlayerSummary) => number;
  format: (p: GlobalPlayerSummary) => string;
}

export function PlayerCompareView({
  lastSyncedAt,
  onNavigateHome,
  onOpenNav,
  navigate,
}: PlayerCompareViewProps) {
  const { compareIds, toggleComparePlayer, removeComparePlayer } =
    usePlayerCompare();

  const [selectedIds, setSelectedIds] = React.useState<number[]>(() => {
    const urlIds = parseIdsFromUrl();

    return urlIds.length > 0 ? urlIds : compareIds;
  });

  const [players, setPlayers] = React.useState<GlobalPlayerSummary[]>([]);
  const [isLoading, setIsLoading] = React.useState<boolean>(false);

  // Add-player search
  const [searchQuery, setSearchQuery] = React.useState<string>('');

  const [searchResults, setSearchResults] = React.useState<
    GlobalPlayerSummary[]
  >([]);

  const [isSearching, setIsSearching] = React.useState<boolean>(false);

  // Sync selectedIds to ?ids=
  React.useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const url = new URL(window.location.href);

    if (selectedIds.length > 0) {
      url.searchParams.set('ids', selectedIds.join(','));
    } else {
      url.searchParams.delete('ids');
    }

    const next = `${url.pathname}${url.search}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;

    if (next !== current) {
      window.history.replaceState(window.history.state, '', next);
    }
  }, [selectedIds]);

  // Fetch summaries for selectedIds
  React.useEffect(() => {
    if (selectedIds.length === 0) {
      setPlayers([]);

      return;
    }

    const controller = new AbortController();
    setIsLoading(true);

    fetch(`/api/players/summary?ids=${selectedIds.join(',')}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((rows: GlobalPlayerSummary[]) => {
        if (Array.isArray(rows)) {
          setPlayers(rows);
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
  }, [selectedIds]);

  // Search players to add to comparison
  React.useEffect(() => {
    const trimmed = searchQuery.trim();

    if (trimmed.length < 2) {
      setSearchResults([]);

      return;
    }

    const controller = new AbortController();
    setIsSearching(true);

    const timer = setTimeout(() => {
      fetch(`/api/players?q=${encodeURIComponent(trimmed)}&limit=8`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((json: GlobalPlayersResponse | null) => {
          if (json?.players) {
            setSearchResults(
              json.players.filter((p) => !selectedIds.includes(p.personId))
            );
          }
        })
        .catch(() => {
          // Ignore
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsSearching(false);
          }
        });
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, selectedIds]);

  const handleAddPlayer = (player: GlobalPlayerSummary) => {
    if (
      selectedIds.length >= MAX_COMPARE_PLAYERS ||
      selectedIds.includes(player.personId)
    ) {
      return;
    }

    setSelectedIds((prev) => [...prev, player.personId]);
    toggleComparePlayer({
      personId: player.personId,
      name: player.name,
      teamName: player.primaryTeamName,
    });
    setSearchQuery('');
    setSearchResults([]);
  };

  const handleRemovePlayer = (personId: number) => {
    setSelectedIds((prev) => prev.filter((id) => id !== personId));
    removeComparePlayer(personId);
  };

  const hasAnyFullScouting = React.useMemo(
    () => players.some((p) => p.hasFullScouting),
    [players]
  );

  const metricRows: CompareMetricRow[] = React.useMemo(() => {
    const base: CompareMetricRow[] = [
      {
        key: 'games',
        label: 'Spiele',
        getValue: (p) => p.games,
        format: (p) => String(p.games),
      },
      {
        key: 'ppg',
        label: 'Punkte / Spiel (PPG)',
        getValue: (p) => p.ppg,
        format: (p) => p.ppg.toFixed(1),
      },
      {
        key: 'pts',
        label: 'Gesamt-Punkte',
        getValue: (p) => p.pts,
        format: (p) => String(p.pts),
      },
      {
        key: 'twoPg',
        label: '2er / Spiel',
        getValue: (p) => (p.games > 0 ? p.twoMade / p.games : 0),
        format: (p) => (p.games > 0 ? (p.twoMade / p.games).toFixed(1) : '0.0'),
      },
      {
        key: 'threePg',
        label: '3er / Spiel',
        getValue: (p) => p.threePg,
        format: (p) => p.threePg.toFixed(1),
      },
      {
        key: 'ftPct',
        label: 'Freiwurf %',
        getValue: (p) => (p.ftAtt > 0 ? p.ftPct : -1),
        format: (p) =>
          p.ftAtt > 0 ? `${p.ftPct.toFixed(0)}% (${p.ftMade}/${p.ftAtt})` : '–',
      },
      {
        key: 'effPg',
        label: 'Effizienz / Spiel',
        getValue: (p) => p.effPg,
        format: (p) => p.effPg.toFixed(1),
      },
      {
        key: 'foulsPg',
        label: 'Fouls / Spiel (weniger = besser)',
        lowerIsBetter: true,
        getValue: (p) => p.foulsPg,
        format: (p) => p.foulsPg.toFixed(1),
      },
    ];

    if (hasAnyFullScouting) {
      base.push(
        {
          key: 'rpg',
          label: 'Rebounds / Spiel',
          getValue: (p) => p.rpg ?? 0,
          format: (p) => (p.rpg != null ? p.rpg.toFixed(1) : '–'),
        },
        {
          key: 'apg',
          label: 'Assists / Spiel',
          getValue: (p) => p.apg ?? 0,
          format: (p) => (p.apg != null ? p.apg.toFixed(1) : '–'),
        },
        {
          key: 'spg',
          label: 'Steals / Spiel',
          getValue: (p) => p.spg ?? 0,
          format: (p) => (p.spg != null ? p.spg.toFixed(1) : '–'),
        }
      );
    }

    return base;
  }, [hasAnyFullScouting]);

  // Normalized 0..100 Radar Chart Data
  const radarData = React.useMemo(() => {
    if (players.length === 0) {
      return [];
    }

    const maxPpg = Math.max(15, ...players.map((p) => p.ppg));
    const maxThree = Math.max(2, ...players.map((p) => p.threePg));

    const maxTwo = Math.max(
      4,
      ...players.map((p) => (p.games > 0 ? p.twoMade / p.games : 0))
    );

    const maxEff = Math.max(12, ...players.map((p) => p.effPg));

    const axes: Array<{
      metric: string;
      compute: (p: GlobalPlayerSummary) => number;
    }> = [
      { metric: 'Scoring', compute: (p) => Math.round((p.ppg / maxPpg) * 100) },
      {
        metric: '3er',
        compute: (p) => Math.round((p.threePg / maxThree) * 100),
      },
      {
        metric: '2er',
        compute: (p) =>
          Math.round(((p.games > 0 ? p.twoMade / p.games : 0) / maxTwo) * 100),
      },
      {
        metric: 'FW%',
        compute: (p) => (p.ftAtt > 0 ? Math.round(p.ftPct) : 0),
      },
      {
        metric: 'Effizienz',
        compute: (p) => Math.max(0, Math.round((p.effPg / maxEff) * 100)),
      },
      {
        metric: 'Disziplin',
        compute: (p) => Math.max(0, Math.round((1 - p.foulsPg / 5) * 100)),
      },
    ];

    interface RadarAxisPoint {
      metric: string;
      p0?: number;
      p1?: number;
      p2?: number;
      p3?: number;
    }

    return axes.map((axis): RadarAxisPoint => {
      const scoreAt = (idx: number): number | undefined => {
        const player = players[idx];

        return player
          ? Math.min(100, Math.max(0, axis.compute(player)))
          : undefined;
      };

      return {
        metric: axis.metric,
        p0: scoreAt(0),
        p1: scoreAt(1),
        p2: scoreAt(2),
        p3: scoreAt(3),
      };
    });
  }, [players]);

  // Scoring Mix Stacked Bar Chart Data (points per game breakdown)
  const scoringBarData = React.useMemo(() => {
    return players.map((p) => ({
      name: p.name.split(' ').slice(-1)[0] || p.name,
      twoPts: p.games > 0 ? Number(((p.twoMade * 2) / p.games).toFixed(1)) : 0,
      threePts:
        p.games > 0 ? Number(((p.threeMade * 3) / p.games).toFixed(1)) : 0,
      ftPts: p.games > 0 ? Number((p.ftMade / p.games).toFixed(1)) : 0,
    }));
  }, [players]);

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
          ariaLabel="Spielervergleich teilen"
          copiedToastMessage="Link zum Spielervergleich kopiert!"
          getPayload={() => {
            const origin = getShareOrigin();

            const qs =
              selectedIds.length > 0 ? `?ids=${selectedIds.join(',')}` : '';

            const names = players.map((p) => p.name).join(' vs. ');

            return {
              title: `${names || 'Spielervergleich'} – HeimspielRadar`,
              text: `🏀 Spielervergleich${names ? `: ${names}` : ''} auf HeimspielRadar`,
              url: `${origin}/players/compare${qs}`,
            };
          }}
        />
      </AppHeader>

      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-5xl space-y-5 px-3 py-4 sm:px-5 sm:py-6">
          {/* Header & Selected Slots */}
          <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="h-5 w-5 text-primary" />
                <h1 className="text-lg font-extrabold tracking-tight sm:text-xl">
                  Spieler-Vergleichs-Lab
                </h1>
                <Badge variant="secondary" className="font-mono text-[11px]">
                  {selectedIds.length} / {MAX_COMPARE_PLAYERS}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Vergleiche bis zu {MAX_COMPARE_PLAYERS} Spieler auch
                ligaübergreifend.
              </p>
            </div>

            {/* Selected Player Chips */}
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {players.map((p, idx) => (
                <div
                  key={p.personId}
                  data-testid={`compare-slot-${p.personId}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-background p-2.5"
                  style={{
                    borderLeftWidth: '4px',
                    borderLeftColor: PLAYER_COLORS[idx % PLAYER_COLORS.length],
                  }}
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/players/${p.personId}`)}
                    className="min-w-0 text-left cursor-pointer"
                  >
                    <div className="truncate text-xs font-extrabold text-foreground hover:text-primary">
                      {p.jerseyNo ? `#${p.jerseyNo} ` : ''}
                      {p.name}
                    </div>
                    <div className="truncate text-[10px] text-muted-foreground">
                      {p.primaryTeamName} · {p.ppg.toFixed(1)} PPG
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label={`${p.name} entfernen`}
                    onClick={() => handleRemovePlayer(p.personId)}
                    className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Search to Add Player */}
            {selectedIds.length < MAX_COMPARE_PLAYERS && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Weiteren Spieler zum Vergleich hinzufügen…"
                  data-testid="compare-add-player-input"
                  className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                />

                {isSearching && (
                  <Loader2 className="absolute right-3 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
                )}

                {searchResults.length > 0 && (
                  <div className="mt-2 divide-y divide-border/50 rounded-xl border border-border/70 bg-background shadow-md">
                    {searchResults.map((candidate) => (
                      <button
                        key={candidate.personId}
                        type="button"
                        onClick={() => handleAddPlayer(candidate)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-muted/50 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-bold text-foreground">
                            {candidate.name}
                          </div>
                          <div className="truncate text-[10px] text-muted-foreground">
                            {candidate.primaryTeamName} ·{' '}
                            {candidate.primaryLeagueName}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-primary">
                            {candidate.ppg.toFixed(1)} PPG
                          </span>
                          <Plus className="h-3.5 w-3.5 text-primary" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {isLoading && players.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span>Lade Spielerdaten…</span>
            </div>
          ) : players.length < 2 ? (
            <div className="rounded-2xl border border-dashed border-border/70 bg-card px-4 py-12 text-center text-xs text-muted-foreground">
              Wähle oben mindestens <strong>2 Spieler</strong> aus, um
              Direktvergleich, Radar-Chart und Scoring-Mix zu sehen.
            </div>
          ) : (
            <>
              {/* KPI Direct Comparison Table */}
              <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs">
                <div className="border-b border-border/60 px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  KPI-Direktvergleich (Bestwert hervorgehoben)
                </div>

                <div className="overflow-x-auto">
                  <table
                    className="w-full min-w-[520px] text-left text-xs"
                    data-testid="player-compare-table"
                  >
                    <thead>
                      <tr className="border-b border-border/60 bg-muted/40 text-[11px]">
                        <th className="py-2.5 pl-4 pr-2 font-semibold text-muted-foreground">
                          Kategorie
                        </th>
                        {players.map((p, idx) => (
                          <th
                            key={p.personId}
                            className="px-3 py-2.5 text-right font-extrabold"
                            style={{
                              color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
                            }}
                          >
                            {p.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {metricRows.map((row) => {
                        const vals = players.map((p) => row.getValue(p));
                        const validVals = vals.filter((v) => v >= 0);

                        const bestVal =
                          validVals.length > 0
                            ? row.lowerIsBetter
                              ? Math.min(...validVals)
                              : Math.max(...validVals)
                            : null;

                        return (
                          <tr key={row.key} className="hover:bg-muted/20">
                            <td className="py-2.5 pl-4 pr-2 font-medium text-muted-foreground">
                              {row.label}
                            </td>
                            {players.map((p, idx) => {
                              const val = vals[idx];

                              const isBest =
                                bestVal !== null &&
                                val === bestVal &&
                                validVals.filter((v) => v === bestVal).length <
                                  players.length;

                              return (
                                <td
                                  key={p.personId}
                                  className={`px-3 py-2.5 text-right font-mono ${
                                    isBest
                                      ? 'font-extrabold text-emerald-600 dark:text-emerald-400'
                                      : 'font-semibold text-foreground'
                                  }`}
                                >
                                  {isBest && (
                                    <Trophy className="mr-1 inline h-3 w-3 text-emerald-500" />
                                  )}
                                  {row.format(p)}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Charts Grid: Multi-Player Radar + Scoring Mix Stacked Bar */}
              <div className="grid gap-4 lg:grid-cols-2">
                <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
                  <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Stärken-Radar (Relativ-Profil 0–100)
                  </h2>

                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <RadarChart data={radarData}>
                        <PolarGrid stroke="currentColor" opacity={0.18} />
                        <PolarAngleAxis
                          dataKey="metric"
                          tick={{ fontSize: 11, fill: 'currentColor' }}
                        />
                        <PolarRadiusAxis
                          domain={[0, 100]}
                          tick={false}
                          axisLine={false}
                        />
                        {players.map((p, idx) => (
                          <Radar
                            key={p.personId}
                            name={p.name}
                            dataKey={`p${idx}`}
                            stroke={PLAYER_COLORS[idx % PLAYER_COLORS.length]}
                            fill={PLAYER_COLORS[idx % PLAYER_COLORS.length]}
                            fillOpacity={0.18}
                            strokeWidth={2}
                          />
                        ))}
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--color-popover, #0f172a)',
                            border: '1px solid var(--color-border, #334155)',
                            borderRadius: '0.75rem',
                            color: 'var(--color-popover-foreground, #f8fafc)',
                            fontSize: '12px',
                          }}
                        />
                      </RadarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
                  <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Scoring-Mix (Punkte pro Spiel nach Wurfart)
                  </h2>

                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={scoringBarData}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="currentColor"
                          opacity={0.12}
                        />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 11, fill: 'currentColor' }}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: 'currentColor' }}
                          width={30}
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
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar
                          dataKey="twoPts"
                          stackId="a"
                          name="2er-Pkt/Sp"
                          fill="#38bdf8"
                        />
                        <Bar
                          dataKey="threePts"
                          stackId="a"
                          name="3er-Pkt/Sp"
                          fill="#f59e0b"
                        />
                        <Bar
                          dataKey="ftPts"
                          stackId="a"
                          name="FW-Pkt/Sp"
                          fill="#10b981"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
