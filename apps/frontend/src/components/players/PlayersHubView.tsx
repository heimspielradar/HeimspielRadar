import * as React from 'react';
import {
  ChevronRight,
  Database,
  Loader2,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Star,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  GlobalPlayersResponse,
  GlobalPlayerSortMetric,
  GlobalPlayerSummary,
  LeagueSummary,
} from '@heimspielradar/shared-types';
import { AppHeader } from '@/components/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ShareViewButton } from '@/components/ui/ShareViewButton';
import { useFollowedPlayers } from '@/lib/followed-players-storage';
import { useFollowedTeams } from '@/lib/followed-teams-storage';
import { useLeagueFavorites } from '@/lib/league-favorites-storage';
import { usePlayerCompare } from '@/lib/player-compare-storage';
import { getShareOrigin } from '@/lib/share-utils';

export interface PlayersHubViewProps {
  lastSyncedAt?: string | null;
  onNavigateHome: () => void;
  onOpenNav: () => void;
  navigate: (path: string) => void;
}

const SORT_OPTIONS: Array<{ key: GlobalPlayerSortMetric; label: string }> = [
  { key: 'ppg', label: 'PPG' },
  { key: 'pts', label: 'Gesamt-Pkt' },
  { key: 'threePg', label: '3er / Sp.' },
  { key: 'ftPct', label: 'FW %' },
  { key: 'effPg', label: 'EFF / Sp.' },
  { key: 'foulsPg', label: 'Fouls / Sp.' },
  { key: 'games', label: 'Spiele' },
];

const MIN_GAMES_OPTIONS = [1, 3, 5];

export function PlayersHubView({
  lastSyncedAt,
  onNavigateHome,
  onOpenNav,
  navigate,
}: PlayersHubViewProps) {
  const [searchQuery, setSearchQuery] = React.useState<string>(() => {
    if (typeof window === 'undefined') {
      return '';
    }

    return new URLSearchParams(window.location.search).get('q') ?? '';
  });

  const [debouncedQuery, setDebouncedQuery] = React.useState(searchQuery);
  const [selectedLeagueId, setSelectedLeagueId] = React.useState<number | 'all'>('all');
  const [minGames, setMinGames] = React.useState<number>(1);
  const [sortBy, setSortBy] = React.useState<GlobalPlayerSortMetric>('ppg');

  const [data, setData] = React.useState<GlobalPlayersResponse | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [reloadTick, setReloadTick] = React.useState<number>(0);

  // Followed players ("Meine Spieler")
  const {
    followedPlayers,
    followedPlayerIds,
    isFollowingPlayer,
    toggleFollowPlayer,
  } = useFollowedPlayers();

  const { compareIds, isInCompare, toggleComparePlayer } = usePlayerCompare();

  const [followedSummaries, setFollowedSummaries] = React.useState<
    GlobalPlayerSummary[]
  >([]);

  // On-demand League Boxscore Sync picker
  const [showSyncPicker, setShowSyncPicker] = React.useState<boolean>(false);
  const [leagueSearch, setLeagueSearch] = React.useState<string>('');
  const [leagueResults, setLeagueResults] = React.useState<LeagueSummary[]>([]);
  const [isSearchingLeagues, setIsSearchingLeagues] = React.useState(false);

  const [syncingLeagueIds, setSyncingLeagueIds] = React.useState<Set<number>>(
    () => new Set()
  );

  const [syncMessage, setSyncMessage] = React.useState<string | null>(null);

  const { followedTeams } = useFollowedTeams();
  const { favoriteIds: favoriteLeagueIds } = useLeagueFavorites();
  const autoEnqueuedRef = React.useRef<boolean>(false);

  // Debounce search query
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 220);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Sync ?q= to URL
  React.useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const url = new URL(window.location.href);

    if (debouncedQuery) {
      url.searchParams.set('q', debouncedQuery);
    } else {
      url.searchParams.delete('q');
    }

    const next = `${url.pathname}${url.search}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;

    if (next !== current) {
      window.history.replaceState(window.history.state, '', next);
    }
  }, [debouncedQuery]);

  // Fetch global players leaderboard
  React.useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);

    const params = new URLSearchParams();

    if (debouncedQuery) {
      params.set('q', debouncedQuery);
    }

    if (selectedLeagueId !== 'all') {
      params.set('leagueId', String(selectedLeagueId));
    }

    if (minGames > 1) {
      params.set('minGames', String(minGames));
    }

    params.set('sortBy', sortBy);
    params.set('sortDir', 'desc');
    params.set('limit', '100');

    fetch(`/api/players?${params.toString()}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: GlobalPlayersResponse | null) => {
        if (json) {
          setData(json);
        }
      })
      .catch(() => {
        // Ignore abort / network errors
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [debouncedQuery, selectedLeagueId, minGames, sortBy, reloadTick]);

  // Fetch live summaries for "Meine Spieler"
  React.useEffect(() => {
    if (followedPlayerIds.length === 0) {
      setFollowedSummaries([]);

      return;
    }

    const controller = new AbortController();

    fetch(`/api/players/summary?ids=${followedPlayerIds.join(',')}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((rows: GlobalPlayerSummary[]) => {
        if (Array.isArray(rows)) {
          setFollowedSummaries(rows);
        }
      })
      .catch(() => {
        // Ignore
      });

    return () => controller.abort();
  }, [followedPlayerIds, reloadTick]);

  // Auto-enqueue boxscores once per visit for favorite leagues & followed team leagues not yet synced
  React.useEffect(() => {
    if (autoEnqueuedRef.current || !data) {
      return;
    }

    autoEnqueuedRef.current = true;
    const syncedSet = new Set(data.syncedLeagues.map((l) => l.leagueId));
    const candidateLeagueIds = new Set<number>(favoriteLeagueIds);

    for (const t of followedTeams) {
      if (t.leagueId && t.leagueId > 0) {
        candidateLeagueIds.add(t.leagueId);
      }
    }

    const missing = [...candidateLeagueIds]
      .filter((id) => !syncedSet.has(id))
      .slice(0, 3);

    for (const leagueId of missing) {
      fetch(`/api/players/sync-league/${leagueId}`, { method: 'POST' }).catch(
        () => {
          // Ignore background queue errors
        }
      );
    }
  }, [data, favoriteLeagueIds, followedTeams]);

  // Search leagues for 1-click boxscore sync picker
  React.useEffect(() => {
    if (!showSyncPicker) {
      return;
    }

    const trimmed = leagueSearch.trim();

    if (trimmed.length < 2) {
      setLeagueResults([]);

      return;
    }

    const controller = new AbortController();
    setIsSearchingLeagues(true);

    const timer = setTimeout(() => {
      fetch(`/api/leagues?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : []))
        .then((rows: LeagueSummary[]) => {
          if (Array.isArray(rows)) {
            setLeagueResults(rows.slice(0, 8));
          }
        })
        .catch(() => {
          // Ignore
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsSearchingLeagues(false);
          }
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [showSyncPicker, leagueSearch]);

  const handleEnqueueLeague = async (league: LeagueSummary) => {
    setSyncingLeagueIds((prev) => new Set(prev).add(league.id));

    try {
      const res = await fetch(`/api/players/sync-league/${league.id}`, {
        method: 'POST',
      });

      if (res.ok) {
        setSyncMessage(
          `Boxscores für „${league.name}“ wurden in die Sync-Queue eingereiht. Spieler erscheinen in Kürze automatisch!`
        );
        setTimeout(() => setReloadTick((t) => t + 1), 4000);
      }
    } catch {
      setSyncMessage('Boxscore-Sync konnte nicht gestartet werden.');
    } finally {
      setSyncingLeagueIds((prev) => {
        const next = new Set(prev);
        next.delete(league.id);

        return next;
      });
    }
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden overscroll-none bg-background text-foreground">
      <AppHeader
        onOpenNav={onOpenNav}
        onNavigateHome={onNavigateHome}
        lastSyncedAt={lastSyncedAt}
        backLink={{
          label: 'Radar',
          onClick: onNavigateHome,
        }}
      >
        <ShareViewButton
          ariaLabel="Spieler-Hub teilen"
          copiedToastMessage="Link zum Spieler-Hub kopiert!"
          getPayload={() => {
            const origin = getShareOrigin();

            const qs = debouncedQuery
              ? `?q=${encodeURIComponent(debouncedQuery)}`
              : '';

            return {
              title: 'Spieler & Stats – HeimspielRadar',
              text: '🏀 Spieler-Stats & Leaderboard auf HeimspielRadar',
              url: `${origin}/players${qs}`,
            };
          }}
        />
      </AppHeader>

      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-5xl space-y-5 px-3 py-4 sm:px-5 sm:py-6">
          {/* Hero Card */}
          <section className="rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-primary/5 p-4 shadow-xs sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-primary" />
                  <h1 className="text-lg font-extrabold tracking-tight sm:text-xl">
                    Spieler & Stats
                  </h1>
                </div>
                <p className="text-xs text-muted-foreground">
                  Durchsuche Spieler über alle geladenen Ligen, entdecke
                  Top-Scorer und verfolge deine Favoriten.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {data && (
                  <Badge
                    variant="secondary"
                    className="gap-1.5 font-mono text-[11px]"
                    data-testid="players-coverage-badge"
                  >
                    <Database className="h-3 w-3 text-primary" />
                    <span>
                      {data.totalCachedPlayers} Spieler ·{' '}
                      {data.totalCachedLeagues} Ligen
                    </span>
                  </Badge>
                )}

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    navigate(
                      compareIds.length > 0
                        ? `/players/compare?ids=${compareIds.join(',')}`
                        : '/players/compare'
                    )
                  }
                  data-testid="players-open-compare-btn"
                  className="gap-1.5 cursor-pointer"
                >
                  <Scale className="h-3.5 w-3.5 text-primary" />
                  <span>
                    Vergleichen{compareIds.length > 0 ? ` (${compareIds.length})` : ''}
                  </span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant={showSyncPicker ? 'default' : 'outline'}
                  onClick={() => setShowSyncPicker((v) => !v)}
                  data-testid="players-sync-league-toggle"
                  className="gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Liga nachladen</span>
                </Button>
              </div>
            </div>

            {/* Collapsible 1-Click League Boxscore Sync Picker */}
            {showSyncPicker && (
              <div className="mt-4 rounded-xl border border-border/70 bg-background/80 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    Fehlt deine Liga? Boxscores 1-Klick nachladen:
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSyncPicker(false)}
                    className="text-muted-foreground hover:text-foreground cursor-pointer"
                    aria-label="Schließen"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <input
                    type="text"
                    value={leagueSearch}
                    onChange={(e) => setLeagueSearch(e.target.value)}
                    placeholder="Liga- oder Vereinsname eingeben (z. B. Bezirksliga West)…"
                    data-testid="players-sync-league-input"
                    className="h-8 w-full rounded-lg border border-border bg-card pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                {isSearchingLeagues && (
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>Suche Ligen…</span>
                  </div>
                )}

                {leagueResults.length > 0 && (
                  <div className="divide-y divide-border/50 rounded-lg border border-border/60 bg-card">
                    {leagueResults.map((league) => {
                      const alreadySynced = data?.syncedLeagues.some(
                        (s) => s.leagueId === league.id
                      );

                      const isSyncing = syncingLeagueIds.has(league.id);

                      return (
                        <div
                          key={league.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-foreground">
                              {league.name}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              {league.verbandName} · {league.akName}
                            </div>
                          </div>

                          <Button
                            type="button"
                            size="sm"
                            variant={alreadySynced ? 'outline' : 'default'}
                            disabled={isSyncing}
                            onClick={() => handleEnqueueLeague(league)}
                            className="h-7 shrink-0 gap-1 px-2.5 text-[11px] cursor-pointer"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`}
                            />
                            <span>
                              {alreadySynced ? 'Aktualisieren' : 'Nachladen'}
                            </span>
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {syncMessage && (
                  <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                    {syncMessage}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Meine Spieler (Followed Players) */}
          {followedPlayers.length > 0 && (
            <section
              className="space-y-2.5"
              data-testid="followed-players-section"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                <span>Meine Spieler ({followedPlayers.length})</span>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {followedPlayers.map((entry) => {
                  const live = followedSummaries.find(
                    (s) => s.personId === entry.personId
                  );

                  return (
                    <div
                      key={entry.personId}
                      onClick={() => navigate(`/players/${entry.personId}`)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          navigate(`/players/${entry.personId}`);
                        }
                      }}
                      className="group flex items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/[0.04] p-3 shadow-xs transition hover:border-amber-500/60 hover:bg-amber-500/[0.08] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-extrabold text-foreground group-hover:text-primary">
                            {live?.jerseyNo ? `#${live.jerseyNo} ` : ''}
                            {live?.name ?? entry.name}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {live?.primaryTeamName ?? entry.teamName ?? 'Team'} ·{' '}
                          {live?.primaryLeagueName ?? entry.leagueName ?? 'Liga'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {live && (
                          <div className="text-right font-mono">
                            <div className="text-sm font-extrabold text-primary">
                              {live.ppg.toFixed(1)}
                            </div>
                            <div className="text-[9px] text-muted-foreground">
                              PPG ({live.games} Sp.)
                            </div>
                          </div>
                        )}
                        <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Search & Filters */}
          <section className="rounded-2xl border border-border/70 bg-card p-3.5 shadow-xs space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Spieler, Team oder Liga suchen…"
                  data-testid="players-search-input"
                  className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-8 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Suche leeren"
                    className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {data && data.syncedLeagues.length > 1 && (
                <select
                  value={selectedLeagueId === 'all' ? 'all' : String(selectedLeagueId)}
                  onChange={(e) =>
                    setSelectedLeagueId(
                      e.target.value === 'all' ? 'all' : Number(e.target.value)
                    )
                  }
                  data-testid="players-league-filter"
                  className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="all">
                    Alle geladenen Ligen ({data.syncedLeagues.length})
                  </option>
                  {data.syncedLeagues.map((l) => (
                    <option key={l.leagueId} value={l.leagueId}>
                      {l.leagueName} ({l.playerCount})
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-1 rounded-xl border border-border/70 bg-muted/50 p-1">
                {MIN_GAMES_OPTIONS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setMinGames(g)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      minGames === g
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {g === 1 ? 'Alle' : `${g}+ Sp.`}
                  </button>
                ))}
              </div>
            </div>

            {/* Sort Metric Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-muted-foreground mr-1">
                Sortieren:
              </span>
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSortBy(opt.key)}
                  data-testid={`players-sort-${opt.key}`}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    sortBy === opt.key
                      ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                      : 'border-border/70 bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          {/* Leaderboard Table */}
          <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs">
            {isLoading && !data ? (
              <div className="flex items-center justify-center gap-2 py-14 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>Lade Spieler-Statistiken…</span>
              </div>
            ) : !data || data.players.length === 0 ? (
              <div className="px-4 py-12 text-center space-y-2">
                <User className="mx-auto h-8 w-8 text-muted-foreground/50" />
                <div className="text-sm font-bold text-foreground">
                  Keine Spieler gefunden
                </div>
                <p className="mx-auto max-w-md text-xs text-muted-foreground">
                  {debouncedQuery
                    ? `Kein geladener Spieler passt zu „${debouncedQuery}“. Falls die Liga noch nicht im Cache ist, klicke oben auf „Liga nachladen“.`
                    : 'Klicke oben auf „Liga nachladen“, um Boxscores deiner Lieblingsliga in den Suchindex zu laden.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table
                  className="w-full min-w-[640px] text-left text-xs"
                  data-testid="players-leaderboard-table"
                >
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="py-2.5 pl-3 pr-1.5 font-semibold">#</th>
                      <th className="px-1.5 py-2.5 text-center font-semibold">
                        ★
                      </th>
                      <th className="px-2 py-2.5 font-semibold">Spieler</th>
                      <th className="px-2 py-2.5 text-center font-semibold">
                        Sp
                      </th>
                      <th className="px-2 py-2.5 text-right font-semibold">
                        PPG
                      </th>
                      <th className="px-2 py-2.5 text-right font-semibold">
                        3er/Sp
                      </th>
                      <th className="px-2 py-2.5 text-right font-semibold">
                        FW%
                      </th>
                      <th className="px-2 py-2.5 text-right font-semibold">
                        EFF/Sp
                      </th>
                      <th className="py-2.5 pl-2 pr-3 text-right font-semibold">
                        PF/Sp
                      </th>
                      <th className="py-2.5 pl-1 pr-3 text-center font-semibold">
                        Vgl.
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {data.players.map((player, idx) => {
                      const starred = isFollowingPlayer(player.personId);
                      const compared = isInCompare(player.personId);

                      return (
                        <tr
                          key={player.personId}
                          data-testid={`player-row-${player.personId}`}
                          onClick={() => navigate(`/players/${player.personId}`)}
                          className={`group transition-colors hover:bg-muted/35 cursor-pointer ${
                            starred ? 'bg-amber-500/[0.04]' : ''
                          }`}
                        >
                          <td className="py-2.5 pl-3 pr-1.5 font-mono text-[11px] font-bold text-muted-foreground">
                            {idx + 1}
                          </td>

                          <td className="px-1.5 py-2.5 text-center">
                            <button
                              type="button"
                              aria-label={
                                starred
                                  ? `${player.name} nicht mehr merken`
                                  : `${player.name} merken`
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFollowPlayer({
                                  personId: player.personId,
                                  name: player.name,
                                  teamName: player.primaryTeamName,
                                  leagueName: player.primaryLeagueName,
                                });
                              }}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-muted cursor-pointer"
                            >
                              <Star
                                className={`h-3.5 w-3.5 ${
                                  starred
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-muted-foreground/50 hover:text-amber-500'
                                }`}
                              />
                            </button>
                          </td>

                          <td className="px-2 py-2.5">
                            <div className="flex items-center gap-1.5">
                              {player.jerseyNo && (
                                <span className="inline-flex h-5 min-w-[22px] items-center justify-center rounded bg-muted px-1 font-mono text-[10px] font-bold text-muted-foreground">
                                  #{player.jerseyNo}
                                </span>
                              )}
                              <span className="font-bold text-foreground group-hover:text-primary">
                                {player.name}
                              </span>
                              {player.competitionsCount > 1 && (
                                <Badge
                                  variant="outline"
                                  className="px-1 py-0 text-[9px] font-semibold"
                                >
                                  {player.competitionsCount} Wettb.
                                </Badge>
                              )}
                            </div>
                            <div className="mt-0.5 text-[10px] text-muted-foreground">
                              {player.primaryTeamName} ·{' '}
                              {player.primaryLeagueName}
                            </div>
                          </td>

                          <td className="px-2 py-2.5 text-center font-mono text-muted-foreground">
                            {player.games}
                          </td>

                          <td className="px-2 py-2.5 text-right font-mono font-extrabold text-primary">
                            {player.ppg.toFixed(1)}
                          </td>

                          <td className="px-2 py-2.5 text-right font-mono font-semibold text-foreground">
                            {player.threePg.toFixed(1)}
                          </td>

                          <td className="px-2 py-2.5 text-right font-mono text-foreground">
                            {player.ftAtt > 0
                              ? `${player.ftPct.toFixed(0)}%`
                              : '–'}
                          </td>

                          <td className="px-2 py-2.5 text-right font-mono font-semibold text-foreground">
                            {player.effPg.toFixed(1)}
                          </td>

                          <td className="py-2.5 pl-2 pr-3 text-right font-mono text-muted-foreground">
                            {player.foulsPg.toFixed(1)}
                          </td>

                          <td className="py-2.5 pl-1 pr-3 text-center">
                            <button
                              type="button"
                              aria-label={
                                compared
                                  ? `${player.name} aus Vergleich entfernen`
                                  : `${player.name} vergleichen`
                              }
                              data-testid={`player-compare-toggle-${player.personId}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleComparePlayer({
                                  personId: player.personId,
                                  name: player.name,
                                  teamName: player.primaryTeamName,
                                });
                              }}
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-md border transition cursor-pointer ${
                                compared
                                  ? 'border-primary bg-primary text-primary-foreground'
                                  : 'border-border/60 bg-background text-muted-foreground hover:border-primary/50 hover:text-primary'
                              }`}
                            >
                              <Scale className="h-3 w-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
