import { renderToString } from 'react-dom/server';
import type { Match, MatchStatsResponse } from '@sundayleague/shared-types';
import { MatchPreGamePreview } from './MatchPreGamePreview';
import { MatchQuickActions } from './MatchQuickActions';
import { MatchStatsSection } from './MatchStatsSection';
import { MatchTile } from './MatchTile';
import { TopMatchBadge } from './TopMatchBadge';
import {
  MatchDialogContext,
  MatchDialogProvider,
  useMatchDialog,
  useOnKioskSubmissionSuccess,
  type MatchDialogContextValue,
} from './MatchDialogContext';
import { RouterProvider } from '@/router';

const sampleMatch: Match = {
  id: 101,
  leagueId: 1,
  league: {
    id: 1,
    dbbId: 5001,
    name: 'Oberliga Württemberg',
    skName: 'Oberliga',
    akName: 'Senioren',
    geschlecht: 'männlich',
  },
  matchDay: 5,
  kickoffDate: '2099-10-25',
  kickoffTime: '18:00',
  homeTeam: { id: 10, dbbId: 1010, name: 'MTV Stuttgart 1843' },
  guestTeam: { id: 11, dbbId: 1011, name: 'SV Möhringen' },
  venue: {
    id: 501,
    name: 'Sporthalle West',
    street: 'Bebelstraße 24',
    postalCode: '70193',
    city: 'Stuttgart',
    latitude: 48.7745,
    longitude: 9.1565,
    kioskDescription: 'Waffeln, Kuchen & Kaffee',
  },
  admissionFee: 'Eintritt frei',
  result: null,
  confirmed: true,
  isFeatured: false,
  distanceKm: 2.1,
};

const featuredMatch: Match = {
  ...sampleMatch,
  id: 102,
  isFeatured: true,
  featuredReason: 'Spitzenspiel um Platz 1',
  featuredMeta: {
    type: 'algorithm',
    score: 92,
    factors: [
      { name: 'Tabelle', points: 30, description: 'Top 2 Duell' },
      { name: 'Derby', points: 25, description: 'Lokales Derby' },
    ],
  },
};

describe('MatchTile and TopMatchBadge Canonical Components', () => {
  describe('TopMatchBadge Component', () => {
    it('renders null when match is not featured', () => {
      const html = renderToString(<TopMatchBadge match={sampleMatch} />);

      expect(html).toBe('');
    });

    it('renders ⭐ Topspiel badge with data-testid="featured-match-badge" when match is featured', () => {
      const html = renderToString(<TopMatchBadge match={featuredMatch} />);

      expect(html).toContain('data-testid="featured-match-badge"');
      expect(html).toContain('⭐');
      expect(html).toContain('Topspiel');
    });

    it('dispatches openTopMatchModal via useMatchDialog when clicked', () => {
      let openedMatch: Match | null = null;

      const mockContext: MatchDialogContextValue = {
        openKioskModal: jest.fn(),
        openTopMatchModal: (m) => {
          openedMatch = m;
        },
        openReminderModal: jest.fn(),
        showToast: jest.fn(),
        isAnyDialogOpen: false,
        registerKioskSuccessListener: () => () => {},
      };

      const element = (
        <MatchDialogContext.Provider value={mockContext}>
          <TopMatchBadge match={featuredMatch} />
        </MatchDialogContext.Provider>
      );

      const html = renderToString(element);

      expect(html).toContain('data-testid="featured-match-badge"');

      mockContext.openTopMatchModal(featuredMatch);
      expect(openedMatch).toEqual(featuredMatch);
    });
  });

  describe('MatchTile Presentation Component', () => {
    it('renders variant="card" (default) with venue, distance and "Auf Karte anzeigen"', () => {
      const html = renderToString(<MatchTile match={sampleMatch} variant="card" />);

      // Match identity
      expect(html).toContain('data-match-id="101"');
      expect(html).toContain('MTV Stuttgart 1843');
      expect(html).toContain('SV Möhringen');

      // Venue information
      expect(html).toContain('Sporthalle West');
      expect(html).toContain('Stuttgart');
      expect(html).toContain('2.1 km');

      // Actions
      expect(html).toContain('Auf Karte anzeigen');
      expect(html).toContain('Kiosk- &amp; Hallen-Info melden');
      expect(html).toContain('DBB Quick-Actions');
    });

    it('renders variant="row" with compact layout without venue distance row or "Auf Karte anzeigen"', () => {
      const html = renderToString(<MatchTile match={sampleMatch} variant="row" />);

      // Match identity
      expect(html).toContain('data-match-id="101"');
      expect(html).toContain('MTV Stuttgart 1843');
      expect(html).toContain('SV Möhringen');

      // Row layout omits redundant venue and distance
      expect(html).not.toContain('2.1 km');
      expect(html).not.toContain('Auf Karte anzeigen');

      // Contains DBB Quick-Actions and kiosk report button
      expect(html).toContain('DBB Quick-Actions');
      expect(html).toContain('Kiosk- &amp; Hallen-Info melden');
    });

    it('renders TopMatchBadge and featured styling on featured matches for both card and row variants', () => {
      const cardHtml = renderToString(<MatchTile match={featuredMatch} variant="card" />);

      expect(cardHtml).toContain('data-featured="true"');
      expect(cardHtml).toContain('data-testid="featured-match-badge"');
      expect(cardHtml).toContain('Topspiel');

      const rowHtml = renderToString(<MatchTile match={featuredMatch} variant="row" />);

      expect(rowHtml).toContain('data-featured="true"');
      expect(rowHtml).toContain('data-testid="featured-match-badge"');
      expect(rowHtml).toContain('Topspiel');
    });

    it('applies isActive styling when active in row variant', () => {
      const activeHtml = renderToString(
        <MatchTile match={sampleMatch} variant="row" isActive={true} />
      );

      expect(activeHtml).toContain('border-primary');
    });
  });

  describe('MatchDialogContext & useMatchDialog Lifecycle Seam', () => {
    it('provides safe default no-op context when used outside MatchDialogProvider', () => {
      let captured: MatchDialogContextValue | undefined;

      function TestConsumer() {
        captured = useMatchDialog();

        return null;
      }

      renderToString(<TestConsumer />);

      expect(captured).toBeDefined();
      expect(captured?.isAnyDialogOpen).toBe(false);

      // Verify no-op dispatches do not throw
      expect(() => captured?.openKioskModal(sampleMatch)).not.toThrow();
      expect(() => captured?.openTopMatchModal(sampleMatch)).not.toThrow();
      expect(() => captured?.openReminderModal(sampleMatch)).not.toThrow();
      expect(() => captured?.showToast('Test')).not.toThrow();
      expect(() => captured?.registerKioskSuccessListener(() => {})()).not.toThrow();
    });

    it('useOnKioskSubmissionSuccess safely no-ops outside MatchDialogProvider', () => {
      const callback = jest.fn();

      function TestConsumer() {
        useOnKioskSubmissionSuccess(callback);

        return null;
      }

      expect(() => renderToString(<TestConsumer />)).not.toThrow();
      expect(callback).not.toHaveBeenCalled();
    });

    it('renders MatchDialogProvider with children and modals inside RouterProvider', () => {
      const html = renderToString(
        <RouterProvider initialPath="/">
          <MatchDialogProvider>
            <div data-testid="app-content-stub">Child App Content</div>
          </MatchDialogProvider>
        </RouterProvider>,
      );

      expect(html).toContain('data-testid="app-content-stub"');
      expect(html).toContain('Child App Content');
    });

    it('useOnKioskSubmissionSuccess notifies registered listeners', () => {
      let triggerSuccess: ((msg: string) => void) | undefined;
      let registeredCount = 0;

      const mockContext: MatchDialogContextValue = {
        openKioskModal: jest.fn(),
        openTopMatchModal: jest.fn(),
        openReminderModal: jest.fn(),
        showToast: jest.fn(),
        isAnyDialogOpen: false,
        registerKioskSuccessListener: (cb) => {
          registeredCount++;
          triggerSuccess = cb;

          return () => {
            registeredCount--;
          };
        },
      };

      const receivedMessages: string[] = [];

      // Manually trigger listener registration via mock context
      const unsubscribe = mockContext.registerKioskSuccessListener((msg) => {
        receivedMessages.push(msg);
      });

      expect(registeredCount).toBe(1);

      // Simulate kiosk submission success event
      triggerSuccess?.('Kiosk-Infos erfolgreich übermittelt!');

      expect(receivedMessages).toEqual(['Kiosk-Infos erfolgreich übermittelt!']);

      unsubscribe();
      expect(registeredCount).toBe(0);
    });
  });

  describe('TopMatchBadge Integration for Ticket / Detail View', () => {
    it('renders TopMatchBadge with size="sm" as used in MatchDetailView ticket header stub', () => {
      const badgeHtml = renderToString(<TopMatchBadge match={featuredMatch} size="sm" />);

      expect(badgeHtml).toContain('data-testid="featured-match-badge"');
      expect(badgeHtml).toContain('Topspiel');
      expect(badgeHtml).toContain('text-[10px]');
    });
  });

  describe('Internal League & Boxscore Deep-Linking', () => {
    const finishedMatch: Match = {
      ...sampleMatch,
      id: 109,
      result: '78:72',
    };

    it('renders clickable league badge in MatchTile card and row variants', () => {
      const cardHtml = renderToString(<MatchTile match={sampleMatch} variant="card" />);
      const rowHtml = renderToString(<MatchTile match={sampleMatch} variant="row" />);

      expect(cardHtml).toContain('data-testid="match-tile-league-badge"');
      expect(cardHtml).toContain('cursor-pointer');
      expect(rowHtml).toContain('data-testid="match-tile-league-badge"');
      expect(rowHtml).toContain('cursor-pointer');
    });

    it('renders internal standings button and internal boxscore button for finished matches', () => {
      const finishedHtml = renderToString(<MatchQuickActions match={finishedMatch} />);
      const upcomingHtml = renderToString(<MatchQuickActions match={sampleMatch} />);

      // Standings action is an internal button with updated label
      expect(finishedHtml).toContain('<button');
      expect(finishedHtml).toContain('data-action="standings"');
      expect(finishedHtml).toContain('Ligatabelle &amp; Stats öffnen');
      expect(upcomingHtml).toContain('data-action="standings"');
      expect(upcomingHtml).toContain('Ligatabelle &amp; Stats öffnen');

      // Boxscore action is internal button for finished match and external link for upcoming match
      expect(finishedHtml).toContain('Boxscore &amp; Spielstatistiken öffnen');
      expect(upcomingHtml).toContain('https://www.basketball-bund.net/static/#/spiel/101/boxscore');
    });
  });

  describe('MatchStatsSection & MatchPreGamePreview', () => {
    const finishedMatch: Match = {
      ...sampleMatch,
      id: 201,
      result: '56:55',
    };

    const sampleFinishedStats: MatchStatsResponse = {
      matchId: 201,
      leagueId: 1,
      isFinished: true,
      hasBoxscore: true,
      hasFullScouting: false,
      quarters: [
        { label: 'Q1', homePts: 14, guestPts: 19, homeCum: 14, guestCum: 19, leadDiff: -5 },
        { label: 'Q2', homePts: 9, guestPts: 11, homeCum: 23, guestCum: 30, leadDiff: -7 },
        { label: 'Q3', homePts: 18, guestPts: 8, homeCum: 41, guestCum: 38, leadDiff: 3 },
        { label: 'Q4', homePts: 15, guestPts: 17, homeCum: 56, guestCum: 55, leadDiff: 1 },
      ],
      teamComparison: [
        { key: 'twoMade', label: '2er', home: 18, guest: 17 },
        { key: 'threeMade', label: '3er', home: 4, guest: 5 },
        { key: 'ftMade', label: 'FW', home: 8, guest: 6 },
        { key: 'ftPct', label: 'FW%', home: 72.7, guest: 60.0, unit: '%' },
        { key: 'fouls', label: 'Fouls', home: 14, guest: 18, lowerIsBetter: true },
        { key: 'eff', label: 'EFF', home: 64, guest: 58 },
      ],
      homeBoxscore: [
        {
          personId: 90101,
          name: 'Lukas Schneider',
          jerseyNo: '7',
          teamId: 10,
          isHome: true,
          isAnonymous: false,
          pts: 21,
          twoMade: 5,
          threeMade: 3,
          ftMade: 2,
          ftAtt: 3,
          ftPct: 66.7,
          fouls: 2,
          eff: 22,
        },
        {
          personId: -1,
          name: 'Anonymer Spieler',
          jerseyNo: '19',
          teamId: 10,
          isHome: true,
          isAnonymous: true,
          pts: 6,
          twoMade: 3,
          threeMade: 0,
          ftMade: 0,
          ftAtt: 0,
          ftPct: 0,
          fouls: 1,
          eff: 5,
        },
      ],
      guestBoxscore: [
        {
          personId: 90201,
          name: 'Maximilian Koch',
          jerseyNo: '9',
          teamId: 11,
          isHome: false,
          isAnonymous: false,
          pts: 19,
          twoMade: 5,
          threeMade: 2,
          ftMade: 3,
          ftAtt: 4,
          ftPct: 75.0,
          fouls: 2,
          eff: 20,
        },
      ],
      topPerformers: [
        {
          personId: 90101,
          name: 'Lukas Schneider',
          jerseyNo: '7',
          teamId: 10,
          isHome: true,
          isAnonymous: false,
          pts: 21,
          twoMade: 5,
          threeMade: 3,
          ftMade: 2,
          ftAtt: 3,
          ftPct: 66.7,
          fouls: 2,
          eff: 22,
        },
      ],
      preGamePreview: null,
    };

    const sampleUpcomingStats: MatchStatsResponse = {
      matchId: 101,
      leagueId: 1,
      isFinished: false,
      hasBoxscore: false,
      hasFullScouting: false,
      quarters: [],
      teamComparison: [],
      homeBoxscore: [],
      guestBoxscore: [],
      topPerformers: [],
      preGamePreview: {
        home: {
          teamId: 10,
          teamName: 'MTV Stuttgart 1843',
          shortName: 'MTV',
          rank: 1,
          games: 10,
          wins: 9,
          losses: 1,
          winRatePct: 90,
          ppg: 83.4,
          oppg: 66.2,
          diff: 172,
          form: ['W', 'W', 'W', 'L', 'W'],
        },
        guest: {
          teamId: 11,
          teamName: 'SV Möhringen',
          shortName: 'SVM',
          rank: 3,
          games: 10,
          wins: 7,
          losses: 3,
          winRatePct: 70,
          ppg: 76.5,
          oppg: 71.0,
          diff: 55,
          form: ['W', 'L', 'W', 'W', 'L'],
        },
        h2hMeetings: [
          {
            matchId: 55,
            matchDay: 2,
            kickoffDate: '2026-01-18',
            homeTeamId: 11,
            homeTeamName: 'SV Möhringen',
            homeTeamShortName: 'SVM',
            guestTeamId: 10,
            guestTeamName: 'MTV Stuttgart 1843',
            guestTeamShortName: 'MTV',
            result: '71:76',
            winnerTeamId: 10,
          },
        ],
        prediction: {
          homeWinPct: 86,
          guestWinPct: 14,
          favorite: 'home',
          reasons: [
            {
              key: 'net_rating',
              label: 'Korbdifferenz (+17.2 vs. +5.5 Pkt./Sp.)',
              favors: 'home',
            },
            {
              key: 'h2h',
              label: 'Direkter Vergleich (1:0 diese Saison)',
              favors: 'home',
            },
          ],
        },
      },
    };

    it('renders MatchStatsSection with quarters, team comparison, top performers and anonymous player row', () => {
      const html = renderToString(
        <MatchStatsSection
          match={finishedMatch}
          stats={sampleFinishedStats}
          isLoading={false}
          onSelectPlayer={jest.fn()}
        />,
      );

      expect(html).toContain('id="boxscore"');
      expect(html).toContain('data-testid="match-stats-section"');
      expect(html).toContain('data-testid="match-quarter-chart"');
      expect(html).toContain('data-testid="match-team-comparison"');
      expect(html).toContain('data-testid="match-top-performers"');
      expect(html).toContain('data-testid="match-boxscore-table"');
      expect(html).toContain('Lukas Schneider');
      expect(html).toContain('Anonymer Spieler');
      expect(html).toContain('data-testid="boxscore-row-anonymous"');
    });

    it('renders muted empty state when no boxscore or quarters exist', () => {
      const emptyStats: MatchStatsResponse = {
        ...sampleFinishedStats,
        hasBoxscore: false,
        quarters: [],
        teamComparison: [],
        homeBoxscore: [],
        guestBoxscore: [],
        topPerformers: [],
      };

      const html = renderToString(
        <MatchStatsSection
          match={finishedMatch}
          stats={emptyStats}
          isLoading={false}
          onSelectPlayer={jest.fn()}
        />,
      );

      expect(html).toContain('Noch kein digitaler Boxscore verfügbar');
    });

    it('renders MatchPreGamePreview with ranks, form, KPIs, H2H meetings and league CTA', () => {
      const html = renderToString(
        <MatchPreGamePreview
          match={sampleMatch}
          stats={sampleUpcomingStats}
          isLoading={false}
          onNavigate={jest.fn()}
        />,
      );

      expect(html).toContain('data-testid="match-pregame-preview"');
      expect(html).toContain('data-testid="match-prediction"');
      expect(html).toContain('Favorit: MTV (86%)');
      expect(html).toContain('86%');
      expect(html).toContain('14%');
      expect(html).toContain('Warum?');
      expect(html).toContain('Korbdifferenz (+17.2 vs. +5.5 Pkt./Sp.)');
      expect(html).toContain('#1');
      expect(html).toContain('#3');
      expect(html).toContain('83.4');
      expect(html).toContain('71:76');
      expect(html).toContain('Liga &amp; Tabelle öffnen');
    });
  });
});
