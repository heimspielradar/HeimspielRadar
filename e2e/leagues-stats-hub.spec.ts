import { expect, test } from '@playwright/test';

const MOCK_LEAGUES = [
  {
    id: 1,
    dbbId: 52539,
    name: 'Regionalliga Baden-Württemberg Frauen',
    seasonId: 2026,
    seasonName: '2026/2027',
    verbandName: 'Baden-Württemberg',
    skName: '1. Regionalliga',
    akName: 'Senioren',
    geschlecht: 'weiblich',
    nearestDistanceKm: 4.2,
    matchCount: 22,
  },
  {
    id: 2,
    dbbId: 52540,
    name: 'Oberliga Württemberg Herren',
    seasonId: 2026,
    seasonName: '2026/2027',
    verbandName: 'Baden-Württemberg',
    skName: 'Oberliga',
    akName: 'Senioren',
    geschlecht: 'männlich',
    nearestDistanceKm: 9.8,
    matchCount: 18,
  },
];

const MOCK_DASHBOARD = {
  league: MOCK_LEAGUES[0],
  dbbStandingsUrl: 'https://www.basketball-bund.net/static/#/liga/52539/tabelle',
  totalMatchDays: 22,
  currentMatchDay: 11,
  hasFullScouting: false,
  standings: {
    overall: [
      {
        rank: 1,
        teamId: 101,
        teamDbbId: 437299,
        teamName: 'USC Heidelberg 2',
        shortName: 'USCH2',
        games: 11,
        wins: 11,
        losses: 0,
        points: 22,
        pointsFor: 996,
        pointsAgainst: 484,
        diff: 512,
        ppg: 90.5,
        oppg: 44.0,
        form: ['W', 'W', 'W', 'W', 'W'],
      },
      {
        rank: 2,
        teamId: 102,
        teamDbbId: 437290,
        teamName: 'MTV Stuttgart 2',
        shortName: 'MTVS2',
        games: 11,
        wins: 8,
        losses: 3,
        points: 16,
        pointsFor: 697,
        pointsAgainst: 567,
        diff: 130,
        ppg: 63.4,
        oppg: 51.5,
        form: ['W', 'L', 'W', 'W', 'W'],
      },
      {
        rank: 3,
        teamId: 103,
        teamDbbId: 437297,
        teamName: 'TS Durlach',
        shortName: 'Dur',
        games: 11,
        wins: 6,
        losses: 5,
        points: 12,
        pointsFor: 614,
        pointsAgainst: 584,
        diff: 30,
        ppg: 55.8,
        oppg: 53.1,
        form: ['L', 'W', 'L', 'W', 'W'],
      },
    ],
    home: [
      {
        rank: 1,
        teamId: 101,
        teamDbbId: 437299,
        teamName: 'USC Heidelberg 2',
        shortName: 'USCH2',
        games: 6,
        wins: 6,
        losses: 0,
        points: 12,
        pointsFor: 565,
        pointsAgainst: 255,
        diff: 310,
        ppg: 94.2,
        oppg: 42.5,
        form: ['W', 'W', 'W'],
      },
      {
        rank: 2,
        teamId: 102,
        teamDbbId: 437290,
        teamName: 'MTV Stuttgart 2',
        shortName: 'MTVS2',
        games: 6,
        wins: 5,
        losses: 1,
        points: 10,
        pointsFor: 404,
        pointsAgainst: 299,
        diff: 105,
        ppg: 67.3,
        oppg: 49.8,
        form: ['W', 'W', 'W'],
      },
    ],
    away: [
      {
        rank: 1,
        teamId: 101,
        teamDbbId: 437299,
        teamName: 'USC Heidelberg 2',
        shortName: 'USCH2',
        games: 5,
        wins: 5,
        losses: 0,
        points: 10,
        pointsFor: 431,
        pointsAgainst: 229,
        diff: 202,
        ppg: 86.2,
        oppg: 45.8,
        form: ['W', 'W'],
      },
      {
        rank: 2,
        teamId: 102,
        teamDbbId: 437290,
        teamName: 'MTV Stuttgart 2',
        shortName: 'MTVS2',
        games: 5,
        wins: 3,
        losses: 2,
        points: 6,
        pointsFor: 293,
        pointsAgainst: 268,
        diff: 25,
        ppg: 58.6,
        oppg: 53.6,
        form: ['L', 'W'],
      },
    ],
  },
  averages: {
    ppg: 69.9,
    oppg: 49.5,
    ftPct: 56.2,
    threePg: 5.3,
    foulsPg: 16.6,
  },
  rankHistory: [
    {
      teamId: 101,
      teamDbbId: 437299,
      teamName: 'USC Heidelberg 2',
      shortName: 'USCH2',
      ranks: [
        { matchDay: 1, rank: 1 },
        { matchDay: 2, rank: 1 },
      ],
    },
    {
      teamId: 102,
      teamDbbId: 437290,
      teamName: 'MTV Stuttgart 2',
      shortName: 'MTVS2',
      ranks: [
        { matchDay: 1, rank: 3 },
        { matchDay: 2, rank: 2 },
      ],
    },
  ],
  teamStats: [
    {
      teamId: 101,
      teamDbbId: 437299,
      teamName: 'USC Heidelberg 2',
      shortName: 'USCH2',
      games: 11,
      pts: 996,
      twoMade: 305,
      threeMade: 81,
      ftMade: 143,
      ftAtt: 224,
      ftPct: 63.8,
      fouls: 164,
      foulsPg: 14.9,
      eff: 1301,
      effPg: 118.3,
      hasFullScouting: false,
    },
    {
      teamId: 102,
      teamDbbId: 437290,
      teamName: 'MTV Stuttgart 2',
      shortName: 'MTVS2',
      games: 11,
      pts: 697,
      twoMade: 231,
      threeMade: 46,
      ftMade: 97,
      ftAtt: 211,
      ftPct: 46.0,
      fouls: 211,
      foulsPg: 19.2,
      eff: 760,
      effPg: 69.1,
      hasFullScouting: false,
    },
  ],
  matches: [
    {
      id: 2915152,
      leagueId: 1,
      league: MOCK_LEAGUES[0],
      matchDay: 2,
      kickoffDate: '2026-09-19',
      kickoffTime: '15:00',
      homeTeam: { id: 102, dbbId: 437290, name: 'MTV Stuttgart 2', shortName: 'MTVS2' },
      guestTeam: { id: 103, dbbId: 437297, name: 'TS Durlach', shortName: 'Dur' },
      venue: { id: 106872, name: 'FEG Sporthalle', street: 'Johannesstr. 48', postalCode: '70176', city: 'Stuttgart', latitude: 48.778, longitude: 9.167 },
      result: '56:55',
      confirmed: true,
    },
    {
      id: 2915201,
      leagueId: 1,
      league: MOCK_LEAGUES[0],
      matchDay: 12,
      kickoffDate: '2027-01-16',
      kickoffTime: '17:30',
      homeTeam: { id: 103, dbbId: 437297, name: 'TS Durlach', shortName: 'Dur' },
      guestTeam: { id: 102, dbbId: 437290, name: 'MTV Stuttgart 2', shortName: 'MTVS2' },
      venue: { id: 106900, name: 'Weiherhofhalle', street: 'Weiherstr. 1', postalCode: '76227', city: 'Karlsruhe', latitude: 48.994, longitude: 8.472 },
      result: null,
      confirmed: false,
    },
  ],
  crossTable: {
    '102': {
      '103': [
        { matchId: 2915152, result: '56:55', confirmed: true, kickoffDate: '2026-09-19', homePts: 56, guestPts: 55 },
      ],
    },
  },
};

const MOCK_TEAM_DETAIL = {
  league: MOCK_LEAGUES[0],
  team: { id: 102, dbbId: 437290, name: 'MTV Stuttgart 2', shortName: 'MTVS2' },
  standing: MOCK_DASHBOARD.standings.overall[1],
  homeStanding: MOCK_DASHBOARD.standings.home[1],
  awayStanding: MOCK_DASHBOARD.standings.away[1],
  shootingStats: MOCK_DASHBOARD.teamStats[1],
  leagueAverages: MOCK_DASHBOARD.averages,
  hasFullScouting: false,
  margins: [
    {
      matchId: 2915152,
      matchDay: 2,
      kickoffDate: '2026-09-19',
      opponentTeamId: 103,
      opponentName: 'TS Durlach',
      opponentShortName: 'Dur',
      isHome: true,
      ptsFor: 56,
      ptsAgainst: 55,
      margin: 1,
      result: 'W',
    },
  ],
  matches: MOCK_DASHBOARD.matches,
  competitions: [
    {
      leagueId: 1,
      dbbId: 52539,
      name: MOCK_LEAGUES[0].name,
      seasonName: '2026/27',
      verbandName: MOCK_LEAGUES[0].verbandName,
      skName: MOCK_LEAGUES[0].skName,
      akName: MOCK_LEAGUES[0].akName,
      geschlecht: MOCK_LEAGUES[0].geschlecht,
      isCup: false,
      matchCount: 2,
    },
  ],
  rankHistory: [{ matchDay: 2, rank: 2 }],
  quarterStats: {
    sampleSize: 0,
    quarters: [
      { label: 'Q1', ptsFor: 0, ptsAgainst: 0, diff: 0 },
      { label: 'Q2', ptsFor: 0, ptsAgainst: 0, diff: 0 },
      { label: 'Q3', ptsFor: 0, ptsAgainst: 0, diff: 0 },
      { label: 'Q4', ptsFor: 0, ptsAgainst: 0, diff: 0 },
    ],
    firstHalfDiff: 0,
    secondHalfDiff: 0,
  },
  records: {
    currentStreak: { type: 'W', count: 1 },
    longestWinStreak: 1,
    longestLossStreak: 0,
    biggestWin: null,
    closestLoss: null,
    crunchTimeWins: 1,
    crunchTimeLosses: 0,
    avgMargin: 1,
  },
  allCompetitionMatches: MOCK_DASHBOARD.matches,
};

const MOCK_BOXSCORE_STATUS = {
  leagueId: 1,
  dbbLeagueId: 52539,
  totalPlayedMatches: 11,
  cachedBoxscores: 11,
  missingBoxscores: 0,
  queueStatus: 'complete',
  activeRunId: null,
  lastSyncedAt: '2026-12-19T18:00:00Z',
};

const MOCK_LEAGUE_PLAYERS = {
  leagueId: 1,
  hasFullScouting: false,
  boxscoreStatus: MOCK_BOXSCORE_STATUS,
  anonymousCount: 2,
  players: [
    {
      personId: 830578,
      name: 'Katara Lischka',
      jerseyNo: '7',
      teamId: 102,
      teamName: 'MTV Stuttgart 2',
      teamShortName: 'MTVS2',
      games: 10,
      pts: 158,
      ppg: 15.8,
      twoMade: 56,
      threeMade: 9,
      threePg: 0.9,
      ftMade: 19,
      ftAtt: 38,
      ftPct: 50.0,
      fouls: 21,
      foulsPg: 2.1,
      eff: 185,
      effPg: 18.5,
    },
    {
      personId: 911,
      name: 'Lisa Bender',
      jerseyNo: '8',
      teamId: 101,
      teamName: 'USC Heidelberg 2',
      teamShortName: 'USCH2',
      games: 10,
      pts: 138,
      ppg: 13.8,
      twoMade: 44,
      threeMade: 12,
      threePg: 1.2,
      ftMade: 14,
      ftAtt: 20,
      ftPct: 70.0,
      fouls: 18,
      foulsPg: 1.8,
      eff: 176,
      effPg: 17.6,
    },
  ],
};

const MOCK_TEAM_ROSTER = {
  leagueId: 1,
  teamId: 102,
  teamName: 'MTV Stuttgart 2',
  hasFullScouting: false,
  boxscoreStatus: MOCK_BOXSCORE_STATUS,
  players: [MOCK_LEAGUE_PLAYERS.players[0]],
  anonymousSummary: {
    personId: 0,
    name: 'Anonyme Spieler (Team-Anteil)',
    jerseyNo: '—',
    teamId: 102,
    teamName: 'MTV Stuttgart 2',
    teamShortName: 'MTVS2',
    isAnonymous: true,
    games: 10,
    pts: 42,
    ppg: 4.2,
    twoMade: 15,
    threeMade: 2,
    threePg: 0.2,
    ftMade: 6,
    ftAtt: 12,
    ftPct: 50.0,
    fouls: 18,
    foulsPg: 1.8,
    eff: 36,
    effPg: 3.6,
  },
};

const MOCK_PLAYER_DETAIL = {
  leagueId: 1,
  leagueName: 'Regionalliga Baden-Württemberg Frauen',
  hasFullScouting: false,
  player: MOCK_LEAGUE_PLAYERS.players[0],
  percentiles: {
    ppg: 95,
    threePg: 74,
    ftPct: 44,
    effPg: 96,
    foulDiscipline: 71,
  },
  seasonHighPts: 24,
  doubleDigitGames: 9,
  gameLog: [
    {
      matchId: 2915152,
      matchDay: 2,
      kickoffDate: '2026-09-19',
      opponentTeamId: 103,
      opponentName: 'TS Durlach',
      opponentShortName: 'Dur',
      isHome: true,
      teamScore: 56,
      oppScore: 55,
      pts: 21,
      twoMade: 8,
      threeMade: 1,
      ftMade: 2,
      ftAtt: 4,
      fouls: 2,
      eff: 28,
    },
  ],
};

const MOCK_FINISHED_MATCH_STATS = {
  matchId: 2915152,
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
    { key: 'two', label: '2-Punkte Treffer', home: 19, guest: 17 },
    { key: 'three', label: '3-Punkte Treffer', home: 3, guest: 4 },
    { key: 'ft', label: 'Freiwürfe getroffen', home: 9, guest: 9 },
    { key: 'ftPct', label: 'Freiwurfquote', home: 52.9, guest: 64.3, unit: '%' },
    { key: 'fouls', label: 'Team-Fouls', home: 18, guest: 16, lowerIsBetter: true },
    { key: 'eff', label: 'Team-Effektivität', home: 68, guest: 63 },
  ],
  homeBoxscore: [
    {
      personId: 830578,
      name: 'Katara Lischka',
      jerseyNo: '7',
      teamId: 102,
      isHome: true,
      isAnonymous: false,
      pts: 21,
      twoMade: 8,
      threeMade: 1,
      ftMade: 2,
      ftAtt: 4,
      ftPct: 50.0,
      fouls: 2,
      eff: 28,
    },
    {
      personId: 0,
      name: 'Anonymer Spieler',
      jerseyNo: '**',
      teamId: 102,
      isHome: true,
      isAnonymous: true,
      pts: 4,
      twoMade: 2,
      threeMade: 0,
      ftMade: 0,
      ftAtt: 0,
      ftPct: 0,
      fouls: 2,
      eff: 6,
    },
  ],
  guestBoxscore: [
    {
      personId: 999009,
      name: 'Fritzi Flora Raubach',
      jerseyNo: '10',
      teamId: 103,
      isHome: false,
      isAnonymous: false,
      pts: 16,
      twoMade: 6,
      threeMade: 1,
      ftMade: 1,
      ftAtt: 2,
      ftPct: 50.0,
      fouls: 2,
      eff: 22,
    },
  ],
  topPerformers: [
    {
      personId: 830578,
      name: 'Katara Lischka',
      jerseyNo: '7',
      teamId: 102,
      isHome: true,
      isAnonymous: false,
      pts: 21,
      twoMade: 8,
      threeMade: 1,
      ftMade: 2,
      ftAtt: 4,
      ftPct: 50.0,
      fouls: 2,
      eff: 28,
    },
    {
      personId: 999009,
      name: 'Fritzi Flora Raubach',
      jerseyNo: '10',
      teamId: 103,
      isHome: false,
      isAnonymous: false,
      pts: 16,
      twoMade: 6,
      threeMade: 1,
      ftMade: 1,
      ftAtt: 2,
      ftPct: 50.0,
      fouls: 2,
      eff: 22,
    },
  ],
  preGamePreview: null,
};

const MOCK_UPCOMING_MATCH_STATS = {
  matchId: 2915201,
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
      teamId: 103,
      teamName: 'TS Durlach',
      shortName: 'Dur',
      rank: 3,
      games: 11,
      wins: 6,
      losses: 5,
      winRatePct: 55,
      ppg: 55.8,
      oppg: 53.1,
      diff: 30,
      form: ['L', 'W', 'L', 'W', 'W'],
    },
    guest: {
      teamId: 102,
      teamName: 'MTV Stuttgart 2',
      shortName: 'MTVS2',
      rank: 2,
      games: 11,
      wins: 8,
      losses: 3,
      winRatePct: 73,
      ppg: 63.4,
      oppg: 51.5,
      diff: 130,
      form: ['W', 'L', 'W', 'W', 'W'],
    },
    h2hMeetings: [
      {
        matchId: 2915152,
        matchDay: 2,
        kickoffDate: '2026-09-19',
        homeTeamId: 102,
        homeTeamName: 'MTV Stuttgart 2',
        homeTeamShortName: 'MTVS2',
        guestTeamId: 103,
        guestTeamName: 'TS Durlach',
        guestTeamShortName: 'Dur',
        result: '56:55',
        winnerTeamId: 102,
      },
    ],
  },
};

test.describe('Ligen & Stats Hub, League Dashboard & Team Detail (Phase 1)', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'ok', lastSyncedAt: '2026-12-19T18:00:00Z' }),
      });
    });

    await page.route(/\/api\/leagues(\?.*)?$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_LEAGUES),
      });
    });

    await page.route('**/api/leagues/1/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_DASHBOARD),
      });
    });

    await page.route('**/api/leagues/1/teams/102', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_TEAM_DETAIL),
      });
    });

    await page.route('**/api/teams/102**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_TEAM_DETAIL),
      });
    });

    await page.route('**/api/leagues/1/teams/102/roster', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_TEAM_ROSTER),
      });
    });

    await page.route('**/api/leagues/1/boxscores/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_BOXSCORE_STATUS),
      });
    });

    await page.route(/\/api\/leagues\/1\/players(\?.*)?$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_LEAGUE_PLAYERS),
      });
    });

    await page.route('**/api/leagues/1/players/830578', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_PLAYER_DETAIL),
      });
    });

    await page.route('**/api/matches/2915152/stats', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_FINISHED_MATCH_STATS),
      });
    });

    await page.route('**/api/matches/2915201/stats', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_UPCOMING_MATCH_STATS),
      });
    });

    await page.route('**/api/matches/2915152', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_DASHBOARD.matches[0]),
      });
    });

    await page.route('**/api/matches/2915201', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_DASHBOARD.matches[1]),
      });
    });

    await page.route(/\/api\/matches(\?.*)?$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_DASHBOARD.matches),
      });
    });
  });

  test('Navigates from NavigationDrawer to /leagues, opens dashboard tabs, and drills down to team detail', async ({
    page,
  }) => {
    await page.goto('/');

    // Open navigation drawer and click "Ligen & Stats"
    const menuBtn = page.getByTestId('nav-menu-button');
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    const leaguesNavItem = page.getByTestId('nav-item-leagues');
    await expect(leaguesNavItem).toBeVisible();
    await leaguesNavItem.click();

    await expect(page).toHaveURL(/\/leagues$/);
    await expect(page.getByText('Regionalliga Baden-Württemberg Frauen').first()).toBeVisible();

    // Open League Dashboard
    await page.getByTestId('league-card-1').first().click();
    await expect(page).toHaveURL(/\/leagues\/1$/);
    await expect(page.getByTestId('league-dashboard-hero')).toBeVisible();

    // Standings table shows overall and switches to Heim
    const heidelbergRow = page.locator('tbody tr', { hasText: 'USC Heidelberg 2' }).first();
    const stuttgartRow = page.locator('tbody tr', { hasText: 'MTV Stuttgart 2' }).first();
    await expect(heidelbergRow).toBeVisible();
    await page.getByRole('button', { name: 'Heim', exact: true }).click();
    await expect(stuttgartRow).toBeVisible();
    await page.getByRole('button', { name: 'Gesamt', exact: true }).click();

    // Switch to Spielplan & Ergebnisse tab
    await page.getByRole('tab', { name: /Spielplan/i }).click();
    await expect(page.getByText('56:55')).toBeVisible();

    // Switch to Spieler / Liga-Leader tab & open Player Detail Drawer
    await page.getByTestId('tab-players').click();
    await expect(page.getByText('Katara Lischka').first()).toBeVisible();
    await page.getByText('Katara Lischka').first().click();
    const playerDrawer = page.getByTestId('player-detail-drawer');
    await expect(playerDrawer).toBeVisible();
    await expect(playerDrawer.getByRole('cell', { name: '21', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(playerDrawer).toBeHidden();

    // Switch to Team-Stats & H2H tab
    await page.getByTestId('tab-stats').click();
    await expect(page.getByText(/Kreuztabelle/i).first()).toBeVisible();

    // Switch back to Tabelle & Charts and click MTV Stuttgart 2 row to open Team Detail
    await page.getByTestId('tab-standings').click();
    await stuttgartRow.click();

    await expect(page).toHaveURL(/\/leagues\/1\/teams\/102$/);
    await expect(page.getByRole('heading', { name: 'MTV Stuttgart 2' })).toBeVisible();
    await page.getByTestId('team-tab-roster').click();
    await expect(page.getByText('Anonyme Spieler (Team-Anteil)').first()).toBeVisible();
  });

  test('MatchDetailView renders quarters & boxscore for finished matches and pre-game preview for upcoming matches', async ({
    page,
  }) => {
    // 1. Finished match -> MatchStatsSection (quarters, butterfly, boxscore & anonymous player)
    await page.goto('/matches/2915152');
    const statsSection = page.getByTestId('match-stats-section');
    await expect(statsSection).toBeVisible();
    await expect(statsSection.getByText('Anonymer Spieler')).toBeVisible();
    await expect(statsSection.getByText('Katara Lischka').first()).toBeVisible();

    // Clicking a player opens PlayerDetailDrawer
    await statsSection.getByRole('cell', { name: /Katara Lischka/ }).click();
    await expect(page.getByTestId('player-detail-drawer')).toBeVisible();
    await page.keyboard.press('Escape');

    // 2. Upcoming match -> MatchPreGamePreview (ranks, form, H2H, league link)
    await page.goto('/matches/2915201');
    const preview = page.getByTestId('match-pregame-preview');
    await expect(preview).toBeVisible();
    await expect(preview.getByText('56:55')).toBeVisible();

    // Clicking "Liga & Tabelle öffnen" navigates internally to /leagues/1
    await preview.getByRole('button', { name: /Liga & Tabelle/i }).click();
    await expect(page).toHaveURL(/\/leagues\/1$/);
  });

  test('renders Share buttons across views and supports ?tab=, ?player=, and ?q= deep links', async ({
    page,
  }) => {
    // 1. Main Radar has Share button
    await page.goto('/');
    await expect(page.getByTestId('share-view-button')).toBeVisible();

    // 2. League Hub restores ?q= from URL and renders Share button
    await page.goto('/leagues?q=Oberliga');
    await expect(page.getByTestId('share-view-button')).toBeVisible();
    await expect(page.getByTestId('league-hub-search')).toHaveValue('Oberliga');

    // 3. League Dashboard syncs ?tab= & auto-opens PlayerDetailDrawer via ?player=
    await page.goto('/leagues/1?tab=players&player=7001');
    await expect(page.getByTestId('share-view-button')).toBeVisible();
    const drawer = page.getByTestId('player-detail-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByTestId('player-detail-share-button')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(page).toHaveURL(/\/leagues\/1\?tab=players$/);

    // 4. Team Detail renders Share button and auto-opens PlayerDetailDrawer via ?player=
    await page.goto('/leagues/1/teams/102?player=7001');
    await expect(page.getByTestId('share-view-button')).toBeVisible();
    await expect(page.getByTestId('player-detail-drawer')).toBeVisible();
  });
});
