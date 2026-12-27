import * as React from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Filter,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import type { LeagueSummary } from '@heimspielradar/shared-types';
import { AppHeader } from '@/components/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ShareViewButton } from '@/components/ui/ShareViewButton';
import type { LocationReference } from '@/lib/geo-utils';
import { useFollowedTeams } from '@/lib/followed-teams-storage';
import { useLeagueFavorites } from '@/lib/league-favorites-storage';
import { getLeagueHubShareUrl } from '@/lib/share-utils';
import { useLeaguesDirectory } from '@/lib/use-league-stats';

export interface LeagueHubViewProps {
  location: LocationReference;
  radiusKm: number;
  lastSyncedAt?: string | null;
  onNavigateHome: () => void;
  onOpenNav: () => void;
  navigate: (path: string) => void;
}

function extractDistinctSorted(
  leagues: LeagueSummary[],
  selector: (league: LeagueSummary) => string | undefined,
): string[] {
  const values = new Set<string>();

  for (const league of leagues) {
    const val = selector(league)?.trim();

    if (val) {
      values.add(val);
    }
  }

  return Array.from(values).sort((a, b) => a.localeCompare(b, 'de'));
}

interface LeagueCardProps {
  league: LeagueSummary;
  isStarred: boolean;
  onToggleStar: (leagueId: number) => void;
  onOpenLeague: (leagueId: number) => void;
  compact?: boolean;
}

function LeagueCard({
  league,
  isStarred,
  onToggleStar,
  onOpenLeague,
  compact = false,
}: LeagueCardProps) {
  const handleStarClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onToggleStar(league.id);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid={`league-card-${league.id}`}
      onClick={() => onOpenLeague(league.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenLeague(league.id);
        }
      }}
      className={`group flex items-start justify-between gap-3 rounded-2xl border border-border/70 bg-card text-left shadow-xs transition hover:border-primary/50 hover:bg-card/90 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-start gap-2">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
            <Trophy className="h-3.5 w-3.5" />
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-bold text-foreground group-hover:text-primary transition-colors">
              {league.name}
            </h3>

            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
              {league.verbandName && (
                <span className="truncate max-w-[220px]">{league.verbandName}</span>
              )}

              {league.seasonName && (
                <span className="font-mono text-[10px] opacity-80">
                  Saison {league.seasonName}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {league.skName && (
            <Badge
              variant="secondary"
              className="px-2 py-0 text-[10px] font-semibold"
            >
              {league.skName}
            </Badge>
          )}

          {league.akName && (
            <Badge
              variant="outline"
              className="px-2 py-0 text-[10px] font-medium"
            >
              {league.akName}
            </Badge>
          )}

          {league.geschlecht && (
            <Badge
              variant="outline"
              className="px-2 py-0 text-[10px] font-medium"
            >
              {league.geschlecht}
            </Badge>
          )}

          {league.nearestDistanceKm != null && (
            <Badge
              variant="outline"
              className="gap-1 border-emerald-500/35 bg-emerald-500/10 px-2 py-0 text-[10px] font-mono text-emerald-600 dark:text-emerald-400"
            >
              <MapPin className="h-2.5 w-2.5" />
              {league.nearestDistanceKm.toFixed(1)} km
            </Badge>
          )}

          {league.matchCount != null && league.matchCount > 0 && (
            <span className="ml-auto font-mono text-[10px] text-muted-foreground">
              {league.matchCount} Spiele
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end justify-between self-stretch gap-2">
        <button
          type="button"
          onClick={handleStarClick}
          data-testid={`league-star-${league.id}`}
          aria-label={
            isStarred
              ? `${league.name} aus Favoriten entfernen`
              : `${league.name} als Favorit merken`
          }
          aria-pressed={isStarred}
          className={`flex h-8 w-8 items-center justify-center rounded-lg border transition cursor-pointer ${
            isStarred
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-500 hover:bg-amber-500/25'
              : 'border-border/60 bg-muted/30 text-muted-foreground hover:border-border hover:text-amber-500'
          }`}
        >
          <Star
            className={`h-4 w-4 ${isStarred ? 'fill-amber-400 text-amber-500' : ''}`}
          />
        </button>

        <ChevronRight className="h-4 w-4 text-muted-foreground opacity-50 transition group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" />
      </div>
    </div>
  );
}

export function LeagueHubView({
  location,
  radiusKm,
  lastSyncedAt,
  onNavigateHome,
  onOpenNav,
  navigate,
}: LeagueHubViewProps) {
  const initialQuery = React.useMemo(() => {
    if (typeof window === 'undefined') {
      return '';
    }

    return new URLSearchParams(window.location.search).get('q')?.trim() ?? '';
  }, []);

  const [searchInput, setSearchInput] = React.useState<string>(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = React.useState<string>(initialQuery);
  const [selectedVerband, setSelectedVerband] = React.useState<string>('');
  const [selectedGender, setSelectedGender] = React.useState<string>('');
  const [selectedAgeClass, setSelectedAgeClass] = React.useState<string>('');
  const [selectedSkillLevel, setSelectedSkillLevel] = React.useState<string>('');
  const [isNearbyExpanded, setIsNearbyExpanded] = React.useState<boolean>(true);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 220);

    return () => clearTimeout(timer);
  }, [searchInput]);

  // Keep ?q= in sync with the URL so hub searches are directly shareable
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

  const { favoriteIds, recentIds, isFavorite, toggleFavorite } =
    useLeagueFavorites();

  const { followedTeams } = useFollowedTeams();

  const {
    leagues: allLeagues,
    isLoading: isDirectoryLoading,
    isFallback,
  } = useLeaguesDirectory({
    q: debouncedQuery || undefined,
  });

  const { leagues: nearbyLeagues, isLoading: isNearbyLoading } =
    useLeaguesDirectory({
      lat: location.lat,
      lng: location.lng,
      radiusKm,
    });

  // Merge nearest distance info into main directory leagues for rich badges
  const distanceByLeagueId = React.useMemo(() => {
    const map = new Map<number, number>();

    for (const item of nearbyLeagues) {
      if (item.nearestDistanceKm != null) {
        map.set(item.id, item.nearestDistanceKm);
      }
    }

    return map;
  }, [nearbyLeagues]);

  const enrichedLeagues = React.useMemo<LeagueSummary[]>(() => {
    return allLeagues.map((league) => {
      const dist = league.nearestDistanceKm ?? distanceByLeagueId.get(league.id) ?? null;

      return {
        ...league,
        nearestDistanceKm: dist,
      };
    });
  }, [allLeagues, distanceByLeagueId]);

  const leagueById = React.useMemo(() => {
    const map = new Map<number, LeagueSummary>();

    for (const league of enrichedLeagues) {
      map.set(league.id, league);
    }

    for (const league of nearbyLeagues) {
      if (!map.has(league.id)) {
        map.set(league.id, league);
      }
    }

    return map;
  }, [enrichedLeagues, nearbyLeagues]);

  // Cascade filter options: Verband -> Geschlecht -> Altersklasse -> Spielklasse
  const verbaende = React.useMemo(
    () => extractDistinctSorted(enrichedLeagues, (l) => l.verbandName),
    [enrichedLeagues],
  );

  const afterVerband = React.useMemo(() => {
    if (!selectedVerband) {
      return enrichedLeagues;
    }

    return enrichedLeagues.filter((l) => l.verbandName === selectedVerband);
  }, [enrichedLeagues, selectedVerband]);

  const genders = React.useMemo(
    () => extractDistinctSorted(afterVerband, (l) => l.geschlecht),
    [afterVerband],
  );

  const afterGender = React.useMemo(() => {
    if (!selectedGender) {
      return afterVerband;
    }

    return afterVerband.filter((l) => l.geschlecht === selectedGender);
  }, [afterVerband, selectedGender]);

  const ageClasses = React.useMemo(
    () => extractDistinctSorted(afterGender, (l) => l.akName),
    [afterGender],
  );

  const afterAgeClass = React.useMemo(() => {
    if (!selectedAgeClass) {
      return afterGender;
    }

    return afterGender.filter((l) => l.akName === selectedAgeClass);
  }, [afterGender, selectedAgeClass]);

  const skillLevels = React.useMemo(
    () => extractDistinctSorted(afterAgeClass, (l) => l.skName),
    [afterAgeClass],
  );

  const isSearchPending = searchInput.trim() !== debouncedQuery;
  const isResultsLoading = isDirectoryLoading || isSearchPending;

  const filteredLeagues = React.useMemo(() => {
    return afterAgeClass.filter((league) => {
      if (selectedSkillLevel && league.skName !== selectedSkillLevel) {
        return false;
      }

      return true;
    });
  }, [afterAgeClass, selectedSkillLevel]);

  // Reset downstream cascade selections if no longer valid
  React.useEffect(() => {
    if (selectedGender && !genders.includes(selectedGender)) {
      setSelectedGender('');
    }
  }, [genders, selectedGender]);

  React.useEffect(() => {
    if (selectedAgeClass && !ageClasses.includes(selectedAgeClass)) {
      setSelectedAgeClass('');
    }
  }, [ageClasses, selectedAgeClass]);

  React.useEffect(() => {
    if (selectedSkillLevel && !skillLevels.includes(selectedSkillLevel)) {
      setSelectedSkillLevel('');
    }
  }, [skillLevels, selectedSkillLevel]);

  const favoriteLeagues = React.useMemo(() => {
    const list: LeagueSummary[] = [];

    for (const id of favoriteIds) {
      const found = leagueById.get(id);

      if (found) {
        list.push(found);
      }
    }

    return list;
  }, [favoriteIds, leagueById]);

  const recentLeagues = React.useMemo(() => {
    const list: LeagueSummary[] = [];

    for (const id of recentIds) {
      const found = leagueById.get(id);

      if (found) {
        list.push(found);
      }
    }

    return list;
  }, [recentIds, leagueById]);

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      selectedVerband ||
      selectedGender ||
      selectedAgeClass ||
      selectedSkillLevel,
  );

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setSelectedVerband('');
    setSelectedGender('');
    setSelectedAgeClass('');
    setSelectedSkillLevel('');
  };

  const handleOpenLeague = (leagueId: number) => {
    navigate(`/leagues/${leagueId}`);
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
          ariaLabel="Ligen & Stats Hub teilen"
          copiedToastMessage="Link zum Ligen-Hub in die Zwischenablage kopiert!"
          getPayload={() => {
            const activeQuery = searchInput.trim();
            const url = getLeagueHubShareUrl(activeQuery);

            return {
              title: activeQuery
                ? `Suche „${activeQuery}“ – Ligen & Stats – HeimspielRadar`
                : 'Ligen & Stats Hub – HeimspielRadar',
              text: activeQuery
                ? `🏀 Ligen & Teams für „${activeQuery}“ auf HeimspielRadar`
                : '🏀 Tabellen, Spielpläne & Statistiken auf HeimspielRadar',
              url,
            };
          }}
        />
      </AppHeader>

      <main className="flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-6 pb-10">
          {/* Sports-App Hero Header */}
          <section className="rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-primary/5 p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                  <Trophy className="h-3 w-3" />
                  <span>Ligen & Stats Hub</span>
                </div>

                <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                  Tabellen, Spielpläne & Statistiken
                </h1>

                <p className="max-w-2xl text-xs text-muted-foreground sm:text-sm">
                  Entdecke Ligen in deiner Region, pinne deine Favoriten an und analysiere
                  Tabellenverläufe, Wurfquoten und Team-Profile.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-2 text-center">
                  <div className="font-mono text-base font-extrabold text-foreground">
                    {enrichedLeagues.length}
                  </div>
                  <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Ligen
                  </div>
                </div>

                <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-2 text-center">
                  <div className="font-mono text-base font-extrabold text-amber-500">
                    {favoriteLeagues.length}
                  </div>
                  <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Favoriten
                  </div>
                </div>
              </div>
            </div>

            {isFallback && (
              <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                Offline- / Demo-Ansicht aktiv – es werden Beispieldaten angezeigt.
              </div>
            )}
          </section>

          {/* Search & Cascade Filters */}
          <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-3">
            {/* Search Input */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Liga oder Team suchen..."
                aria-label="Liga oder Team suchen"
                data-testid="league-hub-search"
                className="h-10 w-full rounded-xl border border-border/80 bg-background pl-9 pr-9 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              />

              {isResultsLoading && searchInput.trim().length > 0 && (
                <Loader2
                  className="pointer-events-none absolute right-9 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-primary"
                  aria-hidden="true"
                />
              )}

              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedQuery('');
                  }}
                  aria-label="Suche leeren"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Cascade Selects: Verband, Geschlecht, Altersklasse, Spielklasse */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Verband
                </span>
                <select
                  value={selectedVerband}
                  onChange={(e) => setSelectedVerband(e.target.value)}
                  data-testid="league-filter-verband"
                  className="h-9 w-full rounded-lg border border-border/80 bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  <option value="">Alle Verbände ({verbaende.length})</option>
                  {verbaende.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Geschlecht
                </span>
                <select
                  value={selectedGender}
                  onChange={(e) => setSelectedGender(e.target.value)}
                  data-testid="league-filter-gender"
                  className="h-9 w-full rounded-lg border border-border/80 bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  <option value="">Alle ({genders.length})</option>
                  {genders.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Altersklasse
                </span>
                <select
                  value={selectedAgeClass}
                  onChange={(e) => setSelectedAgeClass(e.target.value)}
                  data-testid="league-filter-age"
                  className="h-9 w-full rounded-lg border border-border/80 bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  <option value="">Alle ({ageClasses.length})</option>
                  {ageClasses.map((ak) => (
                    <option key={ak} value={ak}>
                      {ak}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Spielklasse
                </span>
                <select
                  value={selectedSkillLevel}
                  onChange={(e) => setSelectedSkillLevel(e.target.value)}
                  data-testid="league-filter-skill"
                  className="h-9 w-full rounded-lg border border-border/80 bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  <option value="">Alle ({skillLevels.length})</option>
                  {skillLevels.map((sk) => (
                    <option key={sk} value={sk}>
                      {sk}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {hasActiveFilters && (
              <div className="flex items-center justify-between border-t border-border/50 pt-2.5">
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Filter className="h-3.5 w-3.5 text-primary" />
                  {isResultsLoading ? (
                    <span>Suche Ligen & Teams...</span>
                  ) : (
                    <span>
                      <strong className="text-foreground">
                        {filteredLeagues.length}
                      </strong>{' '}
                      passende {filteredLeagues.length === 1 ? 'Liga' : 'Ligen'}
                    </span>
                  )}
                </span>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetFilters}
                  className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  <RotateCcw className="h-3 w-3" />
                  Filter zurücksetzen
                </Button>
              </div>
            )}
          </section>

          {/* Section 0: Meine Teams Kompakt-Streifen */}
          {followedTeams.length > 0 && !hasActiveFilters && (
            <section
              className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-3.5 space-y-2.5"
              data-testid="league-hub-my-teams-strip"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Meine Teams
                  </h2>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {followedTeams.length}
                  </Badge>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/teams')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                >
                  <span>Alle Teams</span>
                  <ChevronRight className="h-3 w-3" />
                </button>
              </div>

              <div className="flex gap-2 overflow-x-auto pb-0.5">
                {followedTeams.map((team) => (
                  <button
                    key={`hub-team-${team.teamId}`}
                    type="button"
                    onClick={() => navigate(`/teams/${team.teamId}`)}
                    data-testid={`league-hub-my-team-${team.teamId}`}
                    className="flex shrink-0 items-center gap-2 rounded-xl border border-border/70 bg-card px-3 py-2 text-left shadow-xs transition hover:border-primary/50 hover:bg-muted/40 cursor-pointer"
                  >
                    <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-foreground whitespace-nowrap">
                        {team.name}
                      </div>
                      {team.leagueName && (
                        <div className="text-[10px] text-muted-foreground whitespace-nowrap">
                          {team.leagueName}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Section 1: Favoriten-Ligen */}
          {favoriteLeagues.length > 0 && !hasActiveFilters && (
            <section className="space-y-3" data-testid="league-favorites-section">
              <div className="flex items-center gap-2">
                <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                <h2 className="text-sm font-bold text-foreground">
                  Favoriten-Ligen
                </h2>
                <Badge variant="secondary" className="text-[10px] font-mono">
                  {favoriteLeagues.length}
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {favoriteLeagues.map((league) => (
                  <LeagueCard
                    key={`fav-${league.id}`}
                    league={league}
                    isStarred={true}
                    onToggleStar={toggleFavorite}
                    onOpenLeague={handleOpenLeague}
                    compact
                  />
                ))}
              </div>
            </section>
          )}

          {/* Section 2: Zuletzt angesehen */}
          {recentLeagues.length > 0 && !hasActiveFilters && (
            <section className="space-y-3" data-testid="league-recent-section">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold text-foreground">
                  Zuletzt angesehen
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {recentLeagues.map((league) => (
                  <LeagueCard
                    key={`recent-${league.id}`}
                    league={league}
                    isStarred={isFavorite(league.id)}
                    onToggleStar={toggleFavorite}
                    onOpenLeague={handleOpenLeague}
                    compact
                  />
                ))}
              </div>
            </section>
          )}

          {/* Section 3: Ligen in meiner Nähe (Collapsible) */}
          {!hasActiveFilters && (
            <section
              className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4"
              data-testid="league-nearby-section"
            >
              <button
                type="button"
                onClick={() => setIsNearbyExpanded((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
                aria-expanded={isNearbyExpanded}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <MapPin className="h-4 w-4" />
                  </div>

                  <div>
                    <h2 className="text-sm font-bold text-foreground">
                      Ligen in meiner Nähe
                    </h2>
                    <p className="text-[11px] text-muted-foreground">
                      Standort: {location.name} · Umkreis {radiusKm} km
                    </p>
                  </div>

                  <Badge
                    variant="outline"
                    className="border-emerald-500/30 bg-background/70 font-mono text-[10px]"
                  >
                    {isNearbyLoading ? '...' : nearbyLeagues.length}
                  </Badge>
                </div>

                <span className="rounded-lg p-1 text-muted-foreground">
                  {isNearbyExpanded ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </span>
              </button>

              {isNearbyExpanded && (
                <div className="mt-3">
                  {isNearbyLoading ? (
                    <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                      <span>Suche Ligen im Umkreis von {radiusKm} km...</span>
                    </div>
                  ) : nearbyLeagues.length === 0 ? (
                    <p className="py-2 text-xs text-muted-foreground">
                      Keine Ligen im aktuellen Umkreis von {radiusKm} km gefunden.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {nearbyLeagues.slice(0, 6).map((league) => (
                        <LeagueCard
                          key={`nearby-${league.id}`}
                          league={league}
                          isStarred={isFavorite(league.id)}
                          onToggleStar={toggleFavorite}
                          onOpenLeague={handleOpenLeague}
                          compact
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Section 4: Alle Ligen */}
          <section className="space-y-3" data-testid="league-all-section">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold text-foreground">
                  {hasActiveFilters ? 'Suchergebnisse' : 'Alle Ligen'}
                </h2>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {isResultsLoading ? '...' : filteredLeagues.length}
                </Badge>
              </div>
            </div>

            {isResultsLoading ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-border/60 bg-card py-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>
                  {searchInput.trim()
                    ? 'Suche Ligen & Teams...'
                    : 'Ligenverzeichnis wird geladen...'}
                </span>
              </div>
            ) : filteredLeagues.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-card/40 px-4 py-12 text-center">
                <Trophy className="mb-2 h-8 w-8 text-muted-foreground/50" />
                <p className="text-sm font-semibold text-foreground">
                  Keine Ligen gefunden
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Passe deine Suchanfrage oder Filterkriterien an.
                </p>

                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleResetFilters}
                    className="mt-4"
                  >
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                    Alle Filter zurücksetzen
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {filteredLeagues.map((league) => (
                  <LeagueCard
                    key={`all-${league.id}`}
                    league={league}
                    isStarred={isFavorite(league.id)}
                    onToggleStar={toggleFavorite}
                    onOpenLeague={handleOpenLeague}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
