import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PgTable } from 'drizzle-orm/pg-core';
import { LeagueBoxscoreStatusResponse } from '@sundayleague/shared-types';
import { DRIZZLE_DB } from '../database/database.module';
import {
  leagues,
  matchPlayerStats,
  teams,
} from '../database/schema';
import { BoxscoreSyncService } from '../scraper/boxscore-sync.service';
import { LeagueStatsService } from './league-stats.service';
import { LeaguesController } from './leagues.controller';
import {
  aggregatePlayerRows,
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

interface MockSelection {
  match?: object;
}

interface MockBoxscoreSyncService {
  enqueueLeagueBoxscoreSync: jest.Mock;
  getLeagueBoxscoreStatus: jest.Mock;
}

class FakePlayerStatsDb {
  leagueRows: MockLeagueRow[] = [];
  teamRows: MockTeamRow[] = [];
  rawStatRows: RawPlayerStatRow[] = [];
  gameLogRows: MockGameLogJoinRow[] = [];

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
      enqueueLeagueBoxscoreSync: jest
        .fn()
        .mockResolvedValue(defaultBoxscoreStatus),
      getLeagueBoxscoreStatus: jest
        .fn()
        .mockResolvedValue(defaultBoxscoreStatus),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [LeaguesController],
      providers: [
        PlayerStatsService,
        { provide: DRIZZLE_DB, useValue: fakeDb },
        { provide: BoxscoreSyncService, useValue: mockBoxscoreSyncService },
        { provide: LeagueStatsService, useValue: {} },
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
});
