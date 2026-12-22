import * as React from 'react';
import {
  BarChart3,
  Calculator,
  Calendar,
  ExternalLink,
  Loader2,
  Star,
  Table2,
  Trophy,
  Users,
} from 'lucide-react';
import { AppHeader } from '@/components/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ShareViewButton } from '@/components/ui/ShareViewButton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLeagueFavorites } from '@/lib/league-favorites-storage';
import { getLeagueShareUrl } from '@/lib/share-utils';
import { useLeagueDashboard } from '@/lib/use-league-stats';
import { LeagueCharts } from './LeagueCharts';
import { LeaguePlayersTab } from './LeaguePlayersTab';
import { LeagueScheduleTab } from './LeagueScheduleTab';
import { LeagueSimulatorTab } from './LeagueSimulatorTab';
import { LeagueStandingsTable } from './LeagueStandingsTable';
import { LeagueTeamStatsH2HTab } from './LeagueTeamStatsH2HTab';
import { PlayerDetailDrawer } from './PlayerDetailDrawer';

export interface LeagueDashboardViewProps {
  leagueId: number;
  lastSyncedAt?: string | null;
  onNavigateHome: () => void;
  onOpenNav: () => void;
  navigate: (path: string) => void;
}

export function LeagueDashboardView({
  leagueId,
  lastSyncedAt,
  onNavigateHome,
  onOpenNav,
  navigate,
}: LeagueDashboardViewProps) {
  const { dashboard, isLoading, isFallback } = useLeagueDashboard(leagueId);

  const [selectedPlayerId, setSelectedPlayerId] = React.useState<number | null>(
    () => {
      if (typeof window === 'undefined') {
        return null;
      }

      const raw = new URLSearchParams(window.location.search).get('player');

      if (!raw) {
        return null;
      }

      const parsed = Number.parseInt(raw, 10);

      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    },
  );

  const { isFavorite, toggleFavorite, recordRecentLeague } =
    useLeagueFavorites();

  React.useEffect(() => {
    recordRecentLeague(leagueId);
  }, [leagueId, recordRecentLeague]);

  const starred = isFavorite(leagueId);

  const [activeTab, setActiveTab] = React.useState<string>(() => {
    if (typeof window === 'undefined') {
      return 'standings';
    }

    const tabParam = new URLSearchParams(window.location.search).get('tab');

    if (
      tabParam === 'standings' ||
      tabParam === 'schedule' ||
      tabParam === 'players' ||
      tabParam === 'stats' ||
      tabParam === 'simulator'
    ) {
      return tabParam;
    }

    return 'standings';
  });

  const [simParam, setSimParam] = React.useState<string>(() => {
    if (typeof window === 'undefined') {
      return '';
    }

    return new URLSearchParams(window.location.search).get('sim') ?? '';
  });

  // Sync active tab, simulator scenario, and open player drawer to URL query params for direct sharing
  React.useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const url = new URL(window.location.href);

    if (activeTab && activeTab !== 'standings') {
      url.searchParams.set('tab', activeTab);
    } else {
      url.searchParams.delete('tab');
    }

    if (activeTab === 'simulator' && simParam) {
      url.searchParams.set('sim', simParam);
    } else if (activeTab !== 'simulator') {
      url.searchParams.delete('sim');
    } else {
      url.searchParams.delete('sim');
    }

    if (selectedPlayerId != null) {
      url.searchParams.set('player', String(selectedPlayerId));
    } else {
      url.searchParams.delete('player');
    }

    const next = `${url.pathname}${url.search}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;

    if (next !== current) {
      window.history.replaceState(window.history.state, '', next);
    }
  }, [activeTab, selectedPlayerId, simParam]);

  const tabShareLabel = React.useMemo(() => {
    switch (activeTab) {
      case 'schedule':
        return 'Spielplan';
      case 'players':
        return 'Spieler-Stats';
      case 'stats':
        return 'Team-Stats & H2H';
      case 'simulator':
        return 'Tabellenrechner';
      default:
        return 'Tabelle & Charts';
    }
  }, [activeTab]);

  const handleSelectTeam = (teamId: number) => {
    navigate(`/leagues/${leagueId}/teams/${teamId}`);
  };

  const handleSelectMatch = (matchId: number) => {
    navigate(`/matches/${matchId}`);
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden overscroll-none bg-background text-foreground">
      <AppHeader
        onOpenNav={onOpenNav}
        onNavigateHome={onNavigateHome}
        lastSyncedAt={lastSyncedAt}
        backLink={{
          label: 'Ligen',
          onClick: () => navigate('/leagues'),
        }}
      >
        <ShareViewButton
          ariaLabel="Liga teilen"
          copiedToastMessage="Link zur Liga in die Zwischenablage kopiert!"
          getPayload={() => {
            const leagueName = dashboard?.league.name ?? `Liga #${leagueId}`;

            const url = getLeagueShareUrl(
              leagueId,
              activeTab,
              activeTab === 'simulator' && simParam ? simParam : undefined,
            );

            return {
              title: `${leagueName} – ${tabShareLabel} – HeimspielRadar`,
              text: `🏀 ${leagueName} (${tabShareLabel}) auf HeimspielRadar`,
              url,
            };
          }}
        />
      </AppHeader>

      <main className="flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-5 pb-10">
          {isLoading || !dashboard ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border/70 bg-card py-20 text-sm text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span>Liga-Dashboard wird geladen...</span>
            </div>
          ) : (
            <>
              {/* Sports-App Hero Header (Variante A) */}
              <section
                className="rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-emerald-500/5 p-5 shadow-xs"
                data-testid="league-dashboard-hero"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className="gap-1 border-primary/35 bg-primary/10 text-[10px] font-semibold text-primary"
                      >
                        <Trophy className="h-3 w-3" />
                        {dashboard.league.seasonName
                          ? `Saison ${dashboard.league.seasonName}`
                          : 'Aktuelle Saison'}
                      </Badge>

                      {dashboard.league.verbandName && (
                        <Badge variant="secondary" className="text-[10px]">
                          {dashboard.league.verbandName}
                        </Badge>
                      )}

                      {dashboard.league.skName && (
                        <Badge variant="outline" className="text-[10px]">
                          {dashboard.league.skName}
                        </Badge>
                      )}

                      {dashboard.league.akName && (
                        <Badge variant="outline" className="text-[10px]">
                          {dashboard.league.akName}
                        </Badge>
                      )}

                      {dashboard.league.geschlecht && (
                        <Badge variant="outline" className="text-[10px]">
                          {dashboard.league.geschlecht}
                        </Badge>
                      )}
                    </div>

                    <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                      {dashboard.league.name}
                    </h1>

                    {/* KPI Pills */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-1.5">
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          Spieltag
                        </div>
                        <div className="font-mono text-sm font-extrabold text-foreground">
                          {dashboard.currentMatchDay}
                          {dashboard.totalMatchDays > 0
                            ? ` / ${dashboard.totalMatchDays}`
                            : ''}
                        </div>
                      </div>

                      <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-1.5">
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          Teams
                        </div>
                        <div className="font-mono text-sm font-extrabold text-foreground">
                          {dashboard.standings.overall.length}
                        </div>
                      </div>

                      <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-1.5">
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          Liga-Ø PPG
                        </div>
                        <div className="font-mono text-sm font-extrabold text-emerald-500">
                          {dashboard.averages.ppg.toFixed(1)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Hero Actions: Favorite Star & DBB External Link */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant={starred ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => toggleFavorite(leagueId)}
                      data-testid="league-dashboard-favorite"
                      aria-pressed={starred}
                      className={`gap-1.5 cursor-pointer ${
                        starred
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : ''
                      }`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          starred ? 'fill-slate-950' : ''
                        }`}
                      />
                      <span>{starred ? 'Favorit' : 'Merken'}</span>
                    </Button>

                    {dashboard.dbbStandingsUrl && (
                      <a
                        href={dashboard.dbbStandingsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-muted-foreground shadow-xs transition hover:border-border/80 hover:bg-muted hover:text-foreground"
                      >
                        <span>basketball-bund.net</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {isFallback && (
                  <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                    Offline- / Demo-Ansicht aktiv – es werden Beispieldaten für diese Liga angezeigt.
                  </div>
                )}
              </section>

              {/* 5 Main Tabs */}
              <Tabs
                value={activeTab}
                onValueChange={setActiveTab}
                className="w-full"
              >
                <TabsList className="grid h-auto w-full grid-cols-5 gap-1 rounded-xl border border-border/70 bg-muted/60 p-1">
                  <TabsTrigger
                    value="standings"
                    data-testid="tab-standings"
                    className="flex items-center justify-center gap-1 px-1 py-2 text-[10px] sm:gap-1.5 sm:px-3 sm:text-sm"
                  >
                    <Table2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="sm:hidden">Tabelle</span>
                    <span className="hidden sm:inline">Tabelle & Charts</span>
                  </TabsTrigger>

                  <TabsTrigger
                    value="schedule"
                    data-testid="tab-schedule"
                    className="flex items-center justify-center gap-1 px-1 py-2 text-[10px] sm:gap-1.5 sm:px-3 sm:text-sm"
                  >
                    <Calendar className="h-3.5 w-3.5 shrink-0" />
                    <span>Spielplan</span>
                  </TabsTrigger>

                  <TabsTrigger
                    value="players"
                    data-testid="tab-players"
                    className="flex items-center justify-center gap-1 px-1 py-2 text-[10px] sm:gap-1.5 sm:px-3 sm:text-sm"
                  >
                    <Users className="h-3.5 w-3.5 shrink-0" />
                    <span>Spieler</span>
                  </TabsTrigger>

                  <TabsTrigger
                    value="stats"
                    data-testid="tab-stats"
                    className="flex items-center justify-center gap-1 px-1 py-2 text-[10px] sm:gap-1.5 sm:px-3 sm:text-sm"
                  >
                    <BarChart3 className="h-3.5 w-3.5 shrink-0" />
                    <span className="sm:hidden">H2H</span>
                    <span className="hidden sm:inline">Team-Stats & H2H</span>
                  </TabsTrigger>

                  <TabsTrigger
                    value="simulator"
                    data-testid="tab-simulator"
                    className="flex items-center justify-center gap-1 px-1 py-2 text-[10px] sm:gap-1.5 sm:px-3 sm:text-sm"
                  >
                    <Calculator className="h-3.5 w-3.5 shrink-0" />
                    <span className="sm:hidden">Rechner</span>
                    <span className="hidden sm:inline">Tabellenrechner</span>
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="standings" className="mt-4 space-y-5">
                  <LeagueStandingsTable
                    overall={dashboard.standings.overall}
                    home={dashboard.standings.home}
                    away={dashboard.standings.away}
                    onSelectTeam={handleSelectTeam}
                  />

                  <LeagueCharts
                    overallStandings={dashboard.standings.overall}
                    homeStandings={dashboard.standings.home}
                    awayStandings={dashboard.standings.away}
                    averages={dashboard.averages}
                    rankHistory={dashboard.rankHistory}
                    teamStats={dashboard.teamStats}
                  />
                </TabsContent>

                <TabsContent value="schedule" className="mt-4">
                  <LeagueScheduleTab
                    matches={dashboard.matches}
                    onSelectMatch={handleSelectMatch}
                  />
                </TabsContent>

                <TabsContent value="players" className="mt-4">
                  <LeaguePlayersTab
                    leagueId={leagueId}
                    standings={dashboard.standings.overall}
                    onSelectPlayer={(pid) => setSelectedPlayerId(pid)}
                    onSelectTeam={handleSelectTeam}
                  />
                </TabsContent>

                <TabsContent value="stats" className="mt-4">
                  <LeagueTeamStatsH2HTab
                    overallStandings={dashboard.standings.overall}
                    teamStats={dashboard.teamStats}
                    hasFullScouting={dashboard.hasFullScouting}
                    matches={dashboard.matches}
                    crossTable={dashboard.crossTable}
                    onSelectTeam={handleSelectTeam}
                    onSelectMatch={handleSelectMatch}
                  />
                </TabsContent>

                <TabsContent value="simulator" className="mt-4">
                  <LeagueSimulatorTab
                    leagueId={leagueId}
                    leagueName={dashboard.league.name}
                    overallStandings={dashboard.standings.overall}
                    homeStandings={dashboard.standings.home}
                    awayStandings={dashboard.standings.away}
                    matches={dashboard.matches}
                    onSelectTeam={handleSelectTeam}
                    onSimParamChange={setSimParam}
                  />
                </TabsContent>
              </Tabs>
            </>
          )}
        </div>
      </main>

      <PlayerDetailDrawer
        leagueId={leagueId}
        personId={selectedPlayerId}
        onClose={() => setSelectedPlayerId(null)}
        onSelectTeam={handleSelectTeam}
        onSelectMatch={handleSelectMatch}
      />
    </div>
  );
}
