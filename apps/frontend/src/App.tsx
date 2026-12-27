import * as React from 'react';
import {
  Calendar,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  RotateCcw,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react';
import type { Match } from '@heimspielradar/shared-types';
import { AdminDashboard } from '@/components/admin/AdminDashboard';
import { FilterBar } from '@/components/filters/FilterBar';
import {
  LeagueDashboardView,
  LeagueHubView,
  TeamDetailView,
} from '@/components/leagues';
import { SettingsView } from '@/components/settings';
import { PlayerCompareTray } from '@/components/players/PlayerCompareTray';
import { PlayerCompareView } from '@/components/players/PlayerCompareView';
import { PlayerProfileView } from '@/components/players/PlayerProfileView';
import { PlayersHubView } from '@/components/players/PlayersHubView';
import { TeamsHubView } from '@/components/teams';
import {
  AppHeader,
  MobileBottomNav,
  NavigationDrawer,
} from '@/components/navigation';
import { MapContainer } from '@/components/map';
import { groupMatchesByVenue, isSameVenue } from '@/components/map/map-utils';
import {
  MatchDetailView,
  MatchDialogProvider,
  MatchList,
  useMatchDialog,
  useOnKioskSubmissionSuccess,
  VenueModal,
} from '@/components/matches';
import {
  ClubStoryHub,
  StoryMatchRouteContainer,
} from '@/components/story';
import { PwaInstallBanner, ReloadPrompt } from '@/components/pwa';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ShareViewButton } from '@/components/ui/ShareViewButton';
import { TopLoadingBar } from '@/components/ui/TopLoadingBar';
import { compareMatchesChronologically } from '@/lib/date-utils';
import {
  initKioskAutoSync,
  KIOSK_SUBMISSION_SYNCED_MESSAGE,
} from '@/lib/kiosk-submission-queue';
import { useFollowedTeams } from '@/lib/followed-teams-storage';
import { useMatchFilters } from '@/lib/use-match-filters';
import { useLeagues, useMatches } from '@/lib/use-matches';
import { useServerHealth } from '@/lib/use-server-health';
import { ThemeProvider, useOnlineStatus } from '@/hooks';
import { RouterProvider, useOverlay, useRouter } from '@/router';

interface MainViewProps {
  filterEngine: ReturnType<typeof useMatchFilters>;
  leagues: ReturnType<typeof useLeagues>['leagues'];
  availableGenders: string[];
  availableAgeClasses: string[];
  availableSkillLevels: string[];
  followedTeamCount: number;
  lastSyncedAt: string | null;
  onOpenNav: () => void;
}

function MainView({
  filterEngine,
  leagues,
  availableGenders,
  availableAgeClasses,
  availableSkillLevels,
  followedTeamCount,
  lastSyncedAt,
  onOpenNav,
}: MainViewProps) {
  const isOnline = useOnlineStatus();
  const { filters, actions, query } = filterEngine;
  const { route, navigate, closeOverlay } = useRouter();
  const { showToast } = useMatchDialog();

  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = React.useState<boolean>(false);

  // Selected match for map marker / multi-match venue overlay (supports deep link ?matchId=)
  const [selectedMatchId, setSelectedMatchId] = React.useState<number | null>(() => {
    if (route.name === 'main' && route.matchId) {
      return route.matchId;
    }

    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('matchId');

      if (param) {
        const id = Number(param);

        return Number.isFinite(id) ? id : null;
      }
    }

    return null;
  });

  // History-backed overlay dismissals (LIFO stack: Back button pops top overlay without exiting app)
  useOverlay({
    id: `venue-${selectedMatchId ?? 'none'}`,
    type: 'venue',
    isOpen: selectedMatchId !== null,
    url: selectedMatchId ? `/?matchId=${selectedMatchId}` : undefined,
    onClose: () => setSelectedMatchId(null),
  });

  useOverlay({
    id: 'filter-drawer',
    type: 'filter-drawer',
    isOpen: isFilterDrawerOpen,
    onClose: () => setIsFilterDrawerOpen(false),
  });

  // Handle location error feedback
  React.useEffect(() => {
    if (filters.locationError) {
      showToast(filters.locationError);
    }
  }, [filters.locationError, showToast]);

  const handleLocateUser = async () => {
    const loc = await actions.locateUser();

    if (loc) {
      setSelectedMatchId(null);
      showToast('Standort ermittelt: Karte zentriert');
    }
  };

  // Query matches with debounced API integration and deepened query seam
  const { matches, isLoading, refetch } = useMatches(query);

  useOnKioskSubmissionSuccess(refetch);

  // Background auto-sync for queued kiosk submissions
  React.useEffect(() => {
    return initKioskAutoSync(({ syncedCount }) => {
      showToast(
        syncedCount === 1
          ? KIOSK_SUBMISSION_SYNCED_MESSAGE
          : `${syncedCount} ausstehende Kiosk-Infos wurden erfolgreich übermittelt!`,
      );
      refetch();
    });
  }, [showToast, refetch]);

  // Clear selectedMatchId if the selected match is no longer in the filtered results (after loading completes)
  React.useEffect(() => {
    if (
      selectedMatchId !== null &&
      !isLoading &&
      matches.length > 0 &&
      !matches.some((m) => m.id === selectedMatchId)
    ) {
      setSelectedMatchId(null);
    }
  }, [matches, selectedMatchId, isLoading]);

  const selectedMatch = matches.find((m) => m.id === selectedMatchId) ?? null;

  // Group all matches by venue using canonical grouping logic
  const venueGroups = React.useMemo(
    () => groupMatchesByVenue(matches, selectedMatchId),
    [matches, selectedMatchId],
  );

  // Group all matches taking place at the selected match's venue, sorted chronologically
  const selectedVenueMatches = React.useMemo(() => {
    if (!selectedMatch?.venue) {
      return [];
    }

    const selectedGroup = venueGroups.find((g) => g.isSelected);

    if (selectedGroup) {
      return selectedGroup.matches;
    }

    return matches
      .filter((m) => isSameVenue(m, selectedMatch))
      .sort(compareMatchesChronologically);
  }, [matches, selectedMatch, venueGroups]);

  // Handle marker click on map
  const handleMarkerClick = (match: Match) => {
    setSelectedMatchId(match.id);
  };

  // Reset all filters to default while preserving current viewMode
  const handleResetFilters = () => {
    actions.resetFilters();
  };

  // Expand radius helper for empty state
  const handleExpandRadius = () => {
    actions.expandRadius(15);
  };

  // Center coordinate for map view: center on selected match venue or user reference point
  const mapCenter: [number, number] =
    selectedMatch?.venue?.latitude != null && selectedMatch?.venue?.longitude != null
      ? [selectedMatch.venue.latitude, selectedMatch.venue.longitude]
      : [filters.location.lat, filters.location.lng];

  return (
    <div className="fixed inset-0 flex h-dvh w-full flex-col overflow-hidden overscroll-none bg-background text-foreground selection:bg-primary/20 selection:text-primary">
      {/* Subtle Top Loading Progress Bar on filter transitions */}
      <TopLoadingBar isLoading={isLoading} />

      {/* Unified Application Header (Desktop & Mobile) */}
      <AppHeader
        onOpenNav={onOpenNav}
        lastSyncedAt={lastSyncedAt}
        isOnline={isOnline}
      >
        {/* Active filter count badge in header */}
        {filters.activeFilterCount > 0 && (
          <button
            type="button"
            onClick={() => setIsFilterDrawerOpen(true)}
            className="flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/20 transition"
            title="Aktive Filter bearbeiten"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{filters.activeFilterCount} aktiv</span>
          </button>
        )}

        <ShareViewButton
          ariaLabel="Aktuelle Radar-Ansicht teilen"
          copiedToastMessage="Link zum HeimspielRadar in die Zwischenablage kopiert!"
          getPayload={() => {
            const url =
              typeof window !== 'undefined'
                ? window.location.href
                : 'https://heimspielradar.de/';

            const contextLabel = filters.teamQuery
              ? `Spiele von ${filters.teamQuery}`
              : `Basketball-Spiele rund um ${filters.location.name}`;

            return {
              title: `${contextLabel} – HeimspielRadar`,
              text: `🏀 ${contextLabel} auf HeimspielRadar`,
              url,
            };
          }}
        />
      </AppHeader>

      {/* Offline Status Banner */}
      {!isOnline && (
        <aside
          role="status"
          aria-live="polite"
          data-testid="offline-indicator"
          className="flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 shrink-0 shadow-xs z-30"
        >
          <WifiOff className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
          <span>Offline-Modus – gespeicherte Spiele aktiv</span>
        </aside>
      )}

      {/* Main Content Area: Full-Screen Map View OR Full-Screen List View */}
      <main className="relative flex flex-1 min-h-0 w-full flex-col md:flex-row overflow-hidden">
        {/* Canonical FilterBar: Bottom Bar (Docked Peek) + Mobile Sheet + Desktop Sidebar */}
        <FilterBar
          isOpen={isFilterDrawerOpen}
          onClose={() => closeOverlay('filter-drawer')}
          filters={filters}
          availableOptions={{
            leagues,
            genders: availableGenders,
            ageClasses: availableAgeClasses,
            skillLevels: availableSkillLevels,
            matchCount: matches.length,
            isLoading,
            lastSyncedAt,
          }}
          actions={actions}
          hasSelectedVenue={selectedMatch?.venue != null}
          followedTeamCount={followedTeamCount}
        />

        {filters.viewMode === 'map' ? (
          <div className="relative flex flex-1 min-h-0 h-full w-full flex-col">

            {/* Full-Bleed MapContainer */}
            <MapContainer
              matches={matches}
              venueGroups={venueGroups}
              selectedMatchId={selectedMatchId}
              center={mapCenter}
              zoom={9}
              userLocation={filters.userCoords ? [filters.userCoords.lat, filters.userCoords.lng] : null}
              searchLocation={filters.location}
              radiusKm={filters.radiusKm}
              showRadiusCircle={filters.showRadiusCircle}
              onMarkerClick={handleMarkerClick}
              onLocateUser={handleLocateUser}
              onSearchArea={(area) =>
                actions.setFilters({
                  location: {
                    lat: area.lat,
                    lng: area.lng,
                    name: 'Kartenausschnitt',
                  },
                  radiusKm: area.radiusKm,
                  teamQuery: undefined,
                })
              }
              isLocating={filters.isLocating}
              teamQuery={filters.teamQuery}
              className="flex-1 h-full w-full min-h-0 rounded-none border-0 shadow-none"
              mapHeightClassName="w-full h-full"
            />

            {/* Mobile Floating Map/List Toggle Pill (above MobileBottomNav) */}
            {!selectedMatch?.venue && (
              <div className="md:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
                <button
                  type="button"
                  data-testid="mobile-radar-view-toggle"
                  onClick={() => actions.setFilters({ viewMode: 'list' })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/95 px-4 py-2 text-xs font-bold text-foreground shadow-lg backdrop-blur-xl transition hover:bg-card active:scale-95 cursor-pointer"
                >
                  <List className="h-3.5 w-3.5 text-primary" />
                  <span>Liste ({matches.length})</span>
                </button>
              </div>
            )}

            {/* Venue Details Modal / Bottom Sheet (Zero overlap with bottom bar) */}
            <VenueModal
              selectedMatch={selectedMatch}
              venueMatches={selectedVenueMatches}
              onSelectMatch={(matchId) => navigate(`/matches/${matchId}`)}
              onClose={() => closeOverlay(`venue-${selectedMatchId}`)}
            />
          </div>
        ) : (
          /* Full-Screen Scrollable List View */
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-28 pb-24 md:py-5 sm:px-6">
            {/* Mobile Floating Back-to-Map Pill */}
            <div className="md:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
              <button
                type="button"
                data-testid="mobile-radar-view-toggle"
                onClick={() => actions.setFilters({ viewMode: 'map' })}
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-lg transition hover:brightness-110 active:scale-95 cursor-pointer"
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span>Karte</span>
              </button>
            </div>
            <div className="mx-auto max-w-4xl space-y-4">
              {/* Active Filter Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/60 p-3 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className="gap-1 font-medium">
                    <MapPin className="h-3 w-3 text-primary" />
                    {filters.location.name} ({filters.radiusKm} km)
                  </Badge>

                  <Badge variant="outline" className="gap-1 font-medium">
                    <Calendar className="h-3 w-3 text-primary" />
                    {filters.dateRangeDisplay}
                  </Badge>

                  {filters.onlyUpcoming && (
                    <Badge variant="outline" className="text-[11px]">
                      Nur anstehende Spiele
                    </Badge>
                  )}

                  {filters.genders.map((g) => (
                    <Badge key={`g-${g}`} variant="secondary" className="text-[11px]">
                      {g}
                    </Badge>
                  ))}

                  {filters.ageClasses.map((ak) => (
                    <Badge key={`ak-${ak}`} variant="secondary" className="text-[11px]">
                      {ak}
                    </Badge>
                  ))}

                  {filters.skillLevels.map((sk) => (
                    <Badge key={`sk-${sk}`} variant="secondary" className="text-[11px]">
                      {sk}
                    </Badge>
                  ))}

                  {filters.leagueIds.length > 0 && (
                    <Badge variant="secondary" className="text-[11px]">
                      {filters.leagueIds.length} {filters.leagueIds.length === 1 ? 'Liga' : 'Ligen'}
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {filters.activeFilterCount > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleResetFilters}
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="mr-1 h-3 w-3" />
                      Zurücksetzen
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsFilterDrawerOpen(true)}
                    className="h-7 text-xs"
                  >
                    <SlidersHorizontal className="mr-1.5 h-3 w-3 text-primary" />
                    Filter anpassen
                  </Button>
                </div>
              </div>

              {/* Match List Header Status */}
              <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  {isLoading && <Loader2 className="h-3 w-3 animate-spin text-primary shrink-0" />}
                  <span>
                    <strong className="text-foreground">{matches.length}</strong>{' '}
                    {matches.length === 1 ? 'Heimspiel' : 'Heimspiele'} im Umkreis von{' '}
                    {filters.radiusKm} km
                  </span>
                </span>
              </div>

              <MatchList
                matches={matches}
                selectedMatchId={selectedMatchId}
                onSelectMatch={(match) => {
                  navigate(`/matches/${match.id}`);
                }}
                onShowOnMap={(match) => {
                  setSelectedMatchId(match.id);
                  actions.setFilters({ viewMode: 'map' });
                }}
                isLoading={isLoading}
                radiusKm={filters.radiusKm}
                onExpandRadius={handleExpandRadius}
                onResetFilters={handleResetFilters}
              />
            </div>
          </div>
        )}
      </main>

      {/* PWA Install Banner */}
      <PwaInstallBanner />
    </div>
  );
}

function AppContent() {
  const router = useRouter();
  const { route, currentPath, navigate, back, closeOverlay } = router;

  const [isNavDrawerOpen, setIsNavDrawerOpen] = React.useState<boolean>(false);

  // Intercept back button for global navigation drawer
  useOverlay({
    id: 'nav-drawer',
    type: 'nav-drawer',
    isOpen: isNavDrawerOpen,
    onClose: () => setIsNavDrawerOpen(false),
  });

  // Shared leagues and filter controller
  const {
    leagues,
    genders: availableGenders,
    ageClasses: availableAgeClasses,
    skillLevels: availableSkillLevels,
  } = useLeagues();

  const { followedTeamIds } = useFollowedTeams();
  const filterEngine = useMatchFilters({ leagues, followedTeamIds });
  const { filters, actions } = filterEngine;
  const { lastSyncedAt } = useServerHealth();

  let content: React.ReactNode;

  if (route.name === 'admin') {
    const isAdminEnabled = import.meta.env.VITE_ENABLE_ADMIN_UI === 'true';

    if (!isAdminEnabled) {
      content = (
        <div className="flex h-dvh w-full flex-col items-center justify-center bg-background px-4 text-center text-foreground">
          <h1 className="text-4xl font-extrabold tracking-tight">404</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Diese Seite konnte nicht gefunden werden.
          </p>
        </div>
      );
    } else {
      content = (
        <AdminDashboard
          onOpenNav={() => setIsNavDrawerOpen(true)}
          onNavigateHome={() => navigate('/')}
        />
      );
    }
  } else if (route.name === 'leagues-hub') {
    content = (
      <LeagueHubView
        location={filters.location}
        radiusKm={filters.radiusKm}
        lastSyncedAt={lastSyncedAt}
        onNavigateHome={() => navigate('/')}
        onOpenNav={() => setIsNavDrawerOpen(true)}
        navigate={(path) => navigate(path)}
      />
    );
  } else if (route.name === 'league-dashboard') {
    content = (
      <LeagueDashboardView
        leagueId={route.leagueId}
        lastSyncedAt={lastSyncedAt}
        onNavigateHome={() => navigate('/')}
        onOpenNav={() => setIsNavDrawerOpen(true)}
        navigate={(path) => navigate(path)}
      />
    );
  } else if (route.name === 'players-hub') {
    content = (
      <PlayersHubView
        lastSyncedAt={lastSyncedAt}
        onNavigateHome={() => navigate('/')}
        onOpenNav={() => setIsNavDrawerOpen(true)}
        navigate={(path) => navigate(path)}
      />
    );
  } else if (route.name === 'player-compare') {
    content = (
      <PlayerCompareView
        lastSyncedAt={lastSyncedAt}
        onNavigateHome={() => navigate('/')}
        onOpenNav={() => setIsNavDrawerOpen(true)}
        navigate={(path) => navigate(path)}
      />
    );
  } else if (route.name === 'player-profile') {
    content = (
      <PlayerProfileView
        key={route.personId}
        personId={route.personId}
        initialLeagueId={route.leagueId ?? null}
        lastSyncedAt={lastSyncedAt}
        onNavigateHome={() => navigate('/')}
        onOpenNav={() => setIsNavDrawerOpen(true)}
        navigate={(path) => navigate(path)}
      />
    );
  } else if (route.name === 'teams-hub') {
    content = (
      <TeamsHubView
        location={filters.location}
        radiusKm={filters.radiusKm}
        lastSyncedAt={lastSyncedAt}
        onNavigateHome={() => navigate('/')}
        onOpenNav={() => setIsNavDrawerOpen(true)}
        navigate={(path) => navigate(path)}
      />
    );
  } else if (route.name === 'team-detail') {
    content = (
      <TeamDetailView
        key={route.teamId}
        leagueId={route.leagueId ?? null}
        teamId={route.teamId}
        lastSyncedAt={lastSyncedAt}
        onNavigateHome={() => navigate('/')}
        onOpenNav={() => setIsNavDrawerOpen(true)}
        navigate={(path) => navigate(path)}
      />
    );
  } else if (route.name === 'settings') {
    content = (
      <SettingsView
        currentPath={route.path}
        onNavigate={(path) => navigate(path)}
        showRadiusCircle={filters.showRadiusCircle}
        onToggleRadiusCircle={(show) =>
          actions.setFilters({ showRadiusCircle: show })
        }
        viewMode={filters.viewMode}
        onViewModeChange={(mode) => actions.setFilters({ viewMode: mode })}
        lastSyncedAt={lastSyncedAt}
        radiusKm={filters.radiusKm}
        locationName={filters.location.name}
        onNavigateHome={() => navigate('/')}
        onBack={() => {
          if (route.path !== '/settings') {
            navigate('/settings');
          } else {
            navigate('/');
          }
        }}
        onOpenNav={() => setIsNavDrawerOpen(true)}
      />
    );
  } else if (route.name === 'story-match') {
    content = (
      <StoryMatchRouteContainer
        matchId={route.matchId}
        onBack={() => {
          if (typeof window !== 'undefined' && window.history.length > 1) {
            back();
          } else {
            navigate('/story');
          }
        }}
      />
    );
  } else if (route.name === 'story-hub') {
    content = (
      <ClubStoryHub
        onNavigateHome={() => navigate('/')}
        onOpenNav={() => setIsNavDrawerOpen(true)}
      />
    );
  } else if (route.name === 'match-detail') {
    content = (
      <MatchDetailView
        matchId={route.matchId}
        onNavigateHome={() => navigate('/')}
        onBack={() => {
          if (typeof window !== 'undefined' && window.history.length > 1) {
            back();
          } else {
            navigate('/');
          }
        }}
        onOpenNav={() => setIsNavDrawerOpen(true)}
      />
    );
  } else if (route.name === 'not-found') {
    content = (
      <div className="flex h-dvh w-full flex-col items-center justify-center bg-background px-4 text-center text-foreground">
        <h1 className="text-4xl font-extrabold tracking-tight">404</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Diese Seite konnte nicht gefunden werden.
        </p>
      </div>
    );
  } else {
    content = (
      <MainView
        filterEngine={filterEngine}
        leagues={leagues}
        availableGenders={availableGenders}
        availableAgeClasses={availableAgeClasses}
        availableSkillLevels={availableSkillLevels}
        followedTeamCount={followedTeamIds.length}
        lastSyncedAt={lastSyncedAt}
        onOpenNav={() => setIsNavDrawerOpen(true)}
      />
    );
  }

  return (
    <>
      <div key={route.name} className="view-fade-slide-in h-dvh w-full">
        {content}
      </div>

      {/* Global Slide-over Navigation Drawer (Desktop) */}
      <NavigationDrawer
        isOpen={isNavDrawerOpen}
        onClose={() => closeOverlay('nav-drawer')}
        currentPath={currentPath}
        viewMode={filters.viewMode}
        onNavigate={(path, options) => {
          if (options?.viewMode) {
            actions.setFilters({ viewMode: options.viewMode });
          }

          setIsNavDrawerOpen(false);
          navigate(path);
        }}
        lastSyncedAt={lastSyncedAt}
      />

      <PlayerCompareTray
        currentPath={currentPath}
        onNavigate={(path) => navigate(path)}
      />

      <MobileBottomNav
        currentPath={currentPath}
        lastSyncedAt={lastSyncedAt}
        onNavigate={(path) => navigate(path)}
      />

      {/* Global PWA Service Worker Auto-Update & Status Prompt */}
      <ReloadPrompt />
    </>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <RouterProvider>
        <MatchDialogProvider>
          <AppContent />
        </MatchDialogProvider>
      </RouterProvider>
    </ThemeProvider>
  );
}
