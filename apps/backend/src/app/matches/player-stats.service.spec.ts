import type { Mock } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PgTable } from 'drizzle-orm/pg-core';
import {
  LeagueBoxscoreStatusResponse,
  LeagueDashboardResponse,
  MatchBoxscorePlayerRow,
} from '@heimspielradar/shared-types';
import { DRIZZLE_DB } from '../database/database.module';
import {
  leagues,
  matches,
  matchPlayerStats,
  MatchQuarterScoresRow,
  teams,
} from '../database/schema';
import { BoxscoreSyncService } from '../scraper/boxscore-sync.service';
import { LeagueStatsService } from './league-stats.service';
import { LeaguesController } from './leagues.controller';
import {
  aggregatePlayerRows,
  buildQuarterBreakdown,
  buildTeamComparison,
  computePercentiles,
  PlayerStatsService,
  RawPlayerStatRow,
} from './player-stats.service';

interface MockLeagueRow {
  id: number;
  dbbId: number;
  name: string;
}

interface MockTeamRow {
  id: number;
  dbbId: number;
  name: string;
  shortName: string | null;
}

interface MockGameLogJoinRow {
  stat: {
    matchId: number;
    leagueId: number;
    teamId: number;
    personId: number;
    pts: number;
    twoMade: number;
    threeMade: number;
    ftMade: number;
    ftAtt: number;
    fouls: number;
    eff: number;
    minutes: number;
    rebTotal: number;
    assists: number;
    steals: number;
    blocks: number;
    turnovers: number;
  };
  match: {
    id: number;
    matchDay: number;
    kickoffDate: string | null;
    kickoffTime: string | null;
    homeTeamId: number;
    guestTeamId: number;
    result: string | null;
  };
  homeTeam: MockTeamRow;
  guestTeam: MockTeamRow;
}

interface MockMatchJoinRow {
  match: {
    id: number;
    leagueId: number;
    matchDay: number;
    kickoffDate: string | null;
    kickoffTime: string | null;
    homeTeamId: number;
    guestTeamId: number;
    result: string | null;
    quarterScores: MatchQuarterScoresRow | null;
    boxscoreSyncedAt: Date | null;
  };
  league: MockLeagueRow;
  homeTeam: MockTeamRow;
  guestTeam: MockTeamRow;
}

interface MockSelection {
  match?: object;
  quarterScores?: object;
}

interface MockBoxscoreSyncService {
  enqueueLeagueBoxscoreSync: Mock;
  getLeagueBoxscoreStatus: Mock;
  syncMatchBoxscore: Mock;
}

interface MockLeagueStatsService {
  getLeagueDashboard: Mock;
}

class FakePlayerStatsDb {
  leagueRows: MockLeagueRow[] = [];
  teamRows: MockTeamRow[] = [];
  rawStatRows: RawPlayerStatRow[] = [];
  gameLogRows: MockGameLogJoinRow[] = [];
  matchRecordRows: MockMatchJoinRow[] = [];

  select(selection?: MockSelection) {
    return {
      from: (table: PgTable) => {
        if (table === leagues) {
          return {
            where: () => ({
              limit: (n: number) =>
                Promise.resolve(this.leagueRows.slice(0, n)),
            }),
          };
        }

        if (table === teams) {
          return {
            where: () => ({
              limit: (n: number) => Promise.resolve(this.teamRows.slice(0, n)),
            }),
          };
        }

        if (table === matches) {
          const isRefreshQuarterScores = Boolean(
            selection && 'quarterScores' in selection
          );

          const chain = {
            innerJoin: () => chain,
            where: () => ({
              limit: (n: number) => {
                if (isRefreshQuarterScores) {
                  return Promise.resolve(
                    this.matchRecordRows.slice(0, n).map((row) => ({
                      quarterScores: row.match.quarterScores,
                    }))
                  );
                }

                return Promise.resolve(this.matchRecordRows.slice(0, n));
              },
            }),
          };

          return chain;
        }

        if (table === matchPlayerStats) {
          const isGameLogQuery = Boolean(selection && 'match' in selection);
          let joinCount = 0;

          const chain = {
            innerJoin: () => {
              joinCount++;

              return chain;
            },
            where: () => {
              if (isGameLogQuery || joinCount >= 2) {
                return {
                  orderBy: () => Promise.resolve(this.gameLogRows),
                };
              }

              return Promise.resolve(this.rawStatRows);
            },
          };

          return chain;
        }

        return {
          where: () => Promise.resolve([]),
        };
      },
    };
  }
}

describe('PlayerStatsService', () => {
  let service: PlayerStatsService;
  let controller: LeaguesController;
  let fakeDb: FakePlayerStatsDb;
  let mockBoxscoreSyncService: MockBoxscoreSyncService;
  let mockLeagueStatsService: MockLeagueStatsService;

  const defaultBoxscoreStatus: LeagueBoxscoreStatusResponse = {
    leagueId: 7,
    dbbLeagueId: 52539,
    totalPlayedMatches: 10,
    cachedBoxscores: 10,
    missingBoxscores: 0,
    queueStatus: 'complete',
    activeRunId: null,
    lastSyncedAt: '2026-10-20T10:00:00.000Z',
  };

  const makeStatRow = (
    overrides: Partial<RawPlayerStatRow>
  ): RawPlayerStatRow => ({
    matchId: 1001,
    teamId: 1,
    teamDbbId: 101,
    teamName: 'SV 03 Tübingen',
    teamShortName: 'TÜB',
    personId: 5001,
    firstName: 'Max',
    lastName: 'Mustermann',
    jerseyNo: '7',
    isAnonymous: false,
    pts: 15,
    twoMade: 4,
    threeMade: 1,
    ftMade: 4,
    ftAtt: 5,
    fouls: 2,
    eff: 18,
    minutes: 0,
    rebOff: 0,
    rebDef: 0,
    rebTotal: 0,
    assists: 0,
    steals: 0,
    blocks: 0,
    turnovers: 0,
    ...overrides,
  });

  beforeEach(async () => {
    fakeDb = new FakePlayerStatsDb();

    mockBoxscoreSyncService = {
      enqueueLeagueBoxscoreSync: vi
        .fn()
        .mockResolvedValue(defaultBoxscoreStatus),
      getLeagueBoxscoreStatus: vi
        .fn()
        .mockResolvedValue(defaultBoxscoreStatus),
      syncMatchBoxscore: vi.fn().mockResolvedValue({
        matchId: 0,
        playerRowsCount: 0,
        quarterScores: null,
      }),
    };

    mockLeagueStatsService = {
      getLeagueDashboard: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [LeaguesController],
      providers: [
        PlayerStatsService,
        { provide: DRIZZLE_DB, useValue: fakeDb },
        { provide: BoxscoreSyncService, useValue: mockBoxscoreSyncService },
        { provide: LeagueStatsService, useValue: mockLeagueStatsService },
      ],
    }).compile();

    service = module.get<PlayerStatsService>(PlayerStatsService);
    controller = module.get<LeaguesController>(LeaguesController);
  });

  describe('computePercentiles', () => {
    it('ranks higher-is-better metrics ascending and inverts foulDiscipline (lower foulsPg = higher percentile)', () => {
      const rows = aggregatePlayerRows([
        makeStatRow({
          personId: 1,
          firstName: 'Top',
          lastName: 'Scorer',
          pts: 25,
          threeMade: 4,
          ftMade: 9,
          ftAtt: 10,
          eff: 30,
          fouls: 4,
          rebTotal: 10,
          assists: 6,
          steals: 3,
        }),
        makeStatRow({
          personId: 2,
          firstName: 'Mid',
          lastName: 'Guard',
          pts: 15,
          threeMade: 2,
          ftMade: 7,
          ftAtt: 10,
          eff: 18,
          fouls: 2,
          rebTotal: 5,
          assists: 3,
          steals: 2,
        }),
        makeStatRow({
          personId: 3,
          firstName: 'Clean',
          lastName: 'Bench',
          pts: 5,
          threeMade: 0,
          ftMade: 5,
          ftAtt: 10,
          eff: 6,
          fouls: 0,
          rebTotal: 2,
          assists: 1,
          steals: 0,
        }),
      ]);

      const topPct = computePercentiles(rows.players, 1, true);
      const cleanPct = computePercentiles(rows.players, 3, true);

      expect(topPct.ppg).toBe(99);
      expect(topPct.threePg).toBe(99);
      expect(topPct.ftPct).toBe(99);
      expect(topPct.effPg).toBe(99);
      expect(topPct.rpg).toBe(99);
      expect(topPct.apg).toBe(99);
      expect(topPct.spg).toBe(99);
      // Highest foulsPg (4.0) => lowest foulDiscipline
      expect(topPct.foulDiscipline).toBe(0);

      // Lowest foulsPg (0.0) => highest foulDiscipline
      expect(cleanPct.foulDiscipline).toBe(99);
      expect(cleanPct.ppg).toBe(0);
    });
  });

  describe('getLeaguePlayers', () => {
    it('excludes anonymous players (DSGVO), counts anonymousCount, and supports filtering, minGames, and sorting', async () => {
      fakeDb.leagueRows = [{ id: 7, dbbId: 52539, name: 'Regionalliga Frauen' }];

      fakeDb.rawStatRows = [
        // Player A: 2 games, 40 pts -> 20.0 ppg
        makeStatRow({
          matchId: 1,
          teamId: 1,
          teamName: 'MTV Stuttgart',
          teamShortName: 'MTV',
          personId: 101,
          firstName: 'Paula',
          lastName: 'Armbrust',
          pts: 22,
          threeMade: 2,
          eff: 24,
        }),
        makeStatRow({
          matchId: 2,
          teamId: 1,
          teamName: 'MTV Stuttgart',
          teamShortName: 'MTV',
          personId: 101,
          firstName: 'Paula',
          lastName: 'Armbrust',
          pts: 18,
          threeMade: 4,
          eff: 20,
        }),
        // Player B: 1 game, 28 pts -> 28.0 ppg (filtered out when minGames=2)
        makeStatRow({
          matchId: 1,
          teamId: 2,
          teamDbbId: 202,
          teamName: 'TS Durlach',
          teamShortName: 'DUR',
          personId: 102,
          firstName: 'Lina',
          lastName: 'Weidmann',
          pts: 28,
          threeMade: 5,
          eff: 30,
        }),
        // Anonymous player row (must be excluded from players[])
        makeStatRow({
          matchId: 1,
          teamId: 1,
          teamName: 'MTV Stuttgart',
          teamShortName: 'MTV',
          personId: 0,
          firstName: null,
          lastName: null,
          jerseyNo: '**',
          isAnonymous: true,
          pts: 12,
        }),
      ];

      const defaultRes = await controller.getLeaguePlayers(7);

      expect(mockBoxscoreSyncService.enqueueLeagueBoxscoreSync).toHaveBeenCalledWith(7);
      expect(defaultRes.anonymousCount).toBe(1);
      expect(defaultRes.players.map((p) => p.personId)).toEqual([102, 101]);
      expect(defaultRes.players.every((p) => p.personId > 0)).toBe(true);

      const minGamesRes = await controller.getLeaguePlayers(
        7,
        undefined,
        undefined,
        '2',
        'threePg',
        'desc'
      );

      expect(minGamesRes.players).toHaveLength(1);
      expect(minGamesRes.players[0].personId).toBe(101);
      expect(minGamesRes.players[0].threePg).toBe(3);

      const searchRes = await controller.getLeaguePlayers(
        7,
        'durlach',
        undefined,
        '1'
      );

      expect(searchRes.players.map((p) => p.personId)).toEqual([102]);

      const teamFilteredRes = await controller.getLeaguePlayers(
        7,
        undefined,
        '1'
      );

      expect(teamFilteredRes.players.map((p) => p.personId)).toEqual([101]);
    });
  });

  describe('getTeamRoster', () => {
    it('retains 0-point players and aggregates anonymous entries into anonymousSummary', async () => {
      fakeDb.leagueRows = [{ id: 7, dbbId: 52539, name: 'Regionalliga Frauen' }];
      fakeDb.teamRows = [
        { id: 1, dbbId: 101, name: 'MTV Stuttgart', shortName: 'MTV' },
      ];

      fakeDb.rawStatRows = [
        makeStatRow({
          matchId: 1,
          teamId: 1,
          teamName: 'MTV Stuttgart',
          teamShortName: 'MTV',
          personId: 201,
          firstName: 'Katara',
          lastName: 'Lischka',
          pts: 21,
          eff: 25,
        }),
        // 0-point player MUST be retained in team roster!
        makeStatRow({
          matchId: 1,
          teamId: 1,
          teamName: 'MTV Stuttgart',
          teamShortName: 'MTV',
          personId: 202,
          firstName: 'Defense',
          lastName: 'Specialist',
          pts: 0,
          twoMade: 0,
          threeMade: 0,
          ftMade: 0,
          ftAtt: 0,
          fouls: 3,
          eff: 1,
        }),
        // Two anonymous entries across 2 matches
        makeStatRow({
          matchId: 1,
          teamId: 1,
          teamName: 'MTV Stuttgart',
          teamShortName: 'MTV',
          personId: 0,
          firstName: null,
          lastName: null,
          jerseyNo: '**',
          isAnonymous: true,
          pts: 6,
          twoMade: 3,
          threeMade: 0,
          ftMade: 0,
          ftAtt: 2,
          fouls: 2,
          eff: 6,
        }),
        makeStatRow({
          matchId: 2,
          teamId: 1,
          teamName: 'MTV Stuttgart',
          teamShortName: 'MTV',
          personId: 0,
          firstName: null,
          lastName: null,
          jerseyNo: '**',
          isAnonymous: true,
          pts: 10,
          twoMade: 5,
          threeMade: 0,
          ftMade: 0,
          ftAtt: 0,
          fouls: 1,
          eff: 10,
        }),
      ];

      const roster = await controller.getTeamRoster(7, 1);

      expect(roster.teamName).toBe('MTV Stuttgart');
      expect(roster.players.map((p) => p.personId)).toEqual([201, 202]);
      expect(roster.players[1].pts).toBe(0);
      expect(roster.anonymousSummary).toMatchObject({
        personId: 0,
        name: 'Anonyme Spieler (Team-Anteil)',
        jerseyNo: '—',
        isAnonymous: true,
        games: 2,
        pts: 16,
        ppg: 8,
        eff: 16,
        effPg: 8,
      });
    });
  });

  describe('getPlayerDetail', () => {
    it('builds chronological game log, seasonHighPts, doubleDigitGames, and percentiles', async () => {
      fakeDb.leagueRows = [{ id: 7, dbbId: 52539, name: 'Regionalliga Frauen' }];

      fakeDb.rawStatRows = [
        makeStatRow({
          matchId: 2001,
          teamId: 1,
          teamName: 'MTV Stuttgart',
          teamShortName: 'MTV',
          personId: 830578,
          firstName: 'Katara',
          lastName: 'Lischka',
          pts: 21,
          threeMade: 1,
          ftMade: 2,
          ftAtt: 4,
          fouls: 2,
          eff: 28,
        }),
        makeStatRow({
          matchId: 2002,
          teamId: 1,
          teamName: 'MTV Stuttgart',
          teamShortName: 'MTV',
          personId: 830578,
          firstName: 'Katara',
          lastName: 'Lischka',
          pts: 9,
          threeMade: 1,
          ftMade: 2,
          ftAtt: 2,
          fouls: 1,
          eff: 12,
        }),
        makeStatRow({
          matchId: 2001,
          teamId: 2,
          teamName: 'TS Durlach',
          teamShortName: 'DUR',
          personId: 831253,
          firstName: 'Lina',
          lastName: 'Weidmann',
          pts: 8,
          threeMade: 0,
          ftMade: 0,
          ftAtt: 2,
          fouls: 4,
          eff: 5,
        }),
      ];

      const teamHome: MockTeamRow = {
        id: 1,
        dbbId: 101,
        name: 'MTV Stuttgart',
        shortName: 'MTV',
      };

      const teamOppA: MockTeamRow = {
        id: 2,
        dbbId: 102,
        name: 'TS Durlach',
        shortName: 'DUR',
      };

      const teamOppB: MockTeamRow = {
        id: 3,
        dbbId: 103,
        name: 'USC Freiburg',
        shortName: 'FRB',
      };

      // Intentionally supply out-of-order to verify chronological sorting
      fakeDb.gameLogRows = [
        {
          stat: {
            matchId: 2002,
            leagueId: 7,
            teamId: 1,
            personId: 830578,
            pts: 9,
            twoMade: 2,
            threeMade: 1,
            ftMade: 2,
            ftAtt: 2,
            fouls: 1,
            eff: 12,
            minutes: 0,
            rebTotal: 0,
            assists: 0,
            steals: 0,
            blocks: 0,
            turnovers: 0,
          },
          match: {
            id: 2002,
            matchDay: 3,
            kickoffDate: '2026-09-26',
            kickoffTime: '17:00',
            homeTeamId: 3,
            guestTeamId: 1,
            result: '60:72',
          },
          homeTeam: teamOppB,
          guestTeam: teamHome,
        },
        {
          stat: {
            matchId: 2001,
            leagueId: 7,
            teamId: 1,
            personId: 830578,
            pts: 21,
            twoMade: 8,
            threeMade: 1,
            ftMade: 2,
            ftAtt: 4,
            fouls: 2,
            eff: 28,
            minutes: 0,
            rebTotal: 0,
            assists: 0,
            steals: 0,
            blocks: 0,
            turnovers: 0,
          },
          match: {
            id: 2001,
            matchDay: 2,
            kickoffDate: '2026-09-19',
            kickoffTime: '15:00',
            homeTeamId: 1,
            guestTeamId: 2,
            result: '56:55',
          },
          homeTeam: teamHome,
          guestTeam: teamOppA,
        },
      ];

      const detail = await controller.getPlayerDetail(7, 830578);

      expect(detail.leagueName).toBe('Regionalliga Frauen');
      expect(detail.player.name).toBe('Katara Lischka');
      expect(detail.player.ppg).toBe(15);
      expect(detail.seasonHighPts).toBe(21);
      expect(detail.doubleDigitGames).toBe(1);
      expect(detail.percentiles.ppg).toBe(99);
      expect(detail.percentiles.foulDiscipline).toBe(99);
      expect(detail.gameLog).toHaveLength(2);
      expect(detail.gameLog[0]).toMatchObject({
        matchId: 2001,
        matchDay: 2,
        opponentTeamId: 2,
        opponentShortName: 'DUR',
        isHome: true,
        teamScore: 56,
        oppScore: 55,
        pts: 21,
      });
      expect(detail.gameLog[1]).toMatchObject({
        matchId: 2002,
        matchDay: 3,
        opponentTeamId: 3,
        opponentShortName: 'FRB',
        isHome: false,
        teamScore: 72,
        oppScore: 60,
        pts: 9,
      });
    });

    it('rejects personId <= 0 and unknown players with NotFoundException', async () => {
      fakeDb.leagueRows = [{ id: 7, dbbId: 52539, name: 'Regionalliga Frauen' }];

      await expect(service.getPlayerDetail(7, 0)).rejects.toThrow(
        NotFoundException
      );
      await expect(service.getPlayerDetail(7, 999999)).rejects.toThrow(
        NotFoundException
      );
    });
  });

  describe('LeaguesController boxscore endpoints', () => {
    it('delegates boxscore status and sync routes to BoxscoreSyncService', async () => {
      const status = await controller.getLeagueBoxscoreStatus(7);
      const syncRes = await controller.syncLeagueBoxscores(7);

      expect(mockBoxscoreSyncService.getLeagueBoxscoreStatus).toHaveBeenCalledWith(7);
      expect(mockBoxscoreSyncService.enqueueLeagueBoxscoreSync).toHaveBeenCalledWith(7);
      expect(status.queueStatus).toBe('complete');
      expect(syncRes.queueStatus).toBe('complete');
    });
  });

  describe('buildQuarterBreakdown', () => {
    it('computes cumulative home/guest totals and leadDiff across Q1-Q4 and OT1', () => {
      const breakdown = buildQuarterBreakdown({
        homeQ1: 20,
        guestQ1: 15,
        homeQ2: 14,
        guestQ2: 22,
        homeQ3: 18,
        guestQ3: 15,
        homeQ4: 20,
        guestQ4: 20,
        homeOt1: 11,
        guestOt1: 8,
        homeOt2: null,
        guestOt2: null,
      });

      expect(breakdown).toEqual([
        {
          label: 'Q1',
          homePts: 20,
          guestPts: 15,
          homeCum: 20,
          guestCum: 15,
          leadDiff: 5,
        },
        {
          label: 'Q2',
          homePts: 14,
          guestPts: 22,
          homeCum: 34,
          guestCum: 37,
          leadDiff: -3,
        },
        {
          label: 'Q3',
          homePts: 18,
          guestPts: 15,
          homeCum: 52,
          guestCum: 52,
          leadDiff: 0,
        },
        {
          label: 'Q4',
          homePts: 20,
          guestPts: 20,
          homeCum: 72,
          guestCum: 72,
          leadDiff: 0,
        },
        {
          label: 'OT1',
          homePts: 11,
          guestPts: 8,
          homeCum: 83,
          guestCum: 80,
          leadDiff: 3,
        },
      ]);
    });

    it('returns an empty array when quarterScores is null or undefined', () => {
      expect(buildQuarterBreakdown(null)).toEqual([]);
      expect(buildQuarterBreakdown(undefined)).toEqual([]);
    });
  });

  describe('buildTeamComparison', () => {
    const makeBoxscoreRow = (
      overrides: Partial<MatchBoxscorePlayerRow>
    ): MatchBoxscorePlayerRow => ({
      personId: 1,
      name: 'Spieler A',
      jerseyNo: '10',
      teamId: 1,
      isHome: true,
      isAnonymous: false,
      pts: 12,
      twoMade: 3,
      threeMade: 1,
      ftMade: 3,
      ftAtt: 4,
      ftPct: 75,
      fouls: 2,
      eff: 14,
      ...overrides,
    });

    it('computes standard comparison rows without full-scouting metrics when hasFullScouting is false', () => {
      const homeRows = [
        makeBoxscoreRow({
          twoMade: 5,
          threeMade: 2,
          ftMade: 4,
          ftAtt: 6,
          fouls: 3,
          eff: 20,
        }),
        makeBoxscoreRow({
          twoMade: 3,
          threeMade: 1,
          ftMade: 2,
          ftAtt: 3,
          fouls: 2,
          eff: 10,
        }),
      ];

      const guestRows = [
        makeBoxscoreRow({
          teamId: 2,
          isHome: false,
          twoMade: 6,
          threeMade: 4,
          ftMade: 3,
          ftAtt: 4,
          fouls: 4,
          eff: 24,
        }),
      ];

      const rows = buildTeamComparison(homeRows, guestRows, false);

      expect(rows).toEqual([
        { key: 'two', label: '2-Punkte Treffer', home: 8, guest: 6 },
        { key: 'three', label: '3-Punkte Treffer', home: 3, guest: 4 },
        { key: 'ft', label: 'Freiwürfe getroffen', home: 6, guest: 3 },
        {
          key: 'ftPct',
          label: 'Freiwurfquote',
          home: 66.7,
          guest: 75,
          unit: '%',
        },
        {
          key: 'fouls',
          label: 'Team-Fouls',
          home: 5,
          guest: 4,
          lowerIsBetter: true,
        },
        { key: 'eff', label: 'Team-Effektivität', home: 30, guest: 24 },
      ]);
    });

    it('includes full-scouting rows (reb, ast, stl, to) when hasFullScouting is true', () => {
      const homeRows = [
        makeBoxscoreRow({
          rebTotal: 12,
          assists: 7,
          steals: 4,
          turnovers: 3,
        }),
      ];

      const guestRows = [
        makeBoxscoreRow({
          teamId: 2,
          isHome: false,
          rebTotal: 9,
          assists: 5,
          steals: 2,
          turnovers: 6,
        }),
      ];

      const rows = buildTeamComparison(homeRows, guestRows, true);

      expect(rows).toHaveLength(10);
      expect(rows.slice(6)).toEqual([
        {
          key: 'reb',
          label: 'Rebounds',
          home: 12,
          guest: 9,
          fullScoutingOnly: true,
        },
        {
          key: 'ast',
          label: 'Assists',
          home: 7,
          guest: 5,
          fullScoutingOnly: true,
        },
        {
          key: 'stl',
          label: 'Steals',
          home: 4,
          guest: 2,
          fullScoutingOnly: true,
        },
        {
          key: 'to',
          label: 'Turnovers',
          home: 3,
          guest: 6,
          fullScoutingOnly: true,
          lowerIsBetter: true,
        },
      ]);
    });
  });

  describe('getMatchStats', () => {
    it('throws NotFoundException when match does not exist', async () => {
      fakeDb.matchRecordRows = [];

      await expect(service.getMatchStats(99999)).rejects.toThrow(
        NotFoundException
      );
    });

    it('triggers on-demand boxscore sync when boxscoreSyncedAt is null, preserves anonymous players, and returns quarters & teamComparison', async () => {
      const syncedQuarters: MatchQuarterScoresRow = {
        homeQ1: 18,
        guestQ1: 14,
        homeQ2: 16,
        guestQ2: 19,
        homeQ3: 22,
        guestQ3: 15,
        homeQ4: 19,
        guestQ4: 18,
      };

      fakeDb.matchRecordRows = [
        {
          match: {
            id: 55501,
            leagueId: 7,
            matchDay: 5,
            kickoffDate: '2026-10-18',
            kickoffTime: '18:00',
            homeTeamId: 1,
            guestTeamId: 2,
            result: '75:66',
            quarterScores: null,
            boxscoreSyncedAt: null,
          },
          league: { id: 7, dbbId: 52539, name: 'Regionalliga Frauen' },
          homeTeam: {
            id: 1,
            dbbId: 101,
            name: 'MTV Stuttgart',
            shortName: 'MTV',
          },
          guestTeam: {
            id: 2,
            dbbId: 102,
            name: 'TS Durlach',
            shortName: 'DUR',
          },
        },
      ];

      mockBoxscoreSyncService.syncMatchBoxscore.mockResolvedValueOnce({
        matchId: 55501,
        playerRowsCount: 3,
        quarterScores: syncedQuarters,
      });

      fakeDb.rawStatRows = [
        makeStatRow({
          matchId: 55501,
          teamId: 1,
          personId: 301,
          firstName: 'Katara',
          lastName: 'Lischka',
          pts: 24,
          twoMade: 7,
          threeMade: 2,
          ftMade: 4,
          ftAtt: 5,
          fouls: 2,
          eff: 29,
        }),
        makeStatRow({
          matchId: 55501,
          teamId: 1,
          personId: 0,
          firstName: null,
          lastName: null,
          jerseyNo: '**',
          isAnonymous: true,
          pts: 11,
          twoMade: 4,
          threeMade: 1,
          ftMade: 0,
          ftAtt: 0,
          fouls: 1,
          eff: 12,
        }),
        makeStatRow({
          matchId: 55501,
          teamId: 2,
          personId: 401,
          firstName: 'Lina',
          lastName: 'Weidmann',
          pts: 20,
          twoMade: 6,
          threeMade: 2,
          ftMade: 2,
          ftAtt: 4,
          fouls: 3,
          eff: 21,
        }),
      ];

      const stats = await service.getMatchStats(55501);

      expect(mockBoxscoreSyncService.syncMatchBoxscore).toHaveBeenCalledWith({
        matchId: 55501,
        leagueId: 7,
        dbbLeagueId: 52539,
        leagueName: 'Regionalliga Frauen',
        homeTeamId: 1,
        guestTeamId: 2,
      });

      expect(stats.isFinished).toBe(true);
      expect(stats.hasBoxscore).toBe(true);
      expect(stats.hasFullScouting).toBe(false);
      expect(stats.preGamePreview).toBeNull();
      expect(stats.quarters).toHaveLength(4);
      expect(stats.quarters[3]).toEqual({
        label: 'Q4',
        homePts: 19,
        guestPts: 18,
        homeCum: 75,
        guestCum: 66,
        leadDiff: 9,
      });

      expect(stats.homeBoxscore).toHaveLength(2);
      expect(stats.homeBoxscore[0]).toMatchObject({
        personId: 301,
        name: 'Katara Lischka',
        isHome: true,
        isAnonymous: false,
        pts: 24,
        ftPct: 80,
      });
      expect(stats.homeBoxscore[1]).toMatchObject({
        personId: 0,
        name: 'Anonymer Spieler',
        isHome: true,
        isAnonymous: true,
        pts: 11,
      });

      expect(stats.guestBoxscore).toHaveLength(1);
      expect(stats.topPerformers.map((p) => p.pts)).toEqual([24, 20, 11]);
      expect(stats.teamComparison).toHaveLength(6);
    });

    it('returns preGamePreview with standings ranks, form, winRatePct, and H2H meetings for upcoming matches', async () => {
      fakeDb.matchRecordRows = [
        {
          match: {
            id: 55502,
            leagueId: 7,
            matchDay: 14,
            kickoffDate: '2026-12-12',
            kickoffTime: '19:00',
            homeTeamId: 1,
            guestTeamId: 2,
            result: null,
            quarterScores: null,
            boxscoreSyncedAt: null,
          },
          league: { id: 7, dbbId: 52539, name: 'Regionalliga Frauen' },
          homeTeam: {
            id: 1,
            dbbId: 101,
            name: 'MTV Stuttgart',
            shortName: 'MTV',
          },
          guestTeam: {
            id: 2,
            dbbId: 102,
            name: 'TS Durlach',
            shortName: 'DUR',
          },
        },
      ];

      const mockDashboard: LeagueDashboardResponse = {
        league: { id: 7, dbbId: 52539, name: 'Regionalliga Frauen' },
        dbbStandingsUrl:
          'https://www.basketball-bund.net/static/#/liga/52539/tabelle',
        totalMatchDays: 22,
        currentMatchDay: 13,
        standings: {
          overall: [
            {
              rank: 2,
              teamId: 1,
              teamDbbId: 101,
              teamName: 'MTV Stuttgart',
              shortName: 'MTV',
              games: 10,
              wins: 8,
              losses: 2,
              points: 16,
              pointsFor: 720,
              pointsAgainst: 610,
              diff: 110,
              ppg: 72,
              oppg: 61,
              form: ['W', 'W', 'L', 'W', 'W'],
            },
            {
              rank: 5,
              teamId: 2,
              teamDbbId: 102,
              teamName: 'TS Durlach',
              shortName: 'DUR',
              games: 10,
              wins: 5,
              losses: 5,
              points: 10,
              pointsFor: 640,
              pointsAgainst: 650,
              diff: -10,
              ppg: 64,
              oppg: 65,
              form: ['L', 'W', 'L', 'W', 'L'],
            },
          ],
          home: [],
          away: [],
        },
        averages: { ppg: 68, oppg: 68, ftPct: 68, threePg: 5, foulsPg: 17 },
        rankHistory: [],
        teamStats: [],
        hasFullScouting: false,
        matches: [
          {
            id: 55001,
            leagueId: 7,
            league: { id: 7, dbbId: 52539, name: 'Regionalliga Frauen' },
            matchDay: 3,
            matchNo: 301,
            kickoffDate: '2026-10-03',
            kickoffTime: '17:00',
            homeTeam: {
              id: 2,
              dbbId: 102,
              name: 'TS Durlach',
              shortName: 'DUR',
            },
            guestTeam: {
              id: 1,
              dbbId: 101,
              name: 'MTV Stuttgart',
              shortName: 'MTV',
            },
            result: '62:70',
            confirmed: true,
          },
          {
            id: 55200,
            leagueId: 7,
            league: { id: 7, dbbId: 52539, name: 'Regionalliga Frauen' },
            matchDay: 9,
            matchNo: 901,
            kickoffDate: '2026-11-14',
            kickoffTime: '18:00',
            homeTeam: {
              id: 1,
              dbbId: 101,
              name: 'MTV Stuttgart',
              shortName: 'MTV',
            },
            guestTeam: {
              id: 2,
              dbbId: 102,
              name: 'TS Durlach',
              shortName: 'DUR',
            },
            result: '64:69',
            confirmed: true,
          },
          {
            id: 55502,
            leagueId: 7,
            league: { id: 7, dbbId: 52539, name: 'Regionalliga Frauen' },
            matchDay: 14,
            matchNo: 1401,
            kickoffDate: '2026-12-12',
            kickoffTime: '19:00',
            homeTeam: {
              id: 1,
              dbbId: 101,
              name: 'MTV Stuttgart',
              shortName: 'MTV',
            },
            guestTeam: {
              id: 2,
              dbbId: 102,
              name: 'TS Durlach',
              shortName: 'DUR',
            },
            result: null,
            confirmed: false,
          },
        ],
        crossTable: {},
      };

      mockLeagueStatsService.getLeagueDashboard.mockResolvedValueOnce(
        mockDashboard
      );

      const stats = await service.getMatchStats(55502);

      expect(mockBoxscoreSyncService.syncMatchBoxscore).not.toHaveBeenCalled();
      expect(mockLeagueStatsService.getLeagueDashboard).toHaveBeenCalledWith(7);
      expect(stats.isFinished).toBe(false);
      expect(stats.hasBoxscore).toBe(false);
      expect(stats.quarters).toEqual([]);
      expect(stats.teamComparison).toEqual([]);
      expect(stats.preGamePreview).toEqual({
        home: {
          teamId: 1,
          teamName: 'MTV Stuttgart',
          shortName: 'MTV',
          rank: 2,
          games: 10,
          wins: 8,
          losses: 2,
          winRatePct: 80,
          ppg: 72,
          oppg: 61,
          diff: 110,
          form: ['W', 'W', 'L', 'W', 'W'],
        },
        guest: {
          teamId: 2,
          teamName: 'TS Durlach',
          shortName: 'DUR',
          rank: 5,
          games: 10,
          wins: 5,
          losses: 5,
          winRatePct: 50,
          ppg: 64,
          oppg: 65,
          diff: -10,
          form: ['L', 'W', 'L', 'W', 'L'],
        },
        h2hMeetings: [
          {
            matchId: 55200,
            matchDay: 9,
            kickoffDate: '2026-11-14',
            homeTeamId: 1,
            homeTeamName: 'MTV Stuttgart',
            homeTeamShortName: 'MTV',
            guestTeamId: 2,
            guestTeamName: 'TS Durlach',
            guestTeamShortName: 'DUR',
            result: '64:69',
            winnerTeamId: 2,
          },
          {
            matchId: 55001,
            matchDay: 3,
            kickoffDate: '2026-10-03',
            homeTeamId: 2,
            homeTeamName: 'TS Durlach',
            homeTeamShortName: 'DUR',
            guestTeamId: 1,
            guestTeamName: 'MTV Stuttgart',
            guestTeamShortName: 'MTV',
            result: '62:70',
            winnerTeamId: 1,
          },
        ],
        prediction: expect.objectContaining({
          favorite: 'home',
          homeWinPct: expect.any(Number),
          guestWinPct: expect.any(Number),
          reasons: expect.any(Array),
        }),
      });

      const prediction = stats.preGamePreview?.prediction;

      expect(prediction).toBeDefined();
      expect((prediction?.homeWinPct ?? 0) + (prediction?.guestWinPct ?? 0)).toBe(100);
      expect(prediction?.homeWinPct).toBeGreaterThan(70);
      expect(prediction?.reasons.length).toBeGreaterThan(0);
    });
  });
});
