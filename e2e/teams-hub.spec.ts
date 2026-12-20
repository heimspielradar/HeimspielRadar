import { test, expect, type Page } from '@playwright/test';

const PRIMARY_LEAGUE = {
  id: 1,
  dbbId: 52539,
  name: 'Oberliga Württemberg Herren',
  seasonId: 2026,
  seasonName: '2026/27',
  verbandName: 'Basketballverband Baden-Württemberg',
  skName: 'Oberliga',
  akName: 'Senioren',
  geschlecht: 'männlich',
};

const CUP_LEAGUE = {
  id: 2,
  dbbId: 55016,
  name: 'Bezirkspokal 26/27',
  seasonId: 2026,
  seasonName: '2026/27',
  verbandName: 'Basketballverband Baden-Württemberg',
  skName: 'Landesliga',
  akName: 'Senioren',
  geschlecht: 'männlich',
};

const MOCK_TEAMS = [
  {
    teamId: 102,
    dbbId: 437290,
    name: 'MTV Stuttgart 2',
    shortName: 'MTVS2',
    clubId: 500,
    primaryLeague: PRIMARY_LEAGUE,
    competitions: [
      {
        leagueId: 1,
        dbbId: 52539,
        name: PRIMARY_LEAGUE.name,
        seasonName: '2026/27',
        verbandName: PRIMARY_LEAGUE.verbandName,
        skName: 'Oberliga',
        akName: 'Senioren',
        geschlecht: 'männlich',
        isCup: false,
        matchCount: 11,
      },
      {
        leagueId: 2,
        dbbId: 55016,
        name: CUP_LEAGUE.name,
        seasonName: '2026/27',
        verbandName: CUP_LEAGUE.verbandName,
        skName: 'Landesliga',
        akName: 'Senioren',
        geschlecht: 'männlich',
        isCup: true,
        matchCount: 2,
      },
    ],
    standing: {
      rank: 2,
      games: 11,
      wins: 8,
      losses: 3,
      ppg: 74.5,
      oppg: 67.2,
      diff: 80,
      form: ['W', 'W', 'L', 'W', 'W'],
    },
    nextMatch: {
      matchId: 2915201,
      leagueId: 1,
      leagueName: PRIMARY_LEAGUE.name,
      matchDay: 12,
      kickoffDate: '2027-01-16',
      kickoffTime: '17:30',
      isHome: false,
      opponentTeamId: 103,
      opponentName: 'TS Durlach',
      opponentShortName: 'Dur',
      result: null,
      venueName: 'Weiherhofhalle',
      venueCity: 'Karlsruhe',
    },
    lastMatch: {
      matchId: 2915152,
      leagueId: 1,
      leagueName: PRIMARY_LEAGUE.name,
      matchDay: 11,
      kickoffDate: '2026-12-12',
      kickoffTime: '15:00',
      isHome: true,
      opponentTeamId: 103,
      opponentName: 'TS Durlach',
      opponentShortName: 'Dur',
      result: '78:74',
      teamOutcome: 'W',
      venueName: 'FEG Sporthalle',
      venueCity: 'Stuttgart',
    },
    nearestDistanceKm: 2.1,
  },
];

const MOCK_MATCH_LEAGUE = {
  id: 2915152,
  leagueId: 1,
  league: PRIMARY_LEAGUE,
  matchDay: 11,
  kickoffDate: '2026-12-12',
  kickoffTime: '15:00',
  homeTeam: { id: 102, dbbId: 437290, name: 'MTV Stuttgart 2', shortName: 'MTVS2' },
  guestTeam: { id: 103, dbbId: 437297, name: 'TS Durlach', shortName: 'Dur' },
  venue: {
    id: 106872,
    name: 'FEG Sporthalle',
    street: 'Johannesstr. 48',
    postalCode: '70176',
    city: 'Stuttgart',
    latitude: 48.778,
    longitude: 9.167,
  },
  result: '78:74',
  confirmed: true,
};

const MOCK_MATCH_CUP = {
  id: 2987051,
  leagueId: 2,
  league: CUP_LEAGUE,
  matchDay: 1,
  kickoffDate: '2026-11-28',
  kickoffTime: '19:00',
  homeTeam: { id: 102, dbbId: 437290, name: 'MTV Stuttgart 2', shortName: 'MTVS2' },
  guestTeam: { id: 104, dbbId: 437299, name: 'SV Pfrondorf', shortName: 'Pfro1' },
  venue: {
    id: 106872,
    name: 'FEG Sporthalle',
    street: 'Johannesstr. 48',
    postalCode: '70176',
    city: 'Stuttgart',
    latitude: 48.778,
    longitude: 9.167,
  },
  result: '69:54',
  confirmed: true,
};

const MOCK_TEAM_DETAIL = {
  league: PRIMARY_LEAGUE,
  team: { id: 102, dbbId: 437290, name: 'MTV Stuttgart 2', shortName: 'MTVS2', clubId: 500 },
  standing: {
    rank: 2,
    teamId: 102,
    teamDbbId: 437290,
    teamName: 'MTV Stuttgart 2',
    shortName: 'MTVS2',
    games: 11,
    wins: 8,
    losses: 3,
    points: 16,
    pointsFor: 820,
    pointsAgainst: 740,
    diff: 80,
    ppg: 74.5,
    oppg: 67.2,
    form: ['W', 'W', 'L', 'W', 'W'],
  },
  homeStanding: {
    rank: 1,
    teamId: 102,
    teamDbbId: 437290,
    teamName: 'MTV Stuttgart 2',
    shortName: 'MTVS2',
    games: 6,
    wins: 5,
    losses: 1,
    points: 10,
    pointsFor: 462,
    pointsAgainst: 396,
    diff: 66,
    ppg: 77.0,
    oppg: 66.0,
    form: ['W', 'W', 'W', 'L', 'W'],
  },
  awayStanding: {
    rank: 3,
    teamId: 102,
    teamDbbId: 437290,
    teamName: 'MTV Stuttgart 2',
    shortName: 'MTVS2',
    games: 5,
    wins: 3,
    losses: 2,
    points: 6,
    pointsFor: 358,
    pointsAgainst: 344,
    diff: 14,
    ppg: 71.6,
    oppg: 68.8,
    form: ['L', 'W', 'W'],
  },
  shootingStats: {
    teamId: 102,
    teamDbbId: 437290,
    teamName: 'MTV Stuttgart 2',
    shortName: 'MTVS2',
    games: 11,
    pts: 820,
    twoMade: 250,
    threeMade: 68,
    ftMade: 116,
    ftAtt: 170,
    ftPct: 68.2,
    fouls: 187,
    foulsPg: 17.0,
    eff: 946,
    effPg: 86.0,
    hasFullScouting: false,
  },
  leagueAverages: {
    ppg: 70.4,
    oppg: 70.4,
    ftPct: 64.5,
    threePg: 5.4,
    foulsPg: 18.2,
  },
  hasFullScouting: false,
  margins: [
    {
      matchId: 2915100,
      matchDay: 1,
      kickoffDate: '2026-09-20',
      opponentTeamId: 101,
      opponentName: 'USC Heidelberg 2',
      opponentShortName: 'USCH2',
      isHome: false,
      ptsFor: 68,
      ptsAgainst: 71,
      margin: -3,
      result: 'L',
    },
    {
      matchId: 2915152,
      matchDay: 11,
      kickoffDate: '2026-12-12',
      opponentTeamId: 103,
      opponentName: 'TS Durlach',
      opponentShortName: 'Dur',
      isHome: true,
      ptsFor: 78,
      ptsAgainst: 74,
      margin: 4,
      result: 'W',
    },
  ],
  matches: [MOCK_MATCH_LEAGUE],
  competitions: MOCK_TEAMS[0].competitions,
  rankHistory: [
    { matchDay: 1, rank: 5 },
    { matchDay: 5, rank: 3 },
    { matchDay: 11, rank: 2 },
  ],
  quarterStats: {
    sampleSize: 8,
    quarters: [
      { label: 'Q1', ptsFor: 19.4, ptsAgainst: 16.8, diff: 2.6 },
      { label: 'Q2', ptsFor: 18.1, ptsAgainst: 17.5, diff: 0.6 },
      { label: 'Q3', ptsFor: 17.8, ptsAgainst: 16.9, diff: 0.9 },
      { label: 'Q4', ptsFor: 19.2, ptsAgainst: 16.0, diff: 3.2 },
    ],
    firstHalfDiff: 3.2,
    secondHalfDiff: 4.1,
  },
  records: {
    currentStreak: { type: 'W', count: 2 },
    longestWinStreak: 4,
    longestLossStreak: 1,
    biggestWin: {
      matchId: 2915120,
      matchDay: 6,
      kickoffDate: '2026-11-01',
      opponentTeamId: 105,
      opponentName: 'VfL Waiblingen',
      opponentShortName: 'WAI',
      isHome: true,
      ptsFor: 92,
      ptsAgainst: 65,
      margin: 27,
    },
    closestLoss: {
      matchId: 2915100,
      matchDay: 1,
      kickoffDate: '2026-09-20',
      opponentTeamId: 101,
      opponentName: 'USC Heidelberg 2',
      opponentShortName: 'USCH2',
      isHome: false,
      ptsFor: 68,
      ptsAgainst: 71,
      margin: -3,
    },
    crunchTimeWins: 2,
    crunchTimeLosses: 1,
    avgMargin: 7.3,
  },
  allCompetitionMatches: [MOCK_MATCH_CUP, MOCK_MATCH_LEAGUE],
};

const MOCK_ROSTER = {
  leagueId: 1,
  teamId: 102,
  teamName: 'MTV Stuttgart 2',
  hasFullScouting: false,
  boxscoreStatus: {
    leagueId: 1,
    dbbLeagueId: 52539,
    totalPlayedMatches: 11,
    cachedBoxscores: 11,
    missingBoxscores: 0,
    queueStatus: 'complete',
    activeRunId: null,
    lastSyncedAt: '2026-12-20T12:00:00.000Z',
  },
  players: [
    {
      personId: 7001,
      name: 'Katara Lischka',
      jerseyNo: '11',
      teamId: 102,
      teamName: 'MTV Stuttgart 2',
      teamShortName: 'MTVS2',
      isAnonymous: false,
      games: 10,
      pts: 184,
      ppg: 18.4,
      twoMade: 52,
      threeMade: 16,
      threePg: 1.6,
      ftMade: 32,
      ftAtt: 40,
      ftPct: 80.0,
      fouls: 20,
      foulsPg: 2.0,
      eff: 210,
      effPg: 21.0,
    },
  ],
  anonymousSummary: null,
};

async function mockTeamsApi(page: Page) {
  await page.route('**/api/health', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        lastSyncedAt: '2026-12-20T12:00:00.000Z',
      }),
    }),
  );

  await page.route('**/api/teams**', (route) => {
    const url = new URL(route.request().url());

    if (url.pathname === '/api/teams/102') {
      const leagueIdParam = url.searchParams.get('leagueId');

      const detail =
        leagueIdParam === '2'
          ? { ...MOCK_TEAM_DETAIL, league: CUP_LEAGUE, matches: [MOCK_MATCH_CUP] }
          : MOCK_TEAM_DETAIL;

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(detail),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_TEAMS),
    });
  });

  await page.route('**/api/leagues**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([PRIMARY_LEAGUE, CUP_LEAGUE]),
    }),
  );

  await page.route('**/api/leagues/*/teams/*/roster', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_ROSTER),
    }),
  );

  await page.route('**/api/matches**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([MOCK_MATCH_LEAGUE]),
    }),
  );

  await page.route('**/api/matches/2915152', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_MATCH_LEAGUE),
    }),
  );

  await page.route('**/api/matches/2915152/stats', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        matchId: 2915152,
        leagueId: 1,
        isFinished: true,
        hasBoxscore: false,
        hasFullScouting: false,
        quarters: [],
        teamComparison: [],
        homeBoxscore: [],
        guestBoxscore: [],
        topPerformers: [],
        preGamePreview: null,
      }),
    }),
  );
}

test.describe('Teams Hub & Canonical Team Detail (/teams & /teams/:teamId)', () => {
  test.beforeEach(async ({ page }) => {
    await mockTeamsApi(page);
  });

  test('navigates from Drawer to /teams, searches, opens /teams/102 with 3 tabs, charts, and competition pills', async ({
    page,
  }) => {
    await page.goto('/');

    // Open Navigation Drawer and click Teams
    await page.getByTestId('nav-menu-button').click();
    await page.getByTestId('nav-item-teams').click();

    await expect(page).toHaveURL(/\/teams$/);
    await expect(page.getByTestId('teams-hub-hero')).toBeVisible();
    await expect(page.getByTestId('share-view-button')).toBeVisible();

    // Search for team & open canonical /teams/102
    await page.getByTestId('teams-hub-search').fill('MTV Stuttgart');
    await expect(page.getByText('MTV Stuttgart 2').first()).toBeVisible();
    await page.getByText('MTV Stuttgart 2').first().click();

    await expect(page).toHaveURL(/\/teams\/102/);
    await expect(page.getByTestId('team-detail-hero')).toBeVisible();
    await expect(page.getByTestId('share-view-button')).toBeVisible();

    // Overview tab: records, quarter analysis, rank history, shooting profile
    await expect(page.getByTestId('team-records-section')).toBeVisible();
    await expect(page.getByTestId('team-quarter-analysis')).toBeVisible();
    await expect(page.getByTestId('team-rank-history')).toBeVisible();
    await expect(page.getByTestId('team-shooting-profile')).toBeVisible();

    // Competition pills switch between Liga and Pokal
    await expect(page.getByTestId('team-competition-pills')).toBeVisible();
    await page.getByTestId('team-competition-pill-2').click();
    await expect(page).toHaveURL(/leagueId=2/);
    await page.getByTestId('team-competition-pill-1').click();

    // Roster tab
    await page.getByTestId('team-tab-roster').click();
    await expect(page).toHaveURL(/tab=roster/);
    await expect(page.getByTestId('team-roster-table')).toBeVisible();
    await expect(page.getByText('Katara Lischka').first()).toBeVisible();

    // Schedule tab + All competitions toggle
    await page.getByTestId('team-tab-schedule').click();
    await expect(page).toHaveURL(/tab=schedule/);
    await expect(page.getByTestId('team-schedule-section')).toBeVisible();
    await expect(page.getByTestId('team-schedule-scope-toggle')).toBeVisible();
  });

  test('navigates directly to /teams/:teamId when clicking a team name in MatchDetailView', async ({
    page,
  }) => {
    await page.goto('/matches/2915152');
    await expect(page.getByTestId('match-detail-home-team-link')).toBeVisible();
    await page.getByTestId('match-detail-home-team-link').click();

    await expect(page).toHaveURL(/\/teams\/102/);
    await expect(page.getByTestId('team-detail-hero')).toBeVisible();
  });

  test('follows a team, renders Meine Teams cards on /teams & strip on /leagues, and activates Radar quick-filter chip', async ({
    page,
  }) => {
    const teamIdsRequests: string[] = [];

    page.on('request', (req) => {
      if (req.url().includes('/api/matches') && req.url().includes('teamIds=')) {
        teamIdsRequests.push(req.url());
      }
    });

    // 1. Follow MTV Stuttgart 2 on /teams/102
    await page.goto('/teams/102');
    const followBtn = page.getByTestId('team-detail-follow-button');
    await expect(followBtn).toBeVisible();
    await expect(followBtn).toHaveAttribute('aria-pressed', 'false');
    await followBtn.click();
    await expect(followBtn).toHaveAttribute('aria-pressed', 'true');

    // 2. Verify "Meine Teams" section on /teams
    await page.goto('/teams');
    await expect(page.getByTestId('my-teams-section')).toBeVisible();
    await expect(
      page.getByTestId('my-teams-section').getByText('MTV Stuttgart 2').first(),
    ).toBeVisible();

    // 3. Verify compact "Meine Teams" strip on /leagues
    await page.goto('/leagues');
    await expect(page.getByTestId('league-hub-my-teams-strip')).toBeVisible();
    await expect(page.getByTestId('league-hub-my-team-102')).toBeVisible();

    // 4. Verify 1-click "Meine Teams (1)" chip on Radar / triggers ?teamIds=102
    await page.goto('/');
    const chip = page.getByTestId('filter-followed-teams-chip');
    await expect(chip).toBeVisible();
    await expect(chip).toContainText('Meine Teams (1)');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => teamIdsRequests.length).toBeGreaterThan(0);
    expect(teamIdsRequests[0]).toContain('teamIds=102');
  });

  test('configures Team Auto-Push via bell popover and manages active subscription in /settings/notifications', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'Notification', {
        value: {
          permission: 'granted',
          requestPermission: () => Promise.resolve('granted'),
        },
        configurable: true,
      });
    });

    await page.route('**/api/push/vapid-public-key', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ publicKey: '' }),
      }),
    );

    await page.route('**/api/push/team-subscriptions**', (route) =>
      route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 1, teamId: 102, notifyKickoff: true, leadTime: '1h', notifyResults: true }),
      }),
    );

    await page.goto('/teams/102');

    const pushBtn = page.getByTestId('team-push-btn-102');
    await expect(pushBtn).toBeVisible();
    await expect(pushBtn).toHaveAttribute('aria-pressed', 'false');
    await pushBtn.click();

    const modal = page.getByTestId('team-push-modal');
    await expect(modal).toBeVisible();
    await modal.getByTestId('team-push-lead-1h').click();
    await modal.getByTestId('team-push-save-btn').click();

    await expect(modal).toBeHidden();
    await expect(pushBtn).toHaveAttribute('aria-pressed', 'true');

    // Verify active Team Auto-Push entry appears in /settings/notifications
    await page.goto('/settings/notifications');
    const section = page.getByTestId('settings-team-push-section');
    await expect(section).toBeVisible();
    await expect(section.getByTestId('settings-team-push-102')).toBeVisible();
    await expect(section).toContainText('MTV Stuttgart 2');
    await expect(section).toContainText('Endstand');
  });
});
