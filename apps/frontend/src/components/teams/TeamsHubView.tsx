import * as React from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Filter,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  Star,
  Users,
  X,
} from 'lucide-react';
import type { TeamMatchSnippet, TeamSummary } from '@heimspielradar/shared-types';
import { AppHeader } from '@/components/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ShareViewButton } from '@/components/ui/ShareViewButton';
import { formatDisplayDate } from '@/lib/date-utils';
import { useFollowedTeams } from '@/lib/followed-teams-storage';
import type { LocationReference } from '@/lib/geo-utils';
import { getTeamsHubShareUrl } from '@/lib/share-utils';
import { useTeamsDirectory, useTeamSummaries } from '@/lib/use-league-stats';
import { FollowTeamButton } from './FollowTeamButton';
import { TeamPushSettingsPopover } from './TeamPushSettingsPopover';

export interface TeamsHubViewProps {
  location: LocationReference;
  radiusKm: number;
  lastSyncedAt?: string | null;
  onNavigateHome: () => void;
  onOpenNav: () => void;
  navigate: (path: string) => void;
}

function extractDistinctSorted(
  teams: TeamSummary[],
  selector: (team: TeamSummary) => string | null | undefined,
): string[] {
  const values = new Set<string>();

  for (const team of teams) {
    const val = selector(team)?.trim();

    if (val) {
      values.add(val);
    }
  }

  return Array.from(values).sort((a, b) => a.localeCompare(b, 'de'));
}

function MatchLine({
  label,
  snippet,
}: {
  label: string;
  snippet: TeamMatchSnippet | null;
}) {
  if (!snippet) {
    return null;
  }

  return (
    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <Calendar className="h-3 w-3 shrink-0 text-primary" />
      <span className="font-semibold">{label}:</span>
      <span className="truncate">
        {snippet.isHome ? 'vs.' : '@'} {snippet.opponentShortName}
        {snippet.result ? ` · ${snippet.result}` : ''}
        {snippet.kickoffDate
          ? ` · ${formatDisplayDate(snippet.kickoffDate)}`
          : ''}
      </span>
    </div>
  );
}

interface TeamCardProps {
  team: TeamSummary;
  onOpenTeam: (teamId: number) => void;
  showPushButton?: boolean;
}

function TeamCard({ team, onOpenTeam, showPushButton = false }: TeamCardProps) {
  const standing = team.standing;
  const hasCup = team.competitions.length > 1;
  const league = team.primaryLeague;

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid={`team-card-${team.teamId}`}
      onClick={() => onOpenTeam(team.teamId)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenTeam(team.teamId);
        }
      }}
      className="group flex items-start justify-between gap-3 rounded-2xl border border-border/70 bg-card p-4 text-left shadow-xs transition hover:border-primary/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
    >
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-start gap-2">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
            <Users className="h-3.5 w-3.5" />
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-bold text-foreground transition-colors group-hover:text-primary">
              {team.name}
            </h3>
            <p className="truncate text-[11px] text-muted-foreground">
              {league.name}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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

          {hasCup && (
            <Badge
              variant="outline"
              className="border-amber-500/40 bg-amber-500/10 px-2 py-0 text-[10px] font-semibold text-amber-600 dark:text-amber-400"
            >
              + Pokal
            </Badge>
          )}

          {team.nearestDistanceKm != null && (
            <Badge
              variant="outline"
              className="gap-1 border-emerald-500/35 bg-emerald-500/10 px-2 py-0 font-mono text-[10px] text-emerald-600 dark:text-emerald-400"
            >
              <MapPin className="h-2.5 w-2.5" />
              {team.nearestDistanceKm.toFixed(1)} km
            </Badge>
          )}
        </div>

        {standing && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-foreground">
            <span className="font-bold">#{standing.rank ?? '–'}</span>
            <span>
              {standing.wins}-{standing.losses}
            </span>
            <span className="text-muted-foreground">
              {standing.ppg.toFixed(1)} PPG
            </span>

            <span className="flex items-center gap-0.5">
              {standing.form.slice(-5).map((f, i) => (
                <span
                  key={`${team.teamId}-form-${i}`}
                  className={`inline-flex h-4 w-4 items-center justify-center rounded text-[9px] font-bold ${
                    f === 'W'
                      ? 'bg-emerald-500/20 text-emerald-500'
                      : 'bg-rose-500/20 text-rose-500'
                  }`}
                >
                  {f}
                </span>
              ))}
            </span>
          </div>
        )}

        <MatchLine label="Nächstes" snippet={team.nextMatch} />
        <MatchLine label="Zuletzt" snippet={team.lastMatch} />
      </div>

      <div className="flex shrink-0 flex-col items-end justify-between self-stretch gap-2">
        <div className="flex items-center gap-1.5">
          {showPushButton && (
            <TeamPushSettingsPopover
              teamId={team.teamId}
              teamName={team.name}
              size="icon"
            />
          )}

          <FollowTeamButton
            team={{
              teamId: team.teamId,
              name: team.name,
              leagueId: team.primaryLeague.id,
              leagueName: team.primaryLeague.name,
            }}
            size="icon"
          />
        </div>

        <ChevronRight className="h-4 w-4 text-muted-foreground opacity-50 transition group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" />
      </div>
    </div>
  );
}

const SELECT_CLASS =
  'h-9 w-full rounded-lg border border-border/80 bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50';

const LABEL_CLASS =
  'block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground';

export function TeamsHubView({
  location,
  radiusKm,
  lastSyncedAt,
  onNavigateHome,
  onOpenNav,
  navigate,
}: TeamsHubViewProps) {
  const initialQuery = React.useMemo(() => {
    if (typeof window === 'undefined') {
      return '';
    }

    return new URLSearchParams(window.location.search).get('q')?.trim() ?? '';
  }, []);

  const [searchInput, setSearchInput] = React.useState<string>(initialQuery);

  const [debouncedQuery, setDebouncedQuery] =
    React.useState<string>(initialQuery);

  const [selectedVerband, setSelectedVerband] = React.useState<string>('');
  const [selectedGender, setSelectedGender] = React.useState<string>('');
  const [selectedAgeClass, setSelectedAgeClass] = React.useState<string>('');

  const [selectedSkillLevel, setSelectedSkillLevel] =
    React.useState<string>('');

  const [isNearbyExpanded, setIsNearbyExpanded] = React.useState<boolean>(true);

  const { followedTeams, followedTeamIds } = useFollowedTeams();

  const { teams: followedSummaries, isLoading: isFollowedLoading } =
    useTeamSummaries(followedTeamIds);

  const followedSummaryById = React.useMemo(() => {
    const map = new Map<number, TeamSummary>();

    for (const item of followedSummaries) {
      map.set(item.teamId, item);
    }

    return map;
  }, [followedSummaries]);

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

  const {
    teams: allTeams,
    isLoading: isDirectoryLoading,
    isFallback,
  } = useTeamsDirectory({
    q: debouncedQuery || undefined,
  });

  const { teams: nearbyTeams, isLoading: isNearbyLoading } = useTeamsDirectory({
    lat: location.lat,
    lng: location.lng,
    radiusKm,
    limit: 12,
  });

  const distanceByTeamId = React.useMemo(() => {
    const map = new Map<number, number>();

    for (const item of nearbyTeams) {
      if (item.nearestDistanceKm != null) {
        map.set(item.teamId, item.nearestDistanceKm);
      }
    }

    return map;
  }, [nearbyTeams]);

  const enrichedTeams = React.useMemo<TeamSummary[]>(
    () =>
      allTeams.map((team) => ({
        ...team,
        nearestDistanceKm:
          team.nearestDistanceKm ?? distanceByTeamId.get(team.teamId) ?? null,
      })),
    [allTeams, distanceByTeamId],
  );

  // Cascade filter options: Verband -> Geschlecht -> Altersklasse -> Spielklasse
  const verbaende = React.useMemo(
    () => extractDistinctSorted(enrichedTeams, (t) => t.primaryLeague.verbandName),
    [enrichedTeams],
  );

  const afterVerband = React.useMemo(
    () =>
      selectedVerband
        ? enrichedTeams.filter(
            (t) => t.primaryLeague.verbandName === selectedVerband,
          )
        : enrichedTeams,
    [enrichedTeams, selectedVerband],
  );

  const genders = React.useMemo(
    () => extractDistinctSorted(afterVerband, (t) => t.primaryLeague.geschlecht),
    [afterVerband],
  );

  const afterGender = React.useMemo(
    () =>
      selectedGender
        ? afterVerband.filter((t) => t.primaryLeague.geschlecht === selectedGender)
        : afterVerband,
    [afterVerband, selectedGender],
  );

  const ageClasses = React.useMemo(
    () => extractDistinctSorted(afterGender, (t) => t.primaryLeague.akName),
    [afterGender],
  );

  const afterAgeClass = React.useMemo(
    () =>
      selectedAgeClass
        ? afterGender.filter((t) => t.primaryLeague.akName === selectedAgeClass)
        : afterGender,
    [afterGender, selectedAgeClass],
  );

  const skillLevels = React.useMemo(
    () => extractDistinctSorted(afterAgeClass, (t) => t.primaryLeague.skName),
    [afterAgeClass],
  );

  const filteredTeams = React.useMemo(
    () =>
      selectedSkillLevel
        ? afterAgeClass.filter(
            (t) => t.primaryLeague.skName === selectedSkillLevel,
          )
        : afterAgeClass,
    [afterAgeClass, selectedSkillLevel],
  );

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

  // Pending debounce counts as loading, so no false empty-state flashes
  const isSearchPending = searchInput.trim() !== debouncedQuery;
  const isResultsLoading = isDirectoryLoading || isSearchPending;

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

  const handleOpenTeam = (teamId: number) => {
    navigate(`/teams/${teamId}`);
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden overscroll-none bg-background text-foreground">
      <AppHeader
        onOpenNav={onOpenNav}
        onNavigateHome={onNavigateHome}
        lastSyncedAt={lastSyncedAt}
        backLink={{ label: 'Radar', onClick: onNavigateHome }}
      >
        <ShareViewButton
          ariaLabel="Teams-Hub teilen"
          copiedToastMessage="Link zum Teams-Hub in die Zwischenablage kopiert!"
          getPayload={() => {
            const activeQuery = searchInput.trim();

            return {
              title: activeQuery
                ? `Teams „${activeQuery}“ – HeimspielRadar`
                : 'Teams – HeimspielRadar',
              text: activeQuery
                ? `🏀 Teams für „${activeQuery}“ auf HeimspielRadar`
                : '🏀 Alle Teams, Tabellen & Statistiken auf HeimspielRadar',
              url: getTeamsHubShareUrl(activeQuery),
            };
          }}
        />
      </AppHeader>

      <main className="flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-6 pb-10">
          <section
            className="rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-primary/5 p-5 shadow-xs"
            data-testid="teams-hub-hero"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                  <Users className="h-3 w-3" />
                  <span>Teams</span>
                </div>

                <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                  Teams entdecken & analysieren
                </h1>

                <p className="max-w-2xl text-xs text-muted-foreground sm:text-sm">
                  Finde Teams in deiner Nähe, vergleiche Form, Tabellenplatz und
                  Viertel-Analysen – ligaübergreifend inkl. Pokalwettbewerben.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-2 text-center">
                  <div className="font-mono text-base font-extrabold text-foreground">
                    {enrichedTeams.length}
                  </div>
                  <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Teams
                  </div>
                </div>

                <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-2 text-center">
                  <div className="font-mono text-base font-extrabold text-amber-500">
                    {followedTeams.length}
                  </div>
                  <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Meine Teams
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

          <section className="space-y-3 rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Team suchen..."
                aria-label="Team suchen"
                data-testid="teams-hub-search"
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

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1">
                <span className={LABEL_CLASS}>Verband</span>
                <select
                  value={selectedVerband}
                  onChange={(e) => setSelectedVerband(e.target.value)}
                  data-testid="teams-filter-verband"
                  className={SELECT_CLASS}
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
                <span className={LABEL_CLASS}>Geschlecht</span>
                <select
                  value={selectedGender}
                  onChange={(e) => setSelectedGender(e.target.value)}
                  data-testid="teams-filter-gender"
                  className={SELECT_CLASS}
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
                <span className={LABEL_CLASS}>Altersklasse</span>
                <select
                  value={selectedAgeClass}
                  onChange={(e) => setSelectedAgeClass(e.target.value)}
                  data-testid="teams-filter-age"
                  className={SELECT_CLASS}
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
                <span className={LABEL_CLASS}>Spielklasse</span>
                <select
                  value={selectedSkillLevel}
                  onChange={(e) => setSelectedSkillLevel(e.target.value)}
                  data-testid="teams-filter-skill"
                  className={SELECT_CLASS}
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
                    <span>Suche Teams...</span>
                  ) : (
                    <span>
                      <strong className="text-foreground">
                        {filteredTeams.length}
                      </strong>{' '}
                      passende {filteredTeams.length === 1 ? 'Team' : 'Teams'}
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

          {followedTeams.length > 0 && !hasActiveFilters && (
            <section
              className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3"
              data-testid="my-teams-section"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                  <h2 className="text-sm font-bold text-foreground">
                    Meine Teams
                  </h2>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {followedTeams.length}
                  </Badge>
                </div>

                {isFollowedLoading && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {followedTeams.map((record) => {
                  const summary = followedSummaryById.get(record.teamId);

                  if (summary) {
                    return (
                      <TeamCard
                        key={`followed-${record.teamId}`}
                        team={summary}
                        onOpenTeam={handleOpenTeam}
                        showPushButton
                      />
                    );
                  }

                  return (
                    <div
                      key={`followed-${record.teamId}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenTeam(record.teamId)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleOpenTeam(record.teamId);
                        }
                      }}
                      data-testid={`my-team-card-${record.teamId}`}
                      className="group flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3.5 shadow-xs transition hover:border-primary/50 hover:bg-card/80 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-bold text-foreground group-hover:text-primary transition-colors">
                          {record.name}
                        </h3>
                        {record.leagueName && (
                          <p className="truncate text-[11px] text-muted-foreground">
                            {record.leagueName}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <TeamPushSettingsPopover
                          teamId={record.teamId}
                          teamName={record.name}
                          size="icon"
                        />
                        <FollowTeamButton
                          team={{
                            teamId: record.teamId,
                            name: record.name,
                            leagueId: record.leagueId,
                            leagueName: record.leagueName,
                          }}
                          size="icon"
                        />
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {!hasActiveFilters && (
            <section
              className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4"
              data-testid="teams-nearby-section"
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
                      Teams in meiner Nähe
                    </h2>
                    <p className="text-[11px] text-muted-foreground">
                      Standort: {location.name} · Umkreis {radiusKm} km
                    </p>
                  </div>

                  <Badge
                    variant="outline"
                    className="border-emerald-500/30 bg-background/70 font-mono text-[10px]"
                  >
                    {isNearbyLoading ? '...' : nearbyTeams.length}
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
                      <span>Suche Teams im Umkreis von {radiusKm} km...</span>
                    </div>
                  ) : nearbyTeams.length === 0 ? (
                    <p className="py-2 text-xs text-muted-foreground">
                      Keine Teams im aktuellen Umkreis von {radiusKm} km gefunden.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {nearbyTeams.slice(0, 6).map((team) => (
                        <TeamCard
                          key={`nearby-${team.teamId}`}
                          team={team}
                          onOpenTeam={handleOpenTeam}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          <section className="space-y-3" data-testid="teams-all-section">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-bold text-foreground">
                {hasActiveFilters ? 'Suchergebnisse' : 'Alle Teams'}
              </h2>
              <Badge variant="outline" className="font-mono text-[10px]">
                {isResultsLoading ? '...' : filteredTeams.length}
              </Badge>
            </div>

            {isResultsLoading ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-border/60 bg-card py-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>
                  {searchInput.trim()
                    ? 'Suche Teams...'
                    : 'Teamverzeichnis wird geladen...'}
                </span>
              </div>
            ) : filteredTeams.length === 0 ? (
              <div
                className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-card/40 px-4 py-12 text-center"
                data-testid="teams-empty-state"
              >
                <Users className="mb-2 h-8 w-8 text-muted-foreground/50" />
                <p className="text-sm font-semibold text-foreground">
                  Keine Teams gefunden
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
                {filteredTeams.map((team) => (
                  <TeamCard
                    key={`all-${team.teamId}`}
                    team={team}
                    onOpenTeam={handleOpenTeam}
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
