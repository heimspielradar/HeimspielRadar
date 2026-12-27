import type { Mock } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PgTable } from 'drizzle-orm/pg-core';
import { DRIZZLE_DB } from '../database/database.module';
import {
  leagues,
  matches,
  matchPlayerStats,
  MatchQuarterScoresRow,
  syncFailures,
  syncRuns,
} from '../database/schema';
import {
  BoxscoreSyncService,
  normalizeBoxscorePlayerRow,
} from './boxscore-sync.service';
import {
  DbbBoxscoreResponse,
  DbbClientService,
  extractQuarterScores,
} from './dbb-client.service';
import { TelegramNotifierService } from './telegram-notifier.service';

interface MockLeagueRecord {
  id: number;
  dbbId: number;
  name: string;
  boxscoresTrackedAt: Date | null;
  boxscoresSyncedAt: Date | null;
}

interface MockMatchRecord {
  id: number;
  leagueId: number;
  homeTeamId: number;
  guestTeamId: number;
  result: string | null;
  confirmed: boolean;
  quarterScores: MatchQuarterScoresRow | null;
  boxscoreSyncedAt: Date | null;
}

interface MockSyncRunRecord {
  id: number;
  syncType: string;
  target: string;
  startedAt: Date;
  finishedAt: Date | null;
  durationMs: number | null;
  totalLeagues: number;
  successfulLeagues: number;
  syncedMatches: number;
  geocodedVenues: number;
  failuresCount: number;
  status: string;
  errorMessage: string | null;
  createdAt: Date;
}

interface MockFailureRecord {
  id: number;
  entityType: string;
  dbbLeagueId: number;
  leagueName: string | null;
  dbbMatchId: number | null;
  verbandId: number | null;
  errorMessage: string;
  retryCount: number;
  failedAt: Date;
  updatedAt: Date;
}

interface MockSelectFields {
  id?: object;
}

interface MockUpdateValues {
  boxscoresTrackedAt?: Date | null;
  boxscoresSyncedAt?: Date | null;
  boxscoreSyncedAt?: Date | null;
  quarterScores?: MatchQuarterScoresRow | null;
  status?: string;
  syncedMatches?: number;
  failuresCount?: number;
  successfulLeagues?: number;
  finishedAt?: Date | null;
  durationMs?: number | null;
  errorMessage?: string | null;
}

type MockInsertValues =
  | Array<typeof matchPlayerStats.$inferInsert>
  | Partial<MockSyncRunRecord>
  | Partial<MockFailureRecord>;

interface MockDbbClient {
  fetchMatchBoxscore: Mock;
}

interface MockTelegramNotifier {
  updateLiveStatus: Mock;
  sendTestMessage: Mock;
}

class FakeBoxscoreDb {
  leagueRows: MockLeagueRecord[] = [];
  matchRows: MockMatchRecord[] = [];
  playerStatRows: Array<typeof matchPlayerStats.$inferInsert> = [];
  syncRunRows: MockSyncRunRecord[] = [];
  failureRows: MockFailureRecord[] = [];
  nextRunId = 100;
  nextFailureId = 1;
  leagueUpdates: MockUpdateValues[] = [];
  matchUpdates: MockUpdateValues[] = [];
  syncRunUpdates: MockUpdateValues[] = [];

  select(selection?: MockSelectFields) {
    return {
      from: (table: PgTable) => {
        if (table === leagues) {
          let isTrackedFilter = false;
          let limitCount: number | undefined;

          const execute = () => {
            let rows = [...this.leagueRows];

            if (isTrackedFilter) {
              rows = rows.filter((l) => l.boxscoresTrackedAt !== null);
            }

            if (limitCount !== undefined) {
              return Promise.resolve(rows.slice(0, limitCount));
            }

            return Promise.resolve(rows);
          };

          const chain = {
            where: () => {
              if (selection && Object.keys(selection).length === 1 && 'id' in selection) {
                isTrackedFilter = true;

                return execute();
              }

              return chain;
            },
            limit: (n: number) => {
              limitCount = n;

              return execute();
            },
          };

          return chain;
        }

        if (table === matches) {
          let hasLeagueJoin = false;

          const chain = {
            innerJoin: () => {
              hasLeagueJoin = true;

              return chain;
            },
            where: () => {
              if (hasLeagueJoin) {
                const joined = this.matchRows.map((m) => {
                  const league = this.leagueRows.find((l) => l.id === m.leagueId);

                  return {
                    id: m.id,
                    leagueId: m.leagueId,
                    homeTeamId: m.homeTeamId,
                    guestTeamId: m.guestTeamId,
                    dbbLeagueId: league?.dbbId ?? 0,
                    leagueName: league?.name ?? 'Liga',
                  };
                });

                return {
                  limit: (n: number) => Promise.resolve(joined.slice(0, n)),
                };
              }

              return Promise.resolve(
                this.matchRows.filter(
                  (m) => m.result !== null && m.result.trim() !== ''
                )
              );
            },
          };

          return chain;
        }

        if (table === syncRuns) {
          return {
            where: () => ({
              orderBy: () =>
                Promise.resolve(
                  this.syncRunRows.filter(
                    (r) =>
                      r.syncType === 'boxscores' &&
                      (r.status === 'queued' || r.status === 'running')
                  )
                ),
            }),
          };
        }

        if (table === syncFailures) {
          return {
            where: () => {
              const filtered = this.failureRows.filter(
                (f) => f.entityType === 'boxscore'
              );

              const resultPromise = Promise.resolve(filtered);

              return Object.assign(resultPromise, {
                limit: (n: number) => Promise.resolve(filtered.slice(0, n)),
              });
            },
          };
        }

        return {
          where: () => Promise.resolve([]),
        };
      },
    };
  }

  insert(table: PgTable) {
    return {
      values: (values: MockInsertValues) => {
        if (table === matchPlayerStats) {
          if (Array.isArray(values)) {
            this.playerStatRows.push(...values);
          }

          return Promise.resolve();
        }

        if (table === syncRuns && !Array.isArray(values)) {
          // SAFETY: Insert payload for syncRuns table conforms to Partial<MockSyncRunRecord>
          const v = values as Partial<MockSyncRunRecord>;

          const row: MockSyncRunRecord = {
            id: this.nextRunId++,
            syncType: v.syncType ?? 'boxscores',
            target: v.target ?? '',
            startedAt: v.startedAt ?? new Date(),
            finishedAt: null,
            durationMs: null,
            totalLeagues: v.totalLeagues ?? 1,
            successfulLeagues: v.successfulLeagues ?? 0,
            syncedMatches: v.syncedMatches ?? 0,
            geocodedVenues: 0,
            failuresCount: v.failuresCount ?? 0,
            status: v.status ?? 'queued',
            errorMessage: null,
            createdAt: new Date(),
          };

          this.syncRunRows.push(row);

          return {
            returning: () => Promise.resolve([row]),
          };
        }

        if (table === syncFailures && !Array.isArray(values)) {
          // SAFETY: Insert payload for syncFailures table conforms to Partial<MockFailureRecord>
          const v = values as Partial<MockFailureRecord>;

          const row: MockFailureRecord = {
            id: this.nextFailureId++,
            entityType: v.entityType ?? 'boxscore',
            dbbLeagueId: v.dbbLeagueId ?? 0,
            leagueName: v.leagueName ?? null,
            dbbMatchId: v.dbbMatchId ?? null,
            verbandId: v.verbandId ?? null,
            errorMessage: v.errorMessage ?? '',
            retryCount: v.retryCount ?? 0,
            failedAt: v.failedAt ?? new Date(),
            updatedAt: v.updatedAt ?? new Date(),
          };

          this.failureRows.push(row);

          return Promise.resolve();
        }

        return Promise.resolve();
      },
    };
  }

  update(table: PgTable) {
    return {
      set: (values: MockUpdateValues) => ({
        where: () => {
          if (table === leagues) {
            this.leagueUpdates.push(values);

            for (const league of this.leagueRows) {
              if (values.boxscoresTrackedAt !== undefined) {
                league.boxscoresTrackedAt = values.boxscoresTrackedAt;
              }

              if (values.boxscoresSyncedAt !== undefined) {
                league.boxscoresSyncedAt = values.boxscoresSyncedAt;
              }
            }
          }

          if (table === matches) {
            this.matchUpdates.push(values);

            for (const m of this.matchRows) {
              if (values.boxscoreSyncedAt !== undefined) {
                m.boxscoreSyncedAt = values.boxscoreSyncedAt;
              }

              if (values.quarterScores !== undefined) {
                m.quarterScores = values.quarterScores;
              }
            }
          }

          if (table === syncRuns) {
            this.syncRunUpdates.push(values);
            const last = this.syncRunRows[this.syncRunRows.length - 1];

            if (last) {
              Object.assign(last, values);
            }
          }

          if (table === syncFailures) {
            const first = this.failureRows.find(
              (f) => f.entityType === 'boxscore'
            );

            if (first) {
              if (
                values.errorMessage !== undefined &&
                values.errorMessage !== null
              ) {
                first.errorMessage = values.errorMessage;
              }

              first.retryCount += 1;
            }
          }

          return Promise.resolve();
        },
      }),
    };
  }

  delete(table: PgTable) {
    return {
      where: () => {
        if (table === matchPlayerStats) {
          this.playerStatRows = [];
        }

        if (table === syncFailures) {
          this.failureRows = this.failureRows.filter(
            (f) => f.entityType !== 'boxscore'
          );
        }

        return Promise.resolve();
      },
    };
  }
}

describe('BoxscoreSyncService', () => {
  let service: BoxscoreSyncService;
  let fakeDb: FakeBoxscoreDb;
  let mockDbbClient: MockDbbClient;
  let mockTelegramNotifier: MockTelegramNotifier;

  const sampleBoxscoreResponse: DbbBoxscoreResponse = {
    status: '0',
    message: '',
    data: {
      matchId: 2915152,
      matchDay: 2,
      result: '56:55',
      ergebnisbestaetigt: true,
      matchResult: {
        heimEndstand: 56,
        gastEndstand: 55,
        heimV1stand: 14,
        gastV1stand: 19,
        heimHalbzeitstand: 9,
        gastHalbzeitstand: 11,
        heimV3stand: 18,
        gastV3stand: 8,
        heimV4stand: 15,
        gastV4stand: 17,
        heimOt1stand: null,
        gastOt1stand: null,
        heimOt2stand: null,
        gastOt2stand: null,
      },
      matchBoxscore: {
        homePlayerStats: [
          {
            esz: 0,
            pts: 21,
            twoPoints: { made: 8, attempted: 0, quota: null },
            threePoints: { made: 1, attempted: 0, quota: null },
            onePoints: { made: 2, attempted: 4, quota: 0.5 },
            ro: 0,
            rd: 0,
            rt: 0,
            as: 0,
            st: 0,
            to: 0,
            bs: 0,
            fouls: 2,
            eff: 28,
            player: {
              playerId: 4419710,
              no: '7',
              person: {
                id: 830578,
                vorname: ' Katara ',
                nachname: ' Lischka ',
                anonym: false,
              },
              anonym: false,
            },
          },
          {
            esz: 0,
            pts: 6,
            twoPoints: { made: 3, attempted: 0, quota: null },
            threePoints: { made: 0, attempted: 0, quota: null },
            onePoints: { made: 0, attempted: 2, quota: 0 },
            ro: 0,
            rd: 0,
            rt: 0,
            as: 0,
            st: 0,
            to: 0,
            bs: 0,
            fouls: 2,
            eff: 6,
            player: {
              playerId: 0,
              no: '**',
              person: {
                id: 0,
                vorname: '***',
                nachname: '****',
                anonym: true,
              },
              anonym: true,
            },
          },
        ],
        guestPlayerStats: [
          {
            esz: 24,
            pts: 12,
            twoPoints: { made: 3, attempted: 0, quota: null },
            threePoints: { made: 2, attempted: 0, quota: null },
            onePoints: { made: 0, attempted: 0, quota: null },
            ro: 2,
            rd: 5,
            rt: 7,
            as: 4,
            st: 2,
            to: 1,
            bs: 1,
            fouls: 3,
            eff: 19,
            player: {
              playerId: 4402526,
              no: '11',
              person: {
                id: 831253,
                vorname: 'Lina',
                nachname: 'Weidmann',
                anonym: false,
              },
              anonym: false,
            },
          },
        ],
      },
    },
  };

  beforeEach(async () => {
    fakeDb = new FakeBoxscoreDb();

    mockDbbClient = {
      fetchMatchBoxscore: vi.fn().mockResolvedValue(sampleBoxscoreResponse),
    };

    mockTelegramNotifier = {
      updateLiveStatus: vi.fn(),
      sendTestMessage: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BoxscoreSyncService,
        { provide: DRIZZLE_DB, useValue: fakeDb },
        { provide: DbbClientService, useValue: mockDbbClient },
        { provide: TelegramNotifierService, useValue: mockTelegramNotifier },
      ],
    }).compile();

    service = module.get<BoxscoreSyncService>(BoxscoreSyncService);
  });

  describe('extractQuarterScores', () => {
    it('maps heimHalbzeitstand / gastHalbzeitstand to homeQ2 / guestQ2 (DBB quirk)', () => {
      const scores = extractQuarterScores(
        sampleBoxscoreResponse.data?.matchResult
      );

      expect(scores).toEqual({
        homeQ1: 14,
        guestQ1: 19,
        homeQ2: 9,
        guestQ2: 11,
        homeQ3: 18,
        guestQ3: 8,
        homeQ4: 15,
        guestQ4: 17,
        homeOt1: null,
        guestOt1: null,
        homeOt2: null,
        guestOt2: null,
      });

      // Verify Q1 + Q2 + Q3 + Q4 == 56:55 (confirming Halbzeitstand is Q2, not cumulative!)
      expect(
        (scores?.homeQ1 ?? 0) +
          (scores?.homeQ2 ?? 0) +
          (scores?.homeQ3 ?? 0) +
          (scores?.homeQ4 ?? 0)
      ).toBe(56);
      expect(
        (scores?.guestQ1 ?? 0) +
          (scores?.guestQ2 ?? 0) +
          (scores?.guestQ3 ?? 0) +
          (scores?.guestQ4 ?? 0)
      ).toBe(55);
    });

    it('returns null when matchResult is null or has no quarter values', () => {
      expect(extractQuarterScores(null)).toBeNull();
      expect(extractQuarterScores(undefined)).toBeNull();
      expect(
        extractQuarterScores({ heimEndstand: 80, gastEndstand: 70 })
      ).toBeNull();
    });
  });

  describe('normalizeBoxscorePlayerRow', () => {
    it('strips PII for anonymous players and preserves jerseyNo and stats', () => {
      const anonStat =
        sampleBoxscoreResponse.data!.matchBoxscore!.homePlayerStats![1];

      const row = normalizeBoxscorePlayerRow(anonStat, {
        matchId: 2915152,
        leagueId: 7,
        teamId: 10,
      });

      expect(row).toMatchObject({
        matchId: 2915152,
        leagueId: 7,
        teamId: 10,
        personId: 0,
        dbbPlayerId: null,
        firstName: null,
        lastName: null,
        jerseyNo: '**',
        isAnonymous: true,
        pts: 6,
        twoMade: 3,
        ftAtt: 2,
        fouls: 2,
        eff: 6,
      });
    });

    it('trims names and maps full scouting columns for non-anonymous players', () => {
      const guestStat =
        sampleBoxscoreResponse.data!.matchBoxscore!.guestPlayerStats![0];

      const row = normalizeBoxscorePlayerRow(guestStat, {
        matchId: 2915152,
        leagueId: 7,
        teamId: 20,
      });

      expect(row).toMatchObject({
        personId: 831253,
        dbbPlayerId: 4402526,
        firstName: 'Lina',
        lastName: 'Weidmann',
        jerseyNo: '11',
        isAnonymous: false,
        pts: 12,
        twoMade: 3,
        threeMade: 2,
        minutes: 24,
        rebOff: 2,
        rebDef: 5,
        rebTotal: 7,
        assists: 4,
        steals: 2,
        blocks: 1,
        turnovers: 1,
      });
    });
  });

  describe('syncMatchBoxscore & failure handling', () => {
    it('persists normalized home/guest rows, updates quarterScores, and never calls Telegram', async () => {
      fakeDb.matchRows = [
        {
          id: 2915152,
          leagueId: 7,
          homeTeamId: 10,
          guestTeamId: 20,
          result: '56:55',
          confirmed: true,
          quarterScores: null,
          boxscoreSyncedAt: null,
        },
      ];

      const res = await service.syncMatchBoxscore({
        matchId: 2915152,
        leagueId: 7,
        dbbLeagueId: 52539,
        leagueName: 'Regionalliga Frauen',
        homeTeamId: 10,
        guestTeamId: 20,
      });

      expect(res.playerRowsCount).toBe(3);
      expect(res.quarterScores?.homeQ2).toBe(9);
      expect(fakeDb.playerStatRows).toHaveLength(3);
      expect(fakeDb.playerStatRows[0].firstName).toBe('Katara');
      expect(fakeDb.playerStatRows[1].isAnonymous).toBe(true);
      expect(fakeDb.playerStatRows[1].firstName).toBeNull();
      expect(fakeDb.matchRows[0].boxscoreSyncedAt).toBeInstanceOf(Date);
      expect(mockTelegramNotifier.updateLiveStatus).not.toHaveBeenCalled();
    });

    it('records sync_failures with entityType=boxscore on error and clears on retry success', async () => {
      fakeDb.leagueRows = [
        {
          id: 7,
          dbbId: 52539,
          name: 'Regionalliga Frauen',
          boxscoresTrackedAt: null,
          boxscoresSyncedAt: null,
        },
      ];
      fakeDb.matchRows = [
        {
          id: 2915152,
          leagueId: 7,
          homeTeamId: 10,
          guestTeamId: 20,
          result: '56:55',
          confirmed: true,
          quarterScores: null,
          boxscoreSyncedAt: null,
        },
      ];

      mockDbbClient.fetchMatchBoxscore.mockRejectedValueOnce(
        new Error('DBB 503 Unavailable')
      );

      await expect(
        service.syncMatchBoxscore({
          matchId: 2915152,
          leagueId: 7,
          dbbLeagueId: 52539,
          leagueName: 'Regionalliga Frauen',
          homeTeamId: 10,
          guestTeamId: 20,
        })
      ).rejects.toThrow('DBB 503 Unavailable');

      expect(fakeDb.failureRows).toHaveLength(1);
      expect(fakeDb.failureRows[0]).toMatchObject({
        entityType: 'boxscore',
        dbbLeagueId: 52539,
        dbbMatchId: 2915152,
        errorMessage: 'DBB 503 Unavailable',
      });

      // Retry should resolve and clear the failure
      const retryRes = await service.retryFailedBoxscores();

      expect(retryRes).toEqual({
        retriedCount: 1,
        resolvedCount: 1,
        stillFailingCount: 0,
      });
      expect(fakeDb.failureRows).toHaveLength(0);
      expect(mockTelegramNotifier.updateLiveStatus).not.toHaveBeenCalled();
    });
  });

  describe('FIFO queue deduplication & status', () => {
    it('deduplicates concurrent enqueue calls for the same league and finishes cleanly without Telegram spam', async () => {
      fakeDb.leagueRows = [
        {
          id: 7,
          dbbId: 52539,
          name: 'Regionalliga Frauen',
          boxscoresTrackedAt: null,
          boxscoresSyncedAt: null,
        },
      ];
      fakeDb.matchRows = [
        {
          id: 2915152,
          leagueId: 7,
          homeTeamId: 10,
          guestTeamId: 20,
          result: '56:55',
          confirmed: true,
          quarterScores: null,
          boxscoreSyncedAt: null,
        },
      ];

      let resolveFetch!: (val: DbbBoxscoreResponse) => void;

      mockDbbClient.fetchMatchBoxscore.mockImplementationOnce(
        () =>
          new Promise<DbbBoxscoreResponse>((resolve) => {
            resolveFetch = resolve;
          })
      );

      const firstStatus = await service.enqueueLeagueBoxscoreSync(7);
      const secondStatus = await service.enqueueLeagueBoxscoreSync(7);

      expect(firstStatus.activeRunId).toBe(100);
      expect(secondStatus.activeRunId).toBe(100);
      expect(fakeDb.syncRunRows).toHaveLength(1);
      expect(fakeDb.syncRunRows[0].syncType).toBe('boxscores');
      expect(fakeDb.syncRunRows[0].target).toBe('league:52539');

      resolveFetch(sampleBoxscoreResponse);
      await service.waitForQueueIdle();

      expect(fakeDb.syncRunRows[0].status).toBe('success');
      expect(fakeDb.syncRunRows[0].syncedMatches).toBe(1);
      expect(fakeDb.leagueRows[0].boxscoresSyncedAt).toBeInstanceOf(Date);

      const completedStatus = await service.getLeagueBoxscoreStatus(7);

      expect(completedStatus.queueStatus).toBe('complete');
      expect(completedStatus.cachedBoxscores).toBe(1);
      expect(completedStatus.missingBoxscores).toBe(0);
      expect(mockTelegramNotifier.updateLiveStatus).not.toHaveBeenCalled();
    });

    it('returns complete immediately when all played matches are already synced', async () => {
      fakeDb.leagueRows = [
        {
          id: 7,
          dbbId: 52539,
          name: 'Regionalliga Frauen',
          boxscoresTrackedAt: new Date(),
          boxscoresSyncedAt: new Date(),
        },
      ];
      fakeDb.matchRows = [
        {
          id: 2915152,
          leagueId: 7,
          homeTeamId: 10,
          guestTeamId: 20,
          result: '56:55',
          confirmed: true,
          quarterScores: null,
          boxscoreSyncedAt: new Date(),
        },
      ];

      const status = await service.enqueueLeagueBoxscoreSync(7);

      expect(status.queueStatus).toBe('complete');
      expect(status.activeRunId).toBeNull();
      expect(fakeDb.syncRunRows).toHaveLength(0);
      expect(mockDbbClient.fetchMatchBoxscore).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when league does not exist', async () => {
      await expect(service.getLeagueBoxscoreStatus(999999)).rejects.toThrow(
        NotFoundException
      );
    });
  });
});
