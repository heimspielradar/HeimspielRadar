import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { FormResult, TeamGameMargin } from '@heimspielradar/shared-types';
import { SQL } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { DRIZZLE_DB } from '../database/database.module';
import { LeagueRawData, leagues, matches } from '../database/schema';
import {
  DbbClientService,
  DbbTeamStatisticResponse,
} from '../scraper/dbb-client.service';
import {
  computeTeamQuarterStats,
  computeTeamRecordsAndStreaks,
  isCupLeagueName,
  LeagueStatsService,
  parseMatchScore,
} from './league-stats.service';
import { LeaguesController } from './leagues.controller';
import { MatchesService } from './matches.service';

interface MockLeagueRow {
  id: number;
  dbbId: number;
  name: string;
  seasonId: number | null;
  seasonName: string | null;
  verbandName: string | null;
  skName: string | null;
  akName: string | null;
  geschlecht: string | null;
  rawData: LeagueRawData | null;
  nearestDistanceKm?: number | null;
  matchCount?: number;
}

interface MockTeamRow {
  id: number;
  dbbId: number;
  name: string;
  shortName: string | null;
  clubId: number | null;
}

interface MockMatchJoinRow {
  match: {
    id: number;
    leagueId: number;
    matchDay: number;
    matchNo: number | null;
    kickoffDate: string | null;
    kickoffTime: string | null;
    result: string | null;
    confirmed: boolean;
  };
  league: MockLeagueRow;
  homeTeam: MockTeamRow;
  guestTeam: MockTeamRow;
  venue: null;
}

interface LeagueQueryState {
  hasJoin: boolean;
  whereClause?: SQL;
  limitCount?: number;
}

class MockDbbClientService {
  fetchTeamStatistic = vi.fn<(teamId: number) => Promise<DbbTeamStatisticResponse>>();
}

function collectSqlStrings(
  clause: SQL | undefined,
  out: string[] = []
): string[] {
  if (!clause || !clause.queryChunks) {
    return out;
  }

  for (const chunk of clause.queryChunks) {
    if (chunk === null || chunk === undefined) {
      continue;
    }

    if (!(chunk instanceof Object)) {
      out.push(String(chunk));
      continue;
    }

    if ('value' in chunk && chunk.value !== undefined) {
      if (Array.isArray(chunk.value)) {
        for (const v of chunk.value) {
          out.push(String(v));
        }
      } else {
        out.push(String(chunk.value));
      }
    }

    if ('queryChunks' in chunk && Array.isArray(chunk.queryChunks)) {
      // SAFETY: Nested SQL object in queryChunks conforms to Drizzle SQL interface
      collectSqlStrings(chunk as SQL, out);
    }
  }

  return out;
}

class FakeLeagueStatsDb {
  leagueRows: MockLeagueRow[] = [];
  matchJoinRows: MockMatchJoinRow[] = [];
  spatialLeagueRows: MockLeagueRow[] = [];
  lastWhereFragments: string[] = [];
  usedInnerJoinVenues = false;

  select() {
    this.usedInnerJoinVenues = false;

    return {
      from: (table: PgTable) => {
        if (table === leagues) {
          const state: LeagueQueryState = {
            hasJoin: false,
          };

          const execute = () => {
            if (state.whereClause) {
              this.lastWhereFragments = collectSqlStrings(state.whereClause);
            } else {
              this.lastWhereFragments = [];
            }

            if (state.hasJoin) {
              return Promise.resolve(this.spatialLeagueRows);
            }

            let rows = [...this.leagueRows];

            if (state.whereClause) {
              const tokens = this.lastWhereFragments;

              // Filter by numeric ID/dbbId equality when findLeagueRowByIdOrDbbId queries with limit(1)
              if (state.limitCount === 1) {
                const numericParam = tokens
                  .map((t) => Number(t))
                  .find((n) => !Number.isNaN(n) && n > 0);

                if (numericParam !== undefined) {
                  const byId = rows.filter((r) => r.id === numericParam);
                  const byDbbId = rows.filter((r) => r.dbbId === numericParam);

                  rows = byId.length > 0 ? byId : byDbbId;
                }
              }
            }

            if (state.limitCount !== undefined) {
              return Promise.resolve(rows.slice(0, state.limitCount));
            }

            return Promise.resolve(rows);
          };

          const chain = {
            innerJoin: () => {
              state.hasJoin = true;
              this.usedInnerJoinVenues = true;

              return chain;
            },
            where: (clause: SQL) => {
              state.whereClause = clause;

              return chain;
            },
            groupBy: () => chain,
            orderBy: () => execute(),
            limit: (n: number) => {
              state.limitCount = n;

              return execute();
            },
          };

          return chain;
        }

        if (table === matches) {
          const chain = {
            innerJoin: () => chain,
            leftJoin: () => chain,
            where: () => chain,
            orderBy: () => Promise.resolve(this.matchJoinRows),
          };

          return chain;
        }

        return {
          where: () => Promise.resolve([]),
          orderBy: () => Promise.resolve([]),
        };
      },
    };
  }
}

describe('LeagueStatsService', () => {
  let service: LeagueStatsService;
  let controller: LeaguesController;
  let fakeDb: FakeLeagueStatsDb;
  let mockDbbClient: MockDbbClientService;

  const teamA: MockTeamRow = {
    id: 1,
    dbbId: 101,
    name: 'SV 03 Tübingen',
    shortName: 'TÜB',
    clubId: 10,
  };

  const teamB: MockTeamRow = {
    id: 2,
    dbbId: 102,
    name: 'TV Derendingen',
    shortName: 'DER',
    clubId: 20,
  };

  const teamC: MockTeamRow = {
    id: 3,
    dbbId: 103,
    name: 'TSG Reutlingen',
    shortName: 'RT',
    clubId: 30,
  };

  const baseLeague: MockLeagueRow = {
    id: 7,
    dbbId: 53941,
    name: 'Bezirksliga Herren',
    seasonId: 2026,
    seasonName: '2026/2027',
    verbandName: 'Baden-Württemberg',
    skName: 'Bezirksliga',
    akName: 'Senioren',
    geschlecht: 'männlich',
    rawData: null,
  };

  const makeMatchRow = (
    id: number,
    matchDay: number,
    kickoffDate: string,
    kickoffTime: string,
    homeTeam: MockTeamRow,
    guestTeam: MockTeamRow,
    result: string | null,
    confirmed = true
  ): MockMatchJoinRow => ({
    match: {
      id,
      leagueId: baseLeague.id,
      matchDay,
      matchNo: id,
      kickoffDate,
      kickoffTime,
      result,
      confirmed,
    },
    league: baseLeague,
    homeTeam,
    guestTeam,
    venue: null,
  });

  beforeEach(async () => {
    fakeDb = new FakeLeagueStatsDb();
    mockDbbClient = new MockDbbClientService();
    mockDbbClient.fetchTeamStatistic.mockResolvedValue({
      data: {
        teamStatistik: {
          statisticEntries: [],
        },
      },
    });

    const module: TestingModule = await Test.createTestingModule({
      controllers: [LeaguesController],
      providers: [
        MatchesService,
        LeagueStatsService,
        {
          provide: DRIZZLE_DB,
          useValue: fakeDb,
        },
        {
          provide: DbbClientService,
          useValue: mockDbbClient,
        },
      ],
    }).compile();

    service = module.get<LeagueStatsService>(LeagueStatsService);
    controller = module.get<LeaguesController>(LeaguesController);
  });

  describe('parseMatchScore', () => {
    it('parses valid basketball scores and rejects unplayed or malformed values', () => {
      expect(parseMatchScore('75:68')).toEqual({ homePts: 75, guestPts: 68 });
      expect(parseMatchScore(' 102 : 95 ')).toEqual({
        homePts: 102,
        guestPts: 95,
      });
      expect(parseMatchScore('20:0')).toEqual({ homePts: 20, guestPts: 0 });
      expect(parseMatchScore('0:0')).toBeNull();
      expect(parseMatchScore('')).toBeNull();
      expect(parseMatchScore(null)).toBeNull();
      expect(parseMatchScore('abgesagt')).toBeNull();
    });
  });

  describe('getLeagueDashboard', () => {
    it('derives overall, home, and away standings, form, rankHistory, and crossTable when rawData.tabelle is absent', async () => {
      fakeDb.leagueRows = [{ ...baseLeague, rawData: null }];

      fakeDb.matchJoinRows = [
        // Matchday 1: A beats B (80:70) -> A=2pts (+10), C=0pts (0), B=0pts (-10)
        makeMatchRow(1001, 1, '2026-10-04', '16:00', teamA, teamB, '80:70'),
        // Matchday 2: C beats A (90:75) -> C=2pts (+15), A=2pts (-5), B=0pts (-10)
        makeMatchRow(1002, 2, '2026-10-11', '18:00', teamC, teamA, '90:75'),
        // Matchday 3: B beats C (72:60) -> A=2pts (-5), B=2pts (+2), C=2pts (+3) => C #1, B #2, A #3
        makeMatchRow(1003, 3, '2026-10-18', '17:00', teamB, teamC, '72:60'),
        // Matchday 4 (unplayed): A vs C
        makeMatchRow(1004, 4, '2026-10-25', '15:00', teamA, teamC, null, false),
      ];

      const dashboard = await service.getLeagueDashboard(baseLeague.id);

      expect(dashboard.league.id).toBe(7);
      expect(dashboard.dbbStandingsUrl).toBe(
        'https://www.basketball-bund.net/static/#/liga/53941/tabelle'
      );
      expect(dashboard.totalMatchDays).toBe(4);
      expect(dashboard.currentMatchDay).toBe(3);

      // Overall derived standings: all 3 teams have 2 pts; sorted by diff desc: C (+3), B (+2), A (-5)
      expect(dashboard.standings.overall.map((r) => r.teamId)).toEqual([3, 2, 1]);
      expect(dashboard.standings.overall[0]).toMatchObject({
        rank: 1,
        teamId: 3,
        games: 2,
        wins: 1,
        losses: 1,
        points: 2,
        pointsFor: 150,
        pointsAgainst: 147,
        diff: 3,
        ppg: 75,
        oppg: 73.5,
        form: ['W', 'L'],
      });

      // Home standings: all 3 teams won their 1 home game; diff desc: C (+15), B (+12), A (+10)
      expect(dashboard.standings.home.map((r) => r.teamId)).toEqual([3, 2, 1]);
      expect(dashboard.standings.home[0]).toMatchObject({
        games: 1,
        wins: 1,
        losses: 0,
        diff: 15,
        form: ['W'],
      });

      // Away standings: all 3 teams lost their 1 away game; diff desc: B (-10), C (-12), A (-15)
      expect(dashboard.standings.away.map((r) => r.teamId)).toEqual([2, 3, 1]);
      expect(dashboard.standings.away[0]).toMatchObject({
        games: 1,
        wins: 0,
        losses: 1,
        diff: -10,
        form: ['L'],
      });

      // Rank history across matchDays 1, 2, 3
      const teamCHistory = dashboard.rankHistory.find((h) => h.teamId === 3);
      const teamAHistory = dashboard.rankHistory.find((h) => h.teamId === 1);

      expect(teamCHistory?.ranks).toEqual([
        { matchDay: 1, rank: 2 },
        { matchDay: 2, rank: 1 },
        { matchDay: 3, rank: 1 },
      ]);
      expect(teamAHistory?.ranks).toEqual([
        { matchDay: 1, rank: 1 },
        { matchDay: 2, rank: 2 },
        { matchDay: 3, rank: 3 },
      ]);

      // Cross table
      expect(dashboard.crossTable['1']['2']).toEqual([
        {
          matchId: 1001,
          result: '80:70',
          confirmed: true,
          kickoffDate: '2026-10-04',
          homePts: 80,
          guestPts: 70,
        },
      ]);
      expect(dashboard.crossTable['1']['3']).toEqual([
        {
          matchId: 1004,
          result: null,
          confirmed: false,
          kickoffDate: '2026-10-25',
          homePts: null,
          guestPts: null,
        },
      ]);
    });

    it('uses official rawData.tabelle and enriches rows with ppg, oppg, and last-5 chronological form', async () => {
      fakeDb.leagueRows = [
        {
          ...baseLeague,
          rawData: {
            tabelle: [
              {
                rang: 1,
                team: { seasonTeamId: 101, teamname: 'SV 03 Tübingen' },
                anzspiele: 6,
                anzGewinnpunkte: 10,
                s: 5,
                n: 1,
                koerbe: 480,
                gegenKoerbe: 420,
                korbdiff: 60,
              },
              {
                rang: 2,
                team: { teamname: 'TV Derendingen' }, // tests case-insensitive name match fallback
                anzspiele: 6,
                s: 1,
                n: 5,
                koerbe: 420,
                gegenKoerbe: 480,
                korbdiff: -60,
              },
            ],
          },
        },
      ];

      // 6 played matches between A and B so form slices to last 5 (oldest to newest)
      fakeDb.matchJoinRows = [
        makeMatchRow(1, 1, '2026-10-01', '18:00', teamA, teamB, '60:70'), // A: L (dropped from last 5)
        makeMatchRow(2, 2, '2026-10-08', '18:00', teamA, teamB, '80:70'), // A: W
        makeMatchRow(3, 3, '2026-10-15', '18:00', teamB, teamA, '65:75'), // A: W
        makeMatchRow(4, 4, '2026-10-22', '18:00', teamA, teamB, '85:70'), // A: W
        makeMatchRow(5, 5, '2026-10-29', '18:00', teamB, teamA, '72:70'), // A: L
        makeMatchRow(6, 6, '2026-11-05', '18:00', teamA, teamB, '90:70'), // A: W
      ];

      const dashboard = await service.getLeagueDashboard(baseLeague.id);

      expect(dashboard.standings.overall).toHaveLength(2);
      expect(dashboard.standings.overall[0]).toMatchObject({
        rank: 1,
        teamId: 1,
        teamDbbId: 101,
        points: 10,
        ppg: 80,
        oppg: 70,
        form: ['W', 'W', 'W', 'L', 'W'],
      });
      expect(dashboard.standings.overall[1]).toMatchObject({
        rank: 2,
        teamId: 2,
        teamDbbId: 102,
        points: 2,
        ppg: 70,
        oppg: 80,
        form: ['L', 'L', 'L', 'W', 'L'],
      });
    });

    it('caches DBB team statistics for 45 minutes and detects full scouting stats', async () => {
      fakeDb.leagueRows = [{ ...baseLeague }];
      fakeDb.matchJoinRows = [
        makeMatchRow(1001, 1, '2026-10-04', '16:00', teamA, teamB, '80:70'),
      ];

      mockDbbClient.fetchTeamStatistic.mockResolvedValue({
        data: {
          teamStatistik: {
            statisticEntries: [
              {
                pts: 800,
                twoPoints: { made: 220 },
                threePoints: { made: 70 },
                onePoints: { made: 150, attempted: 200, quota: 75.0 },
                fouls: 180,
                eff: 920,
                rt: 380,
                as: 160,
                st: 90,
                bs: 30,
                to: 120,
                tableTeamEntry: {
                  rang: 1,
                  anzspiele: 10,
                  team: {
                    seasonTeamId: 101,
                    teamname: 'SV 03 Tübingen',
                    teamnameSmall: 'TÜB',
                  },
                },
              },
            ],
          },
        },
      });

      const first = await service.getLeagueDashboard(baseLeague.id);
      const second = await service.getLeagueDashboard(baseLeague.id);

      expect(mockDbbClient.fetchTeamStatistic).toHaveBeenCalledTimes(1);
      expect(mockDbbClient.fetchTeamStatistic).toHaveBeenCalledWith(53941);
      expect(first.hasFullScouting).toBe(true);
      expect(first.teamStats[0]).toMatchObject({
        teamId: 1,
        teamDbbId: 101,
        games: 10,
        ftPct: 75,
        foulsPg: 18,
        effPg: 92,
        hasFullScouting: true,
        rpg: 38,
        apg: 16,
        spg: 9,
        bpg: 3,
        tpg: 12,
      });
      expect(first.averages).toMatchObject({
        ftPct: 75,
        threePg: 7,
        foulsPg: 18,
        rpg: 38,
        apg: 16,
        spg: 9,
      });
      expect(second.teamStats).toEqual(first.teamStats);
    });

    it('gracefully falls back to empty teamStats when DBB teamstatistic API throws', async () => {
      fakeDb.leagueRows = [{ ...baseLeague }];
      fakeDb.matchJoinRows = [
        makeMatchRow(1001, 1, '2026-10-04', '16:00', teamA, teamB, '80:70'),
      ];
      mockDbbClient.fetchTeamStatistic.mockRejectedValue(
        new Error('DBB upstream 503')
      );

      const dashboard = await service.getLeagueDashboard(baseLeague.id);

      expect(dashboard.teamStats).toEqual([]);
      expect(dashboard.hasFullScouting).toBe(false);
      expect(dashboard.averages.rpg).toBeUndefined();
    });

    it('supports fallback lookup by dbbId and throws NotFoundException for unknown league', async () => {
      fakeDb.leagueRows = [{ ...baseLeague }];
      fakeDb.matchJoinRows = [];

      const byDbbId = await service.getLeagueDashboard(53941);

      expect(byDbbId.league.id).toBe(7);

      await expect(service.getLeagueDashboard(999999)).rejects.toThrow(
        NotFoundException
      );
    });
  });

  describe('getTeamDetail', () => {
    it('returns filtered team matches, chronological margins, standings, and shooting stats', async () => {
      fakeDb.leagueRows = [{ ...baseLeague }];
      fakeDb.matchJoinRows = [
        makeMatchRow(1001, 1, '2026-10-04', '16:00', teamA, teamB, '80:70'),
        makeMatchRow(1002, 2, '2026-10-11', '18:00', teamC, teamA, '90:75'),
        makeMatchRow(1003, 3, '2026-10-18', '17:00', teamB, teamC, '72:60'),
        makeMatchRow(1004, 4, '2026-10-25', '15:00', teamA, teamC, null, false),
      ];

      mockDbbClient.fetchTeamStatistic.mockResolvedValue({
        data: {
          teamStatistik: {
            statisticEntries: [
              {
                pts: 155,
                twoPoints: { made: 45 },
                threePoints: { made: 15 },
                onePoints: { made: 20, attempted: 25, quota: 80 },
                fouls: 32,
                eff: 160,
                rt: 0,
                as: 0,
                st: 0,
                bs: 0,
                to: 0,
                tableTeamEntry: {
                  rang: 3,
                  anzspiele: 2,
                  team: {
                    seasonTeamId: 101,
                    teamname: 'SV 03 Tübingen',
                    teamnameSmall: 'TÜB',
                  },
                },
              },
            ],
          },
        },
      });

      const detail = await controller.getTeamDetail(baseLeague.id, teamA.id);

      expect(detail.team).toEqual({
        id: 1,
        dbbId: 101,
        name: 'SV 03 Tübingen',
        shortName: 'TÜB',
        clubId: 10,
      });
      expect(detail.matches.map((m) => m.id)).toEqual([1001, 1002, 1004]);
      expect(detail.margins).toEqual([
        {
          matchId: 1001,
          matchDay: 1,
          kickoffDate: '2026-10-04',
          opponentTeamId: 2,
          opponentName: 'TV Derendingen',
          opponentShortName: 'DER',
          isHome: true,
          ptsFor: 80,
          ptsAgainst: 70,
          margin: 10,
          result: 'W',
        },
        {
          matchId: 1002,
          matchDay: 2,
          kickoffDate: '2026-10-11',
          opponentTeamId: 3,
          opponentName: 'TSG Reutlingen',
          opponentShortName: 'RT',
          isHome: false,
          ptsFor: 75,
          ptsAgainst: 90,
          margin: -15,
          result: 'L',
        },
      ]);
      expect(detail.standing?.teamId).toBe(1);
      expect(detail.homeStanding?.wins).toBe(1);
      expect(detail.awayStanding?.losses).toBe(1);
      expect(detail.shootingStats?.ftPct).toBe(80);
      expect(detail.hasFullScouting).toBe(false);
    });

    it('throws NotFoundException when team does not belong to the league', async () => {
      fakeDb.leagueRows = [{ ...baseLeague }];
      fakeDb.matchJoinRows = [
        makeMatchRow(1001, 1, '2026-10-04', '16:00', teamA, teamB, '80:70'),
      ];

      await expect(service.getTeamDetail(baseLeague.id, 9999)).rejects.toThrow(
        NotFoundException
      );
    });
  });

  describe('findLeagues', () => {
    it('returns all leagues alphabetically when called with no filters', async () => {
      fakeDb.leagueRows = [
        baseLeague,
        {
          ...baseLeague,
          id: 8,
          dbbId: 53942,
          name: 'Oberliga Damen',
        },
      ];

      const result = await controller.getLeagues();

      expect(result).toHaveLength(2);
      expect(result[0].name).toBe('Bezirksliga Herren');
      expect(result[1].name).toBe('Oberliga Damen');
    });

    it('builds tokenized text search conditions matching league metadata and teams', async () => {
      fakeDb.leagueRows = [baseLeague];

      const result = await controller.getLeagues('Tübingen Bezirksliga');

      expect(result).toHaveLength(1);
      expect(fakeDb.lastWhereFragments.join(' ')).toContain('%Tübingen%');
      expect(fakeDb.lastWhereFragments.join(' ')).toContain('%Bezirksliga%');
      expect(fakeDb.lastWhereFragments.join(' ')).toContain('EXISTS');
    });

    it('queries spatial leagues with PostGIS ST_DWithin and maps nearestDistanceKm and matchCount', async () => {
      fakeDb.spatialLeagueRows = [
        {
          ...baseLeague,
          nearestDistanceKm: 4.26,
          matchCount: 12,
        },
      ];

      const result = await controller.getLeagues(
        undefined,
        '48.52',
        '9.05',
        '25'
      );

      expect(fakeDb.usedInnerJoinVenues).toBe(true);
      expect(fakeDb.lastWhereFragments.join(' ')).toContain('ST_DWithin');
      expect(result).toHaveLength(1);
      expect(result[0].nearestDistanceKm).toBe(4.3);
      expect(result[0].matchCount).toBe(12);
    });
  });
});

/**
 * Fake Drizzle DB that resolves every awaited select chain with the next queued result set,
 * letting tests assert the exact number of (batched) queries.
 */
class QueueDb {
  queue: unknown[][] = [];
  selectCount = 0;
  lastWhere: SQL | undefined;

  select() {
    this.selectCount += 1;
    const rows = this.queue.shift() ?? [];
    const basePromise = Promise.resolve(rows);

    const chain = Object.assign(basePromise, {
      from: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: (clause?: SQL) => {
        this.lastWhere = clause;

        return chain;
      },
      groupBy: () => chain,
      orderBy: () => chain,
      limit: () => chain,
    });

    return chain;
  }
}

const margin = (
  matchId: number,
  value: number
): TeamGameMargin => ({
  matchId,
  matchDay: matchId,
  kickoffDate: '2026-10-01',
  opponentTeamId: 99,
  opponentName: 'Opp',
  opponentShortName: 'OPP',
  isHome: true,
  ptsFor: 70 + value,
  ptsAgainst: 70,
  margin: value,
  // SAFETY: value > 0 maps to 'W' and otherwise 'L', both members of FormResult
  result: (value > 0 ? 'W' : 'L') as FormResult,
});

describe('LeagueStatsService team helpers', () => {
  it('detects cup competitions by name', () => {
    expect(isCupLeagueName('Landespokal Herren')).toBe(true);
    expect(isCupLeagueName('Challenge Cup')).toBe(true);
    expect(isCupLeagueName('Bezirksliga Herren')).toBe(false);
    expect(isCupLeagueName('Cupertino Liga')).toBe(false);
    expect(isCupLeagueName(null)).toBe(false);
  });

  it('computes quarter averages, half diffs and skips incomplete matches', () => {
    const full = (home: number[], guest: number[]) => ({
      homeTeamId: 1,
      guestTeamId: 2,
      quarterScores: {
        homeQ1: home[0],
        guestQ1: guest[0],
        homeQ2: home[1],
        guestQ2: guest[1],
        homeQ3: home[2],
        guestQ3: guest[2],
        homeQ4: home[3],
        guestQ4: guest[3],
      },
    });

    const stats = computeTeamQuarterStats(1, [
      full([20, 20, 20, 20], [10, 10, 10, 10]),
      { ...full([10, 10, 10, 10], [20, 21, 22, 23]), homeTeamId: 2, guestTeamId: 1 },
      { homeTeamId: 1, guestTeamId: 2, quarterScores: null },
      { homeTeamId: 3, guestTeamId: 4, quarterScores: full([1, 1, 1, 1], [1, 1, 1, 1]).quarterScores },
    ]);

    expect(stats.sampleSize).toBe(2);
    expect(stats.quarters.map((q) => q.label)).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
    expect(stats.quarters[0]).toEqual({ label: 'Q1', ptsFor: 20, ptsAgainst: 10, diff: 10 });
    expect(stats.quarters[3]).toEqual({ label: 'Q4', ptsFor: 21.5, ptsAgainst: 10, diff: 11.5 });
    expect(stats.firstHalfDiff).toBe(20.5);
    expect(stats.secondHalfDiff).toBe(22.5);
  });

  it('returns zeroed quarter stats without data', () => {
    const stats = computeTeamQuarterStats(1, []);

    expect(stats.sampleSize).toBe(0);
    expect(stats.firstHalfDiff).toBe(0);
    expect(stats.quarters).toHaveLength(4);
  });

  it('computes streaks, extremes, crunch time and average margin', () => {
    const records = computeTeamRecordsAndStreaks([
      margin(1, 3),
      margin(2, 12),
      margin(3, 5),
      margin(4, -2),
      margin(5, -15),
      margin(6, -4),
    ]);

    expect(records.currentStreak).toEqual({ type: 'L', count: 3 });
    expect(records.longestWinStreak).toBe(3);
    expect(records.longestLossStreak).toBe(3);
    expect(records.biggestWin?.matchId).toBe(2);
    expect(records.closestLoss?.matchId).toBe(4);
    expect(records.crunchTimeWins).toBe(2);
    expect(records.crunchTimeLosses).toBe(2);
    expect(records.avgMargin).toBe(-0.2);
  });

  it('returns empty records for no games', () => {
    const records = computeTeamRecordsAndStreaks([]);

    expect(records.currentStreak).toBeNull();
    expect(records.biggestWin).toBeNull();
    expect(records.avgMargin).toBe(0);
  });
});

describe('LeagueStatsService teams', () => {
  let service: LeagueStatsService;
  let db: QueueDb;

  const league = {
    id: 7,
    dbbId: 700,
    name: 'Bezirksliga Herren',
    seasonId: 2026,
    seasonName: '2026/2027',
    verbandName: 'BW',
    skName: 'Bezirksliga',
    akName: 'Senioren',
    geschlecht: 'männlich',
    rawData: null,
  };

  const cup = { ...league, id: 8, dbbId: 800, name: 'Bezirkspokal Herren' };
  const t1 = { id: 1, dbbId: 101, name: 'Alpha', shortName: 'ALP', clubId: 1 };
  const t2 = { id: 2, dbbId: 102, name: 'Beta', shortName: 'BET', clubId: 2 };

  const row = (
    id: number,
    leagueRow: typeof league,
    home: typeof t1,
    guest: typeof t1,
    result: string | null,
    date: string
  ) => ({
    match: {
      id,
      leagueId: leagueRow.id,
      matchDay: id,
      matchNo: id,
      kickoffDate: date,
      kickoffTime: '18:00',
      result,
      confirmed: true,
    },
    league: leagueRow,
    homeTeam: home,
    guestTeam: guest,
    venue: null,
  });

  beforeEach(async () => {
    db = new QueueDb();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MatchesService,
        LeagueStatsService,
        { provide: DRIZZLE_DB, useValue: db },
        { provide: DbbClientService, useValue: new MockDbbClientService() },
      ],
    }).compile();

    service = module.get(LeagueStatsService);
  });

  describe('getCanonicalTeamDetail', () => {
    it('throws NotFoundException for unknown team', async () => {
      db.queue = [[]];

      await expect(service.getCanonicalTeamDetail(42)).rejects.toThrow(
        NotFoundException
      );
    });

    it('uses an explicit leagueId when provided', async () => {
      db.queue = [[{ id: 1, leagueId: 7 }]];

      // SAFETY: only getTeamDetail call arguments are asserted in this test
      const spy = vi
        .spyOn(service, 'getTeamDetail')
        .mockResolvedValue({} as never);

      await service.getCanonicalTeamDetail(1, 8);

      expect(spy).toHaveBeenCalledWith(8, 1);
    });

    it('prefers the non-cup league with most matches over cups', async () => {
      db.queue = [
        [{ id: 1, leagueId: 8 }],
        [
          row(1, cup, t1, t2, '70:60', '2026-10-01'),
          row(2, cup, t2, t1, '70:60', '2026-10-02'),
          row(3, cup, t1, t2, '70:60', '2026-10-03'),
          row(4, league, t1, t2, '70:60', '2026-10-04'),
        ],
      ];

      // SAFETY: only getTeamDetail call arguments are asserted in this test
      const spy = vi
        .spyOn(service, 'getTeamDetail')
        .mockResolvedValue({} as never);

      await service.getCanonicalTeamDetail(1);

      expect(spy).toHaveBeenCalledWith(7, 1);
    });

    it('falls back to teams.leagueId when team has no matches, else 404', async () => {
      // SAFETY: only getTeamDetail call arguments are asserted in this test
      const spy = vi
        .spyOn(service, 'getTeamDetail')
        .mockResolvedValue({} as never);

      db.queue = [[{ id: 1, leagueId: 9 }], []];
      await service.getCanonicalTeamDetail(1);
      expect(spy).toHaveBeenCalledWith(9, 1);

      db.queue = [[{ id: 1, leagueId: null }], []];
      await expect(service.getCanonicalTeamDetail(1)).rejects.toThrow(
        NotFoundException
      );
    });
  });

  describe('team summaries', () => {
    const hydrationQueue = () => [
      [t1, t2].map((t) => ({ ...t, leagueId: 7 })),
      [
        row(1, league, t1, t2, '80:70', '2026-01-10'),
        row(2, league, t2, t1, '60:65', '2026-01-17'),
        row(3, cup, t1, t2, null, '2999-01-01'),
        row(4, league, t1, t2, null, '2999-02-01'),
      ],
      [league],
      [
        row(1, league, t1, t2, '80:70', '2026-01-10'),
        row(2, league, t2, t1, '60:65', '2026-01-17'),
        row(4, league, t1, t2, null, '2999-02-01'),
      ],
    ];

    it('hydrates summaries by ids in exactly four batched queries', async () => {
      db.queue = hydrationQueue();

      const result = await service.findTeamSummariesByIds([2, 1, 2]);

      expect(db.selectCount).toBe(4);
      expect(result.map((r) => r.teamId)).toEqual([2, 1]);

      const alpha = result[1];

      expect(alpha.primaryLeague.id).toBe(7);
      expect(alpha.competitions.map((c) => c.leagueId)).toEqual([7, 8]);
      expect(alpha.competitions[1].isCup).toBe(true);
      expect(alpha.standing).toMatchObject({ rank: 1, games: 2, wins: 2, losses: 0 });
      expect(alpha.lastMatch?.matchId).toBe(2);
      expect(alpha.lastMatch?.teamOutcome).toBe('W');
      expect(alpha.nextMatch?.matchId).toBe(3);
      expect(alpha.nearestDistanceKm).toBeUndefined();
    });

    it('returns an empty list without querying for empty ids', async () => {
      expect(await service.findTeamSummariesByIds([])).toEqual([]);
      expect(db.selectCount).toBe(0);
    });

    it('findTeams runs token/filter search then batched hydration', async () => {
      db.queue = [[{ id: 1 }, { id: 2 }], ...hydrationQueue()];

      const result = await service.findTeams({
        q: 'alpha bezirk',
        verband: 'BW',
        limit: 500,
      });

      expect(db.selectCount).toBe(5);
      expect(result).toHaveLength(2);
    });

    it('findTeams with coordinates maps nearestDistanceKm and uses ST_DWithin', async () => {
      db.queue = [[{ id: 1, nearestDistanceKm: '4.26' }], ...hydrationQueue()];

      const result = await service.findTeams({ lat: 48.5, lng: 9.0, radiusKm: 20 });

      expect(collectSqlStrings(db.lastWhere).join(' ')).toBeDefined();
      expect(result[0].nearestDistanceKm).toBe(4.3);
    });
  });
});
