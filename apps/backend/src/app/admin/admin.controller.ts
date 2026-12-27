import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Optional,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import {
  AdminStatusResponse,
  FeatureMatchDto,
  PaginatedMatchesResponse,
  SyncRun,
  SyncTriggerDto,
} from '@heimspielradar/shared-types';
import { DRIZZLE_DB, DrizzleDb } from '../database/database.module';
import { syncRuns } from '../database/schema';
import { BoxscoreSyncService } from '../scraper/boxscore-sync.service';
import { ScraperService } from '../scraper/scraper.service';
import { TelegramNotifierService } from '../scraper/telegram-notifier.service';
import { TopMatchScoringService } from '../scraper/top-match-scoring.service';
import { AdminApiGuard } from './admin-api.guard';
import { AdminService } from './admin.service';

function toSyncRunDto(row: typeof syncRuns.$inferSelect | null): SyncRun | null {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    syncType: row.syncType,
    target: row.target,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    durationMs: row.durationMs,
    totalLeagues: row.totalLeagues,
    successfulLeagues: row.successfulLeagues,
    syncedMatches: row.syncedMatches,
    geocodedVenues: row.geocodedVenues,
    failuresCount: row.failuresCount,
    status: row.status,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt,
  };
}

@Controller('admin')
@UseGuards(AdminApiGuard)
export class AdminController {
  constructor(
    private readonly scraperService: ScraperService,
    private readonly telegramNotifier: TelegramNotifierService,
    private readonly adminService: AdminService,
    @Optional() @Inject(DRIZZLE_DB) private readonly db: DrizzleDb | null,
    @Optional() private readonly topMatchScoringService?: TopMatchScoringService,
    @Optional() private readonly boxscoreSyncService?: BoxscoreSyncService
  ) {}

  @Get('status')
  async getStatus(): Promise<AdminStatusResponse> {
    const mem = process.memoryUsage();
    let databaseConnected = false;

    if (this.db) {
      try {
        await this.db.execute(sql`SELECT 1`);
        databaseConnected = true;
      } catch {
        databaseConnected = false;
      }
    }

    const activeSyncRunRaw = await this.scraperService.getActiveSyncRun();
    const recentRunsRaw = await this.scraperService.getRecentSyncRuns(1);

    const activeBoxscoreRunsRaw = this.boxscoreSyncService
      ? await this.boxscoreSyncService.getActiveBoxscoreRuns()
      : [];

    const activeSyncRun = toSyncRunDto(activeSyncRunRaw);
    const lastSyncRun = toSyncRunDto(recentRunsRaw[0] ?? null);

    const activeBoxscoreRuns = activeBoxscoreRunsRaw
      .map((row) => toSyncRunDto(row))
      .filter((row): row is SyncRun => row !== null);

    return {
      uptimeSeconds: Math.floor(process.uptime()),
      nodeVersion: process.version,
      memory: {
        heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 100) / 100,
        heapTotalMb: Math.round((mem.heapTotal / 1024 / 1024) * 100) / 100,
        rssMb: Math.round((mem.rss / 1024 / 1024) * 100) / 100,
      },
      databaseConnected,
      telegramConfigured: this.telegramNotifier.isConfigured(),
      activeSyncRun,
      lastSyncRun,
      activeBoxscoreRuns,
    };
  }

  @Get('sync-runs')
  async getSyncRuns(@Query('limit') limitQuery?: string) {
    const limit = limitQuery ? parseInt(limitQuery, 10) : 20;

    return this.scraperService.getRecentSyncRuns(isNaN(limit) ? 20 : limit);
  }

  @Get('failures')
  async getFailures() {
    return this.scraperService.getFailures();
  }

  @Post('sync/trigger')
  async triggerSync(@Body() dto: SyncTriggerDto) {
    if (dto.type === 'boxscores') {
      if (!this.boxscoreSyncService) {
        return {
          success: false,
          runId: 0,
          status: 'error',
        };
      }

      if (dto.target === 'tracked-leagues' || dto.target === 'all') {
        const res =
          await this.boxscoreSyncService.enqueueTrackedLeaguesBoxscoreSync();

        const firstActiveRunId =
          res.statuses.find(
            (s) => s.activeRunId !== null && s.activeRunId !== undefined
          )?.activeRunId ?? 0;

        return {
          success: true,
          runId: firstActiveRunId,
          status: res.enqueuedCount > 0 ? 'queued' : 'complete',
          trackedLeaguesCount: res.trackedLeaguesCount,
          enqueuedCount: res.enqueuedCount,
        };
      }

      if (dto.target.startsWith('league:')) {
        const leagueId = parseInt(dto.target.split(':')[1], 10);

        if (Number.isNaN(leagueId)) {
          throw new BadRequestException(
            `Invalid league target: "${dto.target}"`
          );
        }

        const status =
          await this.boxscoreSyncService.enqueueLeagueBoxscoreSync(leagueId);

        return {
          success: true,
          runId: status.activeRunId ?? 0,
          status: status.queueStatus,
          boxscoreStatus: status,
        };
      }

      throw new BadRequestException(
        `Unsupported boxscore sync target: "${dto.target}"`
      );
    }

    return this.scraperService.triggerAuditedSync({
      type: dto.type,
      target: dto.target,
    });
  }

  @Post('failures/retry')
  async retryFailures() {
    const leagueResult = await this.scraperService.retryFailed();

    if (!this.boxscoreSyncService) {
      return leagueResult;
    }

    const boxscoreResult =
      await this.boxscoreSyncService.retryFailedBoxscores();

    const remainingFailures = await this.scraperService.getFailures();

    const retriedCount =
      leagueResult.retriedCount + boxscoreResult.retriedCount;

    const resolvedCount =
      leagueResult.resolvedCount + boxscoreResult.resolvedCount;

    const stillFailingCount =
      leagueResult.stillFailingCount + boxscoreResult.stillFailingCount;

    return {
      retriedCount,
      resolvedCount,
      stillFailingCount,
      failures: remainingFailures,
      retriedLeagues: leagueResult.retriedLeagues,
      resolved: resolvedCount,
      stillFailing: stillFailingCount,
    };
  }

  @Post('telegram/test')
  async testTelegram() {
    return this.telegramNotifier.sendTestMessage();
  }

  @Get('matches/search')
  async searchMatches(@Query('q') query?: string) {
    return this.adminService.searchMatches(query);
  }

  @Get('matches/featured')
  async getFeaturedMatches(
    @Query('page') pageQuery?: string,
    @Query('limit') limitQuery?: string,
    @Query('query') queryParam?: string,
    @Query('q') qParam?: string
  ): Promise<PaginatedMatchesResponse> {
    const page = pageQuery !== undefined ? parseInt(pageQuery, 10) : 1;
    const limit = limitQuery !== undefined ? parseInt(limitQuery, 10) : 25;
    const query = queryParam ?? qParam;

    return this.adminService.getFeaturedMatches({
      page: isNaN(page) ? 1 : page,
      limit: isNaN(limit) ? 25 : limit,
      query,
    });
  }

  @Post('matches/:id/feature')
  async featureMatch(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: FeatureMatchDto
  ) {
    return this.adminService.featureMatch(id, dto);
  }

  @Post('top-matches/calculate')
  async calculateTopMatches() {
    if (!this.topMatchScoringService) {
      return {
        success: false,
        message: 'TopMatchScoringService not available',
        summary: null,
      };
    }

    const summary = await this.topMatchScoringService.calculateTopMatches();

    return {
      success: true,
      summary,
    };
  }
}
