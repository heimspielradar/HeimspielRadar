import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  GERMAN_BASKETBALL_VERBAENDE,
  VerbandInfo,
} from '@heimspielradar/shared-types';
import { BoxscoreSyncService } from './boxscore-sync.service';
import { getActiveVerbaende, ScraperService } from './scraper.service';
import { TopMatchScoringService } from './top-match-scoring.service';

export interface ActiveVerband {
  id: number;
  name: string;
}

export const ALL_VERBAENDE: readonly ActiveVerband[] =
  GERMAN_BASKETBALL_VERBAENDE.map((v) => ({
    id: v.id,
    name: v.name,
  }));

export const ACTIVE_VERBAENDE: readonly ActiveVerband[] = ALL_VERBAENDE;

export { getActiveVerbaende, type VerbandInfo };

const CRON_DEEP_SCHEDULE = process.env['CRON_DEEP_SCHEDULE'] || '0 2 * * 2';
const CRON_DELTA_SCHEDULE = process.env['CRON_DELTA_SCHEDULE'] || '0 5,18 * * *';

const CRON_MATCHDAY_PUSH_SCHEDULE =
  process.env['CRON_MATCHDAY_PUSH_SCHEDULE'] || '*/30 12-23 * * *';

@Injectable()
export class ScraperSchedulerService {
  private readonly logger = new Logger(ScraperSchedulerService.name);
  private isSyncRunning = false;

  constructor(
    private readonly scraperService: ScraperService,
    @Optional() private readonly topMatchScoringService?: TopMatchScoringService,
    @Optional() private readonly boxscoreSyncService?: BoxscoreSyncService
  ) {}

  get isRunning(): boolean {
    return this.isSyncRunning || this.scraperService.isSyncActive();
  }

  private isCronDisabled(): boolean {
    if (process.env['DISABLE_CRON'] === 'true') {
      return true;
    }

    if (process.env['ENABLE_CRON_SYNC'] === 'false') {
      return true;
    }

    return false;
  }

  /**
   * Daily Delta Sync: Frequent sync using Two-Tier Delta-Sync across all nationwide associations.
   * Default: Runs at 05:00 and 18:00 daily (configurable via CRON_DELTA_SCHEDULE).
   */
  @Cron(CRON_DELTA_SCHEDULE, { name: 'daily-verband-delta-sync' })
  async handleDailyDeltaSync(): Promise<void> {
    if (this.isCronDisabled()) {
      this.logger.log('Daily delta sync skipped (cron is disabled).');

      return;
    }

    if (this.isSyncRunning || this.scraperService.isSyncActive()) {
      this.logger.warn(
        'Daily delta sync skipped because another sync is currently active.'
      );

      return;
    }

    this.logger.log(
      'Starting scheduled daily delta sync for all nationwide associations...'
    );
    this.isSyncRunning = true;

    try {
      const result = await this.scraperService.executeAuditedSync({
        type: 'delta',
        target: 'all',
      });

      this.logger.log(
        `Scheduled daily delta sync completed in ${result.durationMs}ms: ` +
          `${result.successfulLeagues}/${result.totalLeagues} leagues, ` +
          `${result.syncedMatches} matches updated.`
      );

      if (this.boxscoreSyncService) {
        try {
          const boxscoreSummary =
            await this.boxscoreSyncService.enqueueTrackedLeaguesBoxscoreSync();

          this.logger.log(
            `Enqueued boxscore refresh for ${boxscoreSummary.enqueuedCount}/${boxscoreSummary.trackedLeaguesCount} tracked leagues.`
          );
        } catch (boxscoreErr) {
          this.logger.warn(
            'Failed to enqueue tracked leagues boxscore sync after daily delta sync:',
            boxscoreErr
          );
        }
      }
    } catch (error) {
      this.logger.error('Scheduled daily delta sync failed:', error);
    } finally {
      this.isSyncRunning = false;
    }
  }

  /**
   * Weekly Deep Sync: Discovers all leagues and updates full schedules across all nationwide associations.
   * Default: Runs every Tuesday at 02:00 AM (configurable via CRON_DEEP_SCHEDULE).
   */
  @Cron(CRON_DEEP_SCHEDULE, { name: 'weekly-bawue-full-sync' })
  async handleWeeklyDeepSync(): Promise<void> {
    if (this.isCronDisabled()) {
      this.logger.log('Weekly deep sync skipped (cron is disabled).');

      return;
    }

    if (this.isSyncRunning || this.scraperService.isSyncActive()) {
      this.logger.warn(
        'Weekly deep sync skipped because another sync is currently active.'
      );

      return;
    }

    this.logger.log(
      'Starting scheduled weekly deep sync for all nationwide associations...'
    );
    this.isSyncRunning = true;

    try {
      const result = await this.scraperService.executeAuditedSync({
        type: 'deep',
        target: 'all',
      });

      this.logger.log(
        `Scheduled weekly deep sync completed in ${result.durationMs}ms: ` +
          `${result.successfulLeagues}/${result.totalLeagues} leagues, ` +
          `${result.syncedMatches} matches synced, ${result.geocodedVenues} venues geocoded.`
      );
    } catch (error) {
      this.logger.error('Scheduled weekly deep sync failed:', error);
    } finally {
      this.isSyncRunning = false;
    }
  }

  /**
   * Backward-compatible alias for handleWeeklyDeepSync.
   */
  async handleWeeklyFullSync(): Promise<void> {
    return this.handleWeeklyDeepSync();
  }

  /**
   * Harmonized alias for handleDailyDeltaSync.
   */
  async handleWeekendMatchSync(): Promise<void> {
    return this.handleDailyDeltaSync();
  }

  /**
   * Targeted Matchday Push Sync: Refreshes leagues of teams with active auto-push subscriptions
   * every 30 minutes between 12:00 and 23:30 Europe/Berlin so results and short-notice
   * reschedules trigger notifications promptly without hammering all 295+ leagues.
   */
  @Cron(CRON_MATCHDAY_PUSH_SCHEDULE, {
    name: 'subscribed-teams-matchday-sync',
    timeZone: 'Europe/Berlin',
  })
  async handleSubscribedTeamsSync(): Promise<void> {
    if (this.isCronDisabled()) {
      return;
    }

    if (this.isSyncRunning || this.scraperService.isSyncActive()) {
      this.logger.debug(
        'Subscribed-teams matchday sync skipped because another sync is currently active.'
      );

      return;
    }

    this.isSyncRunning = true;

    try {
      const summary = await this.scraperService.syncSubscribedTeamLeagues();

      if (summary.leaguesSynced > 0 || summary.failedLeagues > 0) {
        this.logger.log(
          `Subscribed-teams matchday sync completed: ${summary.leaguesSynced} leagues synced ` +
            `(${summary.failedLeagues} failed), ${summary.syncedMatches} matches checked.`
        );
      }
    } catch (error) {
      this.logger.error('Subscribed-teams matchday sync failed:', error);
    } finally {
      this.isSyncRunning = false;
    }
  }

  /**
   * Daily Top Match Scoring: Evaluates and marks top matches per league at 02:00 Europe/Berlin daily.
   */
  @Cron('0 2 * * *', { name: 'daily-top-match-scoring', timeZone: 'Europe/Berlin' })
  async handleDailyTopMatchScoring(): Promise<void> {
    if (this.isCronDisabled()) {
      this.logger.log('Daily top match scoring skipped (cron is disabled).');

      return;
    }

    if (!this.topMatchScoringService) {
      this.logger.warn('TopMatchScoringService is not available.');

      return;
    }

    this.logger.log('Starting daily deterministic top match scoring at 02:00 Europe/Berlin...');

    try {
      const summary = await this.topMatchScoringService.calculateTopMatches();
      this.logger.log(
        `Top match scoring completed: ${summary.topMatchesFeatured} top matches featured across ` +
          `${summary.leaguesProcessed} leagues (${summary.matchesEvaluated} matches evaluated, ` +
          `${summary.preservedAdminCount} admin picks preserved).`
      );
    } catch (error) {
      this.logger.error('Daily top match scoring failed:', error);
    }
  }
}
