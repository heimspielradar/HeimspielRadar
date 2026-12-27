import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import {
  BoxscoreSyncQueueStatus,
  LeagueBoxscoreStatusResponse,
} from '@heimspielradar/shared-types';
import { DRIZZLE_DB, DrizzleDb } from '../database/database.module';
import {
  leagues,
  matches,
  matchPlayerStats,
  MatchQuarterScoresRow,
  syncFailures,
  syncRuns,
} from '../database/schema';
import {
  DbbBoxscorePlayerStat,
  DbbClientService,
  extractQuarterScores,
} from './dbb-client.service';

const UNCONFIRMED_STALE_MS = 6 * 60 * 60 * 1000;
const MATCH_CONCURRENCY = 4;

export interface SyncMatchBoxscoreParams {
  matchId: number;
  leagueId: number;
  dbbLeagueId: number;
  leagueName: string | null;
  homeTeamId: number;
  guestTeamId: number;
}

export interface SyncMatchBoxscoreResult {
  matchId: number;
  playerRowsCount: number;
  quarterScores: MatchQuarterScoresRow | null;
}

export interface RetryFailedBoxscoresResult {
  retriedCount: number;
  resolvedCount: number;
  stillFailingCount: number;
}

interface BoxscoreMatchTarget {
  id: number;
  homeTeamId: number;
  guestTeamId: number;
}

interface BoxscoreQueueJob {
  leagueId: number;
  dbbLeagueId: number;
  leagueName: string;
  runId: number;
  matches: BoxscoreMatchTarget[];
}

interface ResolvedLeagueRow {
  id: number;
  dbbId: number;
  name: string;
  boxscoresTrackedAt: Date | null;
  boxscoresSyncedAt: Date | null;
}

interface PlayedMatchRow {
  id: number;
  homeTeamId: number;
  guestTeamId: number;
  confirmed: boolean;
  boxscoreSyncedAt: Date | null;
}

/**
 * Normalizes a single DBB boxscore player stat entry into a match_player_stats insert row.
 * Strips PII for anonymous players (DSGVO compliance).
 */
export function normalizeBoxscorePlayerRow(
  stat: DbbBoxscorePlayerStat,
  context: {
    matchId: number;
    leagueId: number;
    teamId: number;
  }
): typeof matchPlayerStats.$inferInsert {
  const player = stat.player;
  const person = player?.person;

  const isAnonymous = Boolean(
    player?.anonym ||
      person?.anonym ||
      !person?.id ||
      person.id === 0
  );

  const dbbPlayerId =
    player?.playerId && player.playerId > 0 ? player.playerId : null;

  return {
    matchId: context.matchId,
    leagueId: context.leagueId,
    teamId: context.teamId,
    personId: isAnonymous ? 0 : (person?.id ?? 0),
    dbbPlayerId: isAnonymous ? null : dbbPlayerId,
    firstName: isAnonymous ? null : (person?.vorname?.trim() || null),
    lastName: isAnonymous ? null : (person?.nachname?.trim() || null),
    jerseyNo: player?.no ?? null,
    isAnonymous,
    pts: stat.pts ?? 0,
    twoMade: stat.twoPoints?.made ?? 0,
    threeMade: stat.threePoints?.made ?? 0,
    ftMade: stat.onePoints?.made ?? 0,
    ftAtt: stat.onePoints?.attempted ?? 0,
    fouls: stat.fouls ?? 0,
    eff: stat.eff ?? 0,
    minutes: stat.esz ?? 0,
    rebOff: stat.ro ?? 0,
    rebDef: stat.rd ?? 0,
    rebTotal: stat.rt ?? 0,
    assists: stat.as ?? 0,
    steals: stat.st ?? 0,
    blocks: stat.bs ?? 0,
    turnovers: stat.to ?? 0,
  };
}

@Injectable()
export class BoxscoreSyncService {
  private readonly logger = new Logger(BoxscoreSyncService.name);
  private readonly queue: BoxscoreQueueJob[] = [];
  private readonly queuedOrRunningLeagues = new Map<number, number>();
  private runningLeagueId: number | null = null;
  private isProcessing = false;
  private activeWorkerPromise: Promise<void> | null = null;
  private fallbackRunCounter = 1;

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: DrizzleDb | null,
    private readonly dbbClient: DbbClientService
  ) {}

  /**
   * Resolves a league row by internal ID or DBB league ID.
   */
  private async resolveLeague(leagueId: number): Promise<ResolvedLeagueRow> {
    if (!this.db) {
      throw new Error(
        'Database is not configured! Please set DATABASE_URL in .env.'
      );
    }

    const selectFields = {
      id: leagues.id,
      dbbId: leagues.dbbId,
      name: leagues.name,
      boxscoresTrackedAt: leagues.boxscoresTrackedAt,
      boxscoresSyncedAt: leagues.boxscoresSyncedAt,
    };

    const [byId] = await this.db
      .select(selectFields)
      .from(leagues)
      .where(eq(leagues.id, leagueId))
      .limit(1);

    if (byId) {
      return byId;
    }

    const [byDbbId] = await this.db
      .select(selectFields)
      .from(leagues)
      .where(eq(leagues.dbbId, leagueId))
      .limit(1);

    if (!byDbbId) {
      throw new NotFoundException(`League with ID ${leagueId} not found`);
    }

    return byDbbId;
  }

  /**
   * Loads all played matches (non-empty result) for a league.
   */
  private async getPlayedMatchesForLeague(
    leagueInternalId: number
  ): Promise<PlayedMatchRow[]> {
    if (!this.db) {
      return [];
    }

    return this.db
      .select({
        id: matches.id,
        homeTeamId: matches.homeTeamId,
        guestTeamId: matches.guestTeamId,
        confirmed: matches.confirmed,
        boxscoreSyncedAt: matches.boxscoreSyncedAt,
      })
      .from(matches)
      .where(
        and(
          eq(matches.leagueId, leagueInternalId),
          isNotNull(matches.result),
          sql`btrim(${matches.result}) != ''`
        )
      );
  }

  /**
   * Computes boxscore sync status for a league without triggering a sync.
   */
  async getLeagueBoxscoreStatus(
    leagueId: number
  ): Promise<LeagueBoxscoreStatusResponse> {
    const league = await this.resolveLeague(leagueId);
    const playedMatches = await this.getPlayedMatchesForLeague(league.id);
    const totalPlayedMatches = playedMatches.length;

    const cachedBoxscores = playedMatches.filter(
      (m) => m.boxscoreSyncedAt !== null
    ).length;

    const missingBoxscores = Math.max(0, totalPlayedMatches - cachedBoxscores);
    const activeRunId = this.queuedOrRunningLeagues.get(league.id) ?? null;

    let queueStatus: BoxscoreSyncQueueStatus = 'idle';

    if (this.runningLeagueId === league.id) {
      queueStatus = 'running';
    } else if (activeRunId !== null) {
      queueStatus = 'queued';
    } else if (totalPlayedMatches > 0 && missingBoxscores === 0) {
      queueStatus = 'complete';
    }

    return {
      leagueId: league.id,
      dbbLeagueId: league.dbbId,
      totalPlayedMatches,
      cachedBoxscores,
      missingBoxscores,
      queueStatus,
      activeRunId,
      lastSyncedAt: league.boxscoresSyncedAt
        ? league.boxscoresSyncedAt.toISOString()
        : null,
    };
  }

  /**
   * Synchronizes boxscore player rows and quarter scores for a single match.
   */
  async syncMatchBoxscore(
    params: SyncMatchBoxscoreParams
  ): Promise<SyncMatchBoxscoreResult> {
    if (!this.db) {
      throw new Error(
        'Database is not configured! Please set DATABASE_URL in .env.'
      );
    }

    try {
      const response = await this.dbbClient.fetchMatchBoxscore(params.matchId);
      const quarterScores = extractQuarterScores(response.data?.matchResult);

      const homeStats =
        response.data?.matchBoxscore?.homePlayerStats ?? [];

      const guestStats =
        response.data?.matchBoxscore?.guestPlayerStats ?? [];

      const playerRows: Array<typeof matchPlayerStats.$inferInsert> = [
        ...homeStats.map((stat) =>
          normalizeBoxscorePlayerRow(stat, {
            matchId: params.matchId,
            leagueId: params.leagueId,
            teamId: params.homeTeamId,
          })
        ),
        ...guestStats.map((stat) =>
          normalizeBoxscorePlayerRow(stat, {
            matchId: params.matchId,
            leagueId: params.leagueId,
            teamId: params.guestTeamId,
          })
        ),
      ];

      await this.db
        .delete(matchPlayerStats)
        .where(eq(matchPlayerStats.matchId, params.matchId));

      if (playerRows.length > 0) {
        await this.db.insert(matchPlayerStats).values(playerRows);
      }

      const now = new Date();

      await this.db
        .update(matches)
        .set({
          quarterScores,
          boxscoreSyncedAt: now,
          updatedAt: now,
        })
        .where(eq(matches.id, params.matchId));

      await this.clearBoxscoreFailure(params.matchId);

      return {
        matchId: params.matchId,
        playerRowsCount: playerRows.length,
        quarterScores,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      this.logger.warn(
        `Failed to sync boxscore for match ${params.matchId} (league ${params.dbbLeagueId}): ${errorMessage}`
      );

      await this.recordBoxscoreFailure({
        dbbLeagueId: params.dbbLeagueId,
        leagueName: params.leagueName,
        dbbMatchId: params.matchId,
        errorMessage,
      });

      throw error;
    }
  }

  /**
   * Enqueues a league for background boxscore synchronization on the dedicated FIFO lane.
   * Deduplicates concurrent requests for the same league and never triggers Telegram alerts.
   */
  async enqueueLeagueBoxscoreSync(
    leagueId: number
  ): Promise<LeagueBoxscoreStatusResponse> {
    if (!this.db) {
      throw new Error(
        'Database is not configured! Please set DATABASE_URL in .env.'
      );
    }

    const league = await this.resolveLeague(leagueId);
    const now = new Date();

    await this.db
      .update(leagues)
      .set({
        boxscoresTrackedAt: now,
        updatedAt: now,
      })
      .where(eq(leagues.id, league.id));

    const playedMatches = await this.getPlayedMatchesForLeague(league.id);
    const totalPlayedMatches = playedMatches.length;

    const cachedBoxscores = playedMatches.filter(
      (m) => m.boxscoreSyncedAt !== null
    ).length;

    const missingBoxscores = Math.max(0, totalPlayedMatches - cachedBoxscores);

    const existingRunId = this.queuedOrRunningLeagues.get(league.id);

    if (existingRunId !== undefined) {
      return {
        leagueId: league.id,
        dbbLeagueId: league.dbbId,
        totalPlayedMatches,
        cachedBoxscores,
        missingBoxscores,
        queueStatus: this.runningLeagueId === league.id ? 'running' : 'queued',
        activeRunId: existingRunId,
        lastSyncedAt: league.boxscoresSyncedAt
          ? league.boxscoresSyncedAt.toISOString()
          : null,
      };
    }

    const staleCutoff = now.getTime() - UNCONFIRMED_STALE_MS;

    const matchesToSync: BoxscoreMatchTarget[] = playedMatches
      .filter((m) => {
        if (m.boxscoreSyncedAt === null) {
          return true;
        }

        if (m.confirmed === false) {
          return m.boxscoreSyncedAt.getTime() < staleCutoff;
        }

        return false;
      })
      .map((m) => ({
        id: m.id,
        homeTeamId: m.homeTeamId,
        guestTeamId: m.guestTeamId,
      }));

    if (matchesToSync.length === 0) {
      return {
        leagueId: league.id,
        dbbLeagueId: league.dbbId,
        totalPlayedMatches,
        cachedBoxscores,
        missingBoxscores,
        queueStatus: 'complete',
        activeRunId: null,
        lastSyncedAt: league.boxscoresSyncedAt
          ? league.boxscoresSyncedAt.toISOString()
          : null,
      };
    }

    let runId = this.fallbackRunCounter++;

    const [insertedRun] = await this.db
      .insert(syncRuns)
      .values({
        syncType: 'boxscores',
        target: `league:${league.dbbId}`,
        startedAt: now,
        status: 'queued',
        totalLeagues: 1,
        successfulLeagues: 0,
        syncedMatches: 0,
        geocodedVenues: 0,
        failuresCount: 0,
      })
      .returning();

    if (insertedRun?.id) {
      runId = insertedRun.id;
    }

    this.queuedOrRunningLeagues.set(league.id, runId);
    this.queue.push({
      leagueId: league.id,
      dbbLeagueId: league.dbbId,
      leagueName: league.name,
      runId,
      matches: matchesToSync,
    });

    this.startWorker();

    return {
      leagueId: league.id,
      dbbLeagueId: league.dbbId,
      totalPlayedMatches,
      cachedBoxscores,
      missingBoxscores,
      queueStatus: this.runningLeagueId === league.id ? 'running' : 'queued',
      activeRunId: runId,
      lastSyncedAt: league.boxscoresSyncedAt
        ? league.boxscoresSyncedAt.toISOString()
        : null,
    };
  }

  /**
   * Enqueues boxscore synchronization for all tracked leagues (where boxscoresTrackedAt IS NOT NULL).
   */
  async enqueueTrackedLeaguesBoxscoreSync(): Promise<{
    trackedLeaguesCount: number;
    enqueuedCount: number;
    statuses: LeagueBoxscoreStatusResponse[];
  }> {
    if (!this.db) {
      return {
        trackedLeaguesCount: 0,
        enqueuedCount: 0,
        statuses: [],
      };
    }

    const trackedLeagues = await this.db
      .select({ id: leagues.id })
      .from(leagues)
      .where(isNotNull(leagues.boxscoresTrackedAt));

    const statuses: LeagueBoxscoreStatusResponse[] = [];
    let enqueuedCount = 0;

    for (const tracked of trackedLeagues) {
      try {
        const status = await this.enqueueLeagueBoxscoreSync(tracked.id);
        statuses.push(status);

        if (status.queueStatus === 'queued' || status.queueStatus === 'running') {
          enqueuedCount++;
        }
      } catch (err) {
        this.logger.warn(
          `Failed to enqueue tracked league ${tracked.id} for boxscore sync:`,
          err
        );
      }
    }

    return {
      trackedLeaguesCount: trackedLeagues.length,
      enqueuedCount,
      statuses,
    };
  }

  /**
   * Returns active ('queued' or 'running') boxscore sync_runs rows.
   */
  async getActiveBoxscoreRuns(): Promise<Array<typeof syncRuns.$inferSelect>> {
    if (!this.db) {
      return [];
    }

    try {
      return await this.db
        .select()
        .from(syncRuns)
        .where(
          and(
            eq(syncRuns.syncType, 'boxscores'),
            inArray(syncRuns.status, ['queued', 'running'])
          )
        )
        .orderBy(asc(syncRuns.startedAt));
    } catch (err) {
      this.logger.warn('Failed to query active boxscore runs:', err);

      return [];
    }
  }

  /**
   * Retries all recorded sync_failures entries with entityType = 'boxscore'.
   */
  async retryFailedBoxscores(): Promise<RetryFailedBoxscoresResult> {
    if (!this.db) {
      return {
        retriedCount: 0,
        resolvedCount: 0,
        stillFailingCount: 0,
      };
    }

    const failures = await this.db
      .select()
      .from(syncFailures)
      .where(eq(syncFailures.entityType, 'boxscore'));

    let retriedCount = 0;
    let resolvedCount = 0;
    let stillFailingCount = 0;

    for (const failure of failures) {
      if (!failure.dbbMatchId) {
        continue;
      }

      retriedCount++;

      const [matchRow] = await this.db
        .select({
          id: matches.id,
          leagueId: matches.leagueId,
          homeTeamId: matches.homeTeamId,
          guestTeamId: matches.guestTeamId,
          dbbLeagueId: leagues.dbbId,
          leagueName: leagues.name,
        })
        .from(matches)
        .innerJoin(leagues, eq(matches.leagueId, leagues.id))
        .where(eq(matches.id, failure.dbbMatchId))
        .limit(1);

      if (!matchRow) {
        await this.clearBoxscoreFailure(failure.dbbMatchId);
        resolvedCount++;
        continue;
      }

      try {
        await this.syncMatchBoxscore({
          matchId: matchRow.id,
          leagueId: matchRow.leagueId,
          dbbLeagueId: matchRow.dbbLeagueId,
          leagueName: matchRow.leagueName,
          homeTeamId: matchRow.homeTeamId,
          guestTeamId: matchRow.guestTeamId,
        });

        resolvedCount++;
      } catch {
        stillFailingCount++;
      }
    }

    return {
      retriedCount,
      resolvedCount,
      stillFailingCount,
    };
  }

  /**
   * Resolves once the currently active background FIFO worker finishes draining the queue.
   */
  async waitForQueueIdle(): Promise<void> {
    if (this.activeWorkerPromise) {
      await this.activeWorkerPromise;
    }
  }

  private startWorker(): void {
    if (this.isProcessing) {
      return;
    }

    this.activeWorkerPromise = this.processQueue().catch((err) => {
      this.logger.error('Boxscore sync queue worker crashed unexpectedly:', err);
    });
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;

    try {
      while (this.queue.length > 0) {
        const job = this.queue.shift();

        if (!job) {
          continue;
        }

        await this.processLeagueJob(job);
      }
    } finally {
      this.isProcessing = false;
      this.runningLeagueId = null;
      this.activeWorkerPromise = null;
    }
  }

  private async processLeagueJob(job: BoxscoreQueueJob): Promise<void> {
    this.runningLeagueId = job.leagueId;
    const startedAt = new Date();
    let syncedMatches = 0;
    let failuresCount = 0;
    let lastErrorMessage: string | null = null;

    try {
      if (this.db && job.runId > 0) {
        await this.db
          .update(syncRuns)
          .set({
            status: 'running',
            startedAt,
          })
          .where(eq(syncRuns.id, job.runId));
      }

      let nextIndex = 0;

      const matchWorker = async () => {
        while (nextIndex < job.matches.length) {
          const idx = nextIndex++;
          const target = job.matches[idx];

          try {
            await this.syncMatchBoxscore({
              matchId: target.id,
              leagueId: job.leagueId,
              dbbLeagueId: job.dbbLeagueId,
              leagueName: job.leagueName,
              homeTeamId: target.homeTeamId,
              guestTeamId: target.guestTeamId,
            });

            syncedMatches++;

            if (this.db && job.runId > 0) {
              await this.db
                .update(syncRuns)
                .set({ syncedMatches })
                .where(eq(syncRuns.id, job.runId));
            }
          } catch (err) {
            failuresCount++;
            lastErrorMessage =
              err instanceof Error ? err.message : String(err);
          }
        }
      };

      const workerCount = Math.min(MATCH_CONCURRENCY, job.matches.length);
      const workers = Array.from({ length: workerCount }, () => matchWorker());

      await Promise.all(workers);

      const finishedAt = new Date();
      const durationMs = finishedAt.getTime() - startedAt.getTime();

      let finalStatus: 'success' | 'partial' | 'error' = 'success';

      if (failuresCount > 0) {
        finalStatus = syncedMatches > 0 ? 'partial' : 'error';
      }

      const successfulLeagues = finalStatus === 'success' ? 1 : 0;

      if (this.db && job.runId > 0) {
        await this.db
          .update(syncRuns)
          .set({
            finishedAt,
            durationMs,
            successfulLeagues,
            syncedMatches,
            failuresCount,
            status: finalStatus,
            errorMessage: lastErrorMessage,
          })
          .where(eq(syncRuns.id, job.runId));
      }

      if (this.db && (syncedMatches > 0 || failuresCount === 0)) {
        await this.db
          .update(leagues)
          .set({
            boxscoresSyncedAt: finishedAt,
            updatedAt: finishedAt,
          })
          .where(eq(leagues.id, job.leagueId));
      }

      this.logger.log(
        `Finished boxscore sync for league ${job.dbbLeagueId} ("${job.leagueName}"): ` +
          `${syncedMatches}/${job.matches.length} matches synced (${failuresCount} failed) in ${durationMs}ms.`
      );
    } catch (err) {
      const finishedAt = new Date();
      const durationMs = finishedAt.getTime() - startedAt.getTime();
      const errorMessage = err instanceof Error ? err.message : String(err);

      this.logger.error(
        `Unexpected error processing boxscore sync job for league ${job.dbbLeagueId}:`,
        err
      );

      if (this.db && job.runId > 0) {
        try {
          await this.db
            .update(syncRuns)
            .set({
              finishedAt,
              durationMs,
              syncedMatches,
              failuresCount: Math.max(1, failuresCount),
              status: 'error',
              errorMessage,
            })
            .where(eq(syncRuns.id, job.runId));
        } catch (dbErr) {
          this.logger.warn(
            `Failed to finalize boxscore sync_runs row ${job.runId}:`,
            dbErr
          );
        }
      }
    } finally {
      this.queuedOrRunningLeagues.delete(job.leagueId);

      if (this.runningLeagueId === job.leagueId) {
        this.runningLeagueId = null;
      }
    }
  }

  private async recordBoxscoreFailure(data: {
    dbbLeagueId: number;
    leagueName?: string | null;
    dbbMatchId: number;
    errorMessage: string;
  }): Promise<void> {
    if (!this.db) {
      return;
    }

    try {
      const existing = await this.db
        .select()
        .from(syncFailures)
        .where(
          and(
            eq(syncFailures.entityType, 'boxscore'),
            eq(syncFailures.dbbMatchId, data.dbbMatchId)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        await this.db
          .update(syncFailures)
          .set({
            errorMessage: data.errorMessage,
            retryCount: sql`${syncFailures.retryCount} + 1`,
            updatedAt: new Date(),
            leagueName: data.leagueName ?? existing[0].leagueName,
          })
          .where(eq(syncFailures.id, existing[0].id));
      } else {
        const now = new Date();

        await this.db.insert(syncFailures).values({
          entityType: 'boxscore',
          dbbLeagueId: data.dbbLeagueId,
          leagueName: data.leagueName ?? null,
          dbbMatchId: data.dbbMatchId,
          verbandId: null,
          errorMessage: data.errorMessage,
          retryCount: 0,
          failedAt: now,
          updatedAt: now,
        });
      }
    } catch (err) {
      this.logger.warn(
        `Failed to record boxscore sync failure for match ${data.dbbMatchId}:`,
        err
      );
    }
  }

  private async clearBoxscoreFailure(dbbMatchId: number): Promise<void> {
    if (!this.db) {
      return;
    }

    try {
      await this.db
        .delete(syncFailures)
        .where(
          and(
            eq(syncFailures.entityType, 'boxscore'),
            eq(syncFailures.dbbMatchId, dbbMatchId)
          )
        );
    } catch (err) {
      this.logger.warn(
        `Failed to clear boxscore sync failure for match ${dbbMatchId}:`,
        err
      );
    }
  }
}
