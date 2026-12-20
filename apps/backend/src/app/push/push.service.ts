import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { DRIZZLE_DB, DrizzleDb } from '../database/database.module';
import {
  matches,
  pushReminders,
  systemSettings,
  teamPushDeliveries,
  teamPushSubscriptions,
  teams,
} from '../database/schema';
import type { PushLeadTime } from '../database/schema';
import type { RegisterPushReminderDto } from './dto/register-push-reminder.dto';
import type { RegisterTeamPushSubscriptionDto } from './dto/register-team-push-subscription.dto';
import {
  generateVapidKeys,
  isReminderDue,
  sendWebPushNotification,
} from './web-push.util';

export interface MatchUpdateSnapshot {
  matchId: number;
  kickoffDate?: string | null;
  kickoffTime?: string | null;
  venueId?: number | null;
  result?: string | null;
  homeTeamId?: number | null;
  guestTeamId?: number | null;
  previousKickoffDate?: string | null;
  previousKickoffTime?: string | null;
  previousVenueId?: number | null;
  previousResult?: string | null;
}

export const RESULT_PUSH_MAX_AGE_DAYS = 7;

export function parseValidResultScore(
  result?: string | null,
): { homePts: number; guestPts: number } | null {
  if (!result) {
    return null;
  }

  const parsed = result.trim().match(/^(\d+)\s*:\s*(\d+)$/);

  if (!parsed) {
    return null;
  }

  const homePts = Number.parseInt(parsed[1], 10);
  const guestPts = Number.parseInt(parsed[2], 10);

  if (
    !Number.isFinite(homePts) ||
    !Number.isFinite(guestPts) ||
    (homePts === 0 && guestPts === 0)
  ) {
    return null;
  }

  return { homePts, guestPts };
}

/**
 * Anti-spam guard: Result pushes only fire for matches whose kickoffDate is at most 7 days old.
 * Future kickoff dates are allowed so early-played ("vorverlegte") matches whose DBB date
 * has not been updated yet still trigger result pushes immediately.
 */
export function isRecentMatchForResultPush(
  kickoffDate?: string | null,
  now: Date = new Date(),
): boolean {
  if (!kickoffDate || !/^\d{4}-\d{2}-\d{2}$/.test(kickoffDate.trim())) {
    return false;
  }

  const matchDateMs = Date.parse(`${kickoffDate.trim()}T12:00:00Z`);

  if (!Number.isFinite(matchDateMs)) {
    return false;
  }

  const diffDays = (now.getTime() - matchDateMs) / (1000 * 60 * 60 * 24);

  return diffDays <= RESULT_PUSH_MAX_AGE_DAYS;
}

export interface TeamResultPushMessage {
  title: string;
  body: string;
}

export function formatTeamResultPushMessage(params: {
  followedTeamId: number;
  homeTeamId: number;
  homeTeamName: string;
  guestTeamName: string;
  homePts: number;
  guestPts: number;
}): TeamResultPushMessage {
  const isHome = params.followedTeamId === params.homeTeamId;
  const followedName = isHome ? params.homeTeamName : params.guestTeamName;
  const opponentName = isHome ? params.guestTeamName : params.homeTeamName;
  const teamPts = isHome ? params.homePts : params.guestPts;
  const oppPts = isHome ? params.guestPts : params.homePts;
  const scoreStr = `${params.homePts}:${params.guestPts}`;

  if (teamPts > oppPts) {
    return {
      title: `🏀 Endstand: ${followedName} gewinnt ${scoreStr}`,
      body: `Sieg gegen ${opponentName}! Tippe für Viertelstände & Boxscore.`,
    };
  }

  if (teamPts < oppPts) {
    return {
      title: `🏀 Endstand: ${followedName} verliert ${scoreStr}`,
      body: `Niederlage gegen ${opponentName}. Tippe für Viertelstände & Boxscore.`,
    };
  }

  return {
    title: `🏀 Endstand: ${params.homeTeamName} ${scoreStr} ${params.guestTeamName}`,
    body: 'Tippe für Spielbericht, Viertelstände & Boxscore.',
  };
}

export interface VapidPublicKeyResponse {
  publicKey: string;
}

export interface PushReminderCheckResult {
  sent: number;
  failed: number;
}

@Injectable()
export class PushService implements OnModuleInit {
  private readonly logger = new Logger(PushService.name);
  private vapidPublicKey = '';
  private vapidPrivateKey = '';
  private vapidSubject = 'mailto:info@heimspielradar.de';

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: DrizzleDb | null,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.initVapidKeys();
  }

  /**
   * 3-tier fallback for VAPID keys:
   * 1. Environment variables
   * 2. system_settings DB table
   * 3. Dynamically generated & persisted to system_settings
   */
  async initVapidKeys(): Promise<void> {
    this.vapidSubject =
      this.configService.get<string>('VAPID_SUBJECT') ||
      process.env['VAPID_SUBJECT'] ||
      'mailto:info@heimspielradar.de';

    const envPublic =
      this.configService.get<string>('VAPID_PUBLIC_KEY') ||
      process.env['VAPID_PUBLIC_KEY'];

    const envPrivate =
      this.configService.get<string>('VAPID_PRIVATE_KEY') ||
      process.env['VAPID_PRIVATE_KEY'];

    if (envPublic && envPrivate) {
      this.vapidPublicKey = envPublic.trim();
      this.vapidPrivateKey = envPrivate.trim();
      this.logger.log('Loaded VAPID keys from environment variables.');

      return;
    }

    if (this.db) {
      try {
        const storedKeys = await this.db
          .select()
          .from(systemSettings)
          .where(
            inArray(systemSettings.key, ['vapid_public_key', 'vapid_private_key']),
          );

        const dbPublic = storedKeys.find((k) => k.key === 'vapid_public_key')?.value;
        const dbPrivate = storedKeys.find((k) => k.key === 'vapid_private_key')?.value;

        if (dbPublic && dbPrivate) {
          this.vapidPublicKey = dbPublic.trim();
          this.vapidPrivateKey = dbPrivate.trim();
          this.logger.log('Loaded VAPID keys from database system_settings.');

          return;
        }

        // Generate new keys and persist to database
        const newKeys = generateVapidKeys();
        const now = new Date();

        await this.db
          .insert(systemSettings)
          .values([
            { key: 'vapid_public_key', value: newKeys.publicKey, updatedAt: now },
            { key: 'vapid_private_key', value: newKeys.privateKey, updatedAt: now },
          ])
          .onConflictDoUpdate({
            target: systemSettings.key,
            set: {
              value: systemSettings.value,
              updatedAt: now,
            },
          });

        this.vapidPublicKey = newKeys.publicKey;
        this.vapidPrivateKey = newKeys.privateKey;
        this.logger.log('Generated and persisted new VAPID keypair in system_settings.');

        return;
      } catch (err) {
        this.logger.warn('Failed to load or persist VAPID keys from database:', err);
      }
    }

    // Ephemeral fallback if database is unavailable
    const fallbackKeys = generateVapidKeys();
    this.vapidPublicKey = fallbackKeys.publicKey;
    this.vapidPrivateKey = fallbackKeys.privateKey;
    this.logger.warn('Using ephemeral VAPID keys (database unavailable).');
  }

  getVapidPublicKey(): VapidPublicKeyResponse {
    return { publicKey: this.vapidPublicKey };
  }

  getVapidPrivateKey(): string {
    return this.vapidPrivateKey;
  }

  getVapidSubject(): string {
    return this.vapidSubject;
  }

  async registerReminder(dto: RegisterPushReminderDto) {
    const endpoint = dto.subscription?.endpoint || dto.endpoint;
    const p256dh = dto.subscription?.keys?.p256dh || dto.p256dh;
    const auth = dto.subscription?.keys?.auth || dto.auth;

    if (!dto.matchId || !Number.isFinite(Number(dto.matchId))) {
      throw new BadRequestException('A valid matchId is required.');
    }

    if (!dto.leadTime || !['1h', '2h', '1d'].includes(dto.leadTime)) {
      throw new BadRequestException("Invalid leadTime. Expected '1h', '2h', or '1d'.");
    }

    if (!endpoint || !p256dh || !auth) {
      throw new BadRequestException(
        'Push subscription details (endpoint, p256dh, auth) are required.',
      );
    }

    if (!this.db) {
      throw new InternalServerErrorException('Database connection is not available.');
    }

    const match = await this.db.query.matches.findFirst({
      where: eq(matches.id, dto.matchId),
    });

    if (!match) {
      throw new NotFoundException(`Match with ID ${dto.matchId} not found.`);
    }

    const now = new Date();

    await this.db
      .insert(pushReminders)
      .values({
        endpoint,
        p256dh,
        auth,
        matchId: dto.matchId,
        leadTime: dto.leadTime,
        reminderSentAt: null,
        kickoffDate: match.kickoffDate,
        kickoffTime: match.kickoffTime,
        venueId: match.venueId,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [pushReminders.endpoint, pushReminders.matchId],
        set: {
          leadTime: dto.leadTime,
          p256dh,
          auth,
          kickoffDate: match.kickoffDate,
          kickoffTime: match.kickoffTime,
          venueId: match.venueId,
          reminderSentAt: null,
          updatedAt: now,
        },
      });

    return {
      success: true,
      matchId: dto.matchId,
      leadTime: dto.leadTime,
    };
  }

  async deleteReminder(matchId: number, endpoint?: string) {
    if (!this.db) {
      return { success: true };
    }

    if (endpoint) {
      await this.db
        .delete(pushReminders)
        .where(
          and(
            eq(pushReminders.matchId, matchId),
            eq(pushReminders.endpoint, endpoint),
          ),
        );
    } else {
      await this.db
        .delete(pushReminders)
        .where(eq(pushReminders.matchId, matchId));
    }

    return { success: true };
  }

  private isCronDisabled(): boolean {
    const disableCron =
      this.configService?.get<string>('DISABLE_CRON') ??
      process.env['DISABLE_CRON'];

    if (disableCron === 'true') {
      return true;
    }

    const enableCronSync =
      this.configService?.get<string>('ENABLE_CRON_SYNC') ??
      process.env['ENABLE_CRON_SYNC'];

    if (enableCronSync === 'false') {
      return true;
    }

    return false;
  }

  /**
   * Trigger 1: Scheduled Tip-Off Reminders checked every 5 minutes in Europe/Berlin.
   */
  @Cron('*/5 * * * *', { timeZone: 'Europe/Berlin' })
  async checkDueReminders(now: Date = new Date()): Promise<PushReminderCheckResult> {
    if (this.isCronDisabled()) {
      this.logger.log('Scheduled push reminders skipped (cron is disabled).');

      return { sent: 0, failed: 0 };
    }

    if (!this.db || !this.vapidPublicKey || !this.vapidPrivateKey) {
      return { sent: 0, failed: 0 };
    }

    try {
      const unsentReminders = await this.db
        .select()
        .from(pushReminders)
        .where(isNull(pushReminders.reminderSentAt));

      let sentCount = 0;
      let failedCount = 0;

      for (const reminder of unsentReminders) {
        const due = isReminderDue(
          reminder.leadTime,
          reminder.kickoffDate,
          reminder.kickoffTime,
          now,
        );

        if (!due) {
          continue;
        }

        const match = await this.db.query.matches.findFirst({
          where: eq(matches.id, reminder.matchId),
          with: {
            homeTeam: true,
            guestTeam: true,
            venue: true,
          },
        });

        if (!match) {
          continue;
        }

        const homeName = match.homeTeam?.name ?? 'Heimteam';
        const guestName = match.guestTeam?.name ?? 'Gastteam';
        const timeStr = reminder.kickoffTime || match.kickoffTime || '15:00';
        const venueName = match.venue?.name;

        let title = `🏀 Anwurf bald: ${homeName} vs. ${guestName}`;

        if (reminder.leadTime === '1h') {
          title = `🏀 In 1 Stunde Anwurf: ${homeName} vs. ${guestName}`;
        } else if (reminder.leadTime === '2h') {
          title = `🏀 In 2 Stunden Anwurf: ${homeName} vs. ${guestName}`;
        } else if (reminder.leadTime === '1d') {
          title = `🏀 Morgen Anwurf: ${homeName} vs. ${guestName}`;
        }

        const body = `Anwurf um ${timeStr} Uhr${venueName ? ` in ${venueName}` : ''}. Jetzt Vorbericht & Anfahrt prüfen!`;

        const sendResult = await sendWebPushNotification({
          subscription: {
            endpoint: reminder.endpoint,
            keys: {
              p256dh: reminder.p256dh,
              auth: reminder.auth,
            },
          },
          payload: {
            title,
            body,
            matchId: reminder.matchId,
            url: `/matches/${reminder.matchId}`,
          },
          vapidPublicKey: this.vapidPublicKey,
          vapidPrivateKey: this.vapidPrivateKey,
          vapidSubject: this.vapidSubject,
        });

        if (sendResult.expired) {
          this.logger.log(
            `Pruning expired push subscription (${sendResult.statusCode}) for match ${reminder.matchId}`,
          );
          await this.db
            .delete(pushReminders)
            .where(eq(pushReminders.id, reminder.id));
        } else if (sendResult.success) {
          await this.db
            .update(pushReminders)
            .set({
              reminderSentAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(pushReminders.id, reminder.id));

          sentCount++;
        } else {
          this.logger.warn(
            `Failed to dispatch push reminder ${reminder.id}: ${sendResult.error}`,
          );
          failedCount++;
        }
      }

      const teamPushResult = await this.checkDueTeamSubscriptions(now);

      return {
        sent: sentCount + teamPushResult.sent,
        failed: failedCount + teamPushResult.failed,
      };
    } catch (err) {
      this.logger.error('Error during scheduled push reminder execution:', err);

      return { sent: 0, failed: 0 };
    }
  }

  async listTeamSubscriptions(endpoint?: string) {
    if (!endpoint?.trim()) {
      return [];
    }

    if (!this.db) {
      throw new InternalServerErrorException('Database connection is not available.');
    }

    const rows = await this.db
      .select({
        id: teamPushSubscriptions.id,
        teamId: teamPushSubscriptions.teamId,
        teamName: teams.name,
        notifyKickoff: teamPushSubscriptions.notifyKickoff,
        leadTime: teamPushSubscriptions.leadTime,
        notifyResults: teamPushSubscriptions.notifyResults,
        updatedAt: teamPushSubscriptions.updatedAt,
      })
      .from(teamPushSubscriptions)
      .leftJoin(teams, eq(teamPushSubscriptions.teamId, teams.id))
      .where(eq(teamPushSubscriptions.endpoint, endpoint.trim()));

    return rows;
  }

  async upsertTeamSubscription(dto: RegisterTeamPushSubscriptionDto) {
    const endpoint = dto.subscription?.endpoint || dto.endpoint;
    const p256dh = dto.subscription?.keys?.p256dh || dto.p256dh;
    const auth = dto.subscription?.keys?.auth || dto.auth;

    if (!dto.teamId || !Number.isFinite(Number(dto.teamId)) || Number(dto.teamId) <= 0) {
      throw new BadRequestException('A valid teamId is required.');
    }

    const leadTime: PushLeadTime = dto.leadTime ?? '2h';

    if (!['1h', '2h', '1d'].includes(leadTime)) {
      throw new BadRequestException("Invalid leadTime. Expected '1h', '2h', or '1d'.");
    }

    if (!endpoint || !p256dh || !auth) {
      throw new BadRequestException(
        'Push subscription details (endpoint, p256dh, auth) are required.',
      );
    }

    if (!this.db) {
      throw new InternalServerErrorException('Database connection is not available.');
    }

    const team = await this.db.query.teams.findFirst({
      where: eq(teams.id, Number(dto.teamId)),
    });

    if (!team) {
      throw new NotFoundException(`Team with ID ${dto.teamId} not found.`);
    }

    const notifyKickoff = dto.notifyKickoff ?? true;
    const notifyResults = dto.notifyResults ?? true;

    if (!notifyKickoff && !notifyResults) {
      await this.deleteTeamSubscription(team.id, endpoint);

      return {
        teamId: team.id,
        notifyKickoff: false,
        leadTime,
        notifyResults: false,
        deleted: true,
      };
    }

    const now = new Date();

    const [saved] = await this.db
      .insert(teamPushSubscriptions)
      .values({
        endpoint,
        p256dh,
        auth,
        teamId: team.id,
        notifyKickoff,
        leadTime,
        notifyResults,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [teamPushSubscriptions.endpoint, teamPushSubscriptions.teamId],
        set: {
          p256dh,
          auth,
          notifyKickoff,
          leadTime,
          notifyResults,
          updatedAt: now,
        },
      })
      .returning();

    return {
      id: saved.id,
      teamId: saved.teamId,
      teamName: team.name,
      notifyKickoff: saved.notifyKickoff,
      leadTime: saved.leadTime,
      notifyResults: saved.notifyResults,
    };
  }

  async deleteTeamSubscription(teamId: number, endpoint?: string) {
    if (!teamId || !Number.isFinite(Number(teamId))) {
      throw new BadRequestException('A valid teamId is required.');
    }

    if (!endpoint) {
      throw new BadRequestException('Subscription endpoint is required.');
    }

    if (!this.db) {
      throw new InternalServerErrorException('Database connection is not available.');
    }

    const deleted = await this.db
      .delete(teamPushSubscriptions)
      .where(
        and(
          eq(teamPushSubscriptions.teamId, Number(teamId)),
          eq(teamPushSubscriptions.endpoint, endpoint),
        ),
      )
      .returning();

    return {
      deleted: deleted.length > 0,
      count: deleted.length,
    };
  }

  async checkDueTeamSubscriptions(
    now: Date = new Date(),
  ): Promise<PushReminderCheckResult> {
    if (!this.db || !this.vapidPublicKey || !this.vapidPrivateKey) {
      return { sent: 0, failed: 0 };
    }

    try {
      const subs = await this.db
        .select()
        .from(teamPushSubscriptions)
        .where(eq(teamPushSubscriptions.notifyKickoff, true));

      if (subs.length === 0) {
        return { sent: 0, failed: 0 };
      }

      const teamIds = [...new Set(subs.map((s) => s.teamId))];

      const candidateMatches = await this.db
        .select({
          id: matches.id,
          homeTeamId: matches.homeTeamId,
          guestTeamId: matches.guestTeamId,
          kickoffDate: matches.kickoffDate,
          kickoffTime: matches.kickoffTime,
          result: matches.result,
        })
        .from(matches)
        .where(
          and(
            isNull(matches.result),
            or(
              inArray(matches.homeTeamId, teamIds),
              inArray(matches.guestTeamId, teamIds),
            ),
          ),
        );

      if (candidateMatches.length === 0) {
        return { sent: 0, failed: 0 };
      }

      const candidateMatchIds = candidateMatches.map((m) => m.id);

      const existingDeliveries = await this.db
        .select({
          endpoint: teamPushDeliveries.endpoint,
          matchId: teamPushDeliveries.matchId,
        })
        .from(teamPushDeliveries)
        .where(
          and(
            inArray(teamPushDeliveries.matchId, candidateMatchIds),
            eq(teamPushDeliveries.eventType, 'kickoff'),
          ),
        );

      const existingManualReminders = await this.db
        .select({
          endpoint: pushReminders.endpoint,
          matchId: pushReminders.matchId,
        })
        .from(pushReminders)
        .where(inArray(pushReminders.matchId, candidateMatchIds));

      const deliveredKeys = new Set<string>([
        ...existingDeliveries.map((d) => `${d.endpoint}|${d.matchId}`),
        ...existingManualReminders.map((r) => `${r.endpoint}|${r.matchId}`),
      ]);

      let sentCount = 0;
      let failedCount = 0;

      for (const sub of subs) {
        for (const candidate of candidateMatches) {
          if (
            candidate.homeTeamId !== sub.teamId &&
            candidate.guestTeamId !== sub.teamId
          ) {
            continue;
          }

          const key = `${sub.endpoint}|${candidate.id}`;

          if (deliveredKeys.has(key)) {
            continue;
          }

          if (
            !isReminderDue(
              sub.leadTime,
              candidate.kickoffDate,
              candidate.kickoffTime,
              now,
            )
          ) {
            continue;
          }

          const fullMatch = await this.db.query.matches.findFirst({
            where: eq(matches.id, candidate.id),
            with: {
              homeTeam: true,
              guestTeam: true,
              venue: true,
            },
          });

          if (!fullMatch) {
            continue;
          }

          const homeName = fullMatch.homeTeam?.name ?? 'Heimteam';
          const guestName = fullMatch.guestTeam?.name ?? 'Gastteam';
          const timeStr = fullMatch.kickoffTime || '15:00';
          const venueName = fullMatch.venue?.name;

          let title = `🏀 Anwurf bald: ${homeName} vs. ${guestName}`;

          if (sub.leadTime === '1h') {
            title = `🏀 In 1 Stunde Anwurf: ${homeName} vs. ${guestName}`;
          } else if (sub.leadTime === '2h') {
            title = `🏀 In 2 Stunden Anwurf: ${homeName} vs. ${guestName}`;
          } else if (sub.leadTime === '1d') {
            title = `🏀 Morgen Anwurf: ${homeName} vs. ${guestName}`;
          }

          const body = `Anwurf um ${timeStr} Uhr${venueName ? ` in ${venueName}` : ''}. Jetzt Vorbericht & Anfahrt prüfen!`;

          const sendResult = await sendWebPushNotification({
            subscription: {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload: {
              title,
              body,
              matchId: candidate.id,
              url: `/matches/${candidate.id}`,
            },
            vapidPublicKey: this.vapidPublicKey,
            vapidPrivateKey: this.vapidPrivateKey,
            vapidSubject: this.vapidSubject,
          });

          if (sendResult.expired) {
            await this.db
              .delete(teamPushSubscriptions)
              .where(eq(teamPushSubscriptions.endpoint, sub.endpoint));

            break;
          }

          if (sendResult.success) {
            deliveredKeys.add(key);

            await this.db
              .insert(teamPushDeliveries)
              .values({
                endpoint: sub.endpoint,
                matchId: candidate.id,
                eventType: 'kickoff',
                sentAt: new Date(),
              })
              .onConflictDoNothing();

            sentCount += 1;
          } else {
            failedCount += 1;
          }
        }
      }

      return { sent: sentCount, failed: failedCount };
    } catch (err) {
      this.logger.error('Error during team push subscription cron execution:', err);

      return { sent: 0, failed: 0 };
    }
  }

  /**
   * Trigger 2: Push on Match Rescheduling or Venue Change during DBB Sync.
   */
  async handleMatchesUpdated(updates: MatchUpdateSnapshot[]): Promise<number> {
    if (!this.db || !this.vapidPublicKey || !this.vapidPrivateKey || updates.length === 0) {
      return 0;
    }

    try {
      const matchIds = [...new Set(updates.map((u) => u.matchId))];

      const activeReminders = await this.db
        .select()
        .from(pushReminders)
        .where(inArray(pushReminders.matchId, matchIds));

      let notifiedCount = 0;
      const notifiedChangeEndpoints = new Set<string>();

      for (const reminder of activeReminders) {
        const update = updates.find((u) => u.matchId === reminder.matchId);

        if (!update) {
          continue;
        }

        const newDate = update.kickoffDate ?? reminder.kickoffDate;
        const newTime = update.kickoffTime ?? reminder.kickoffTime;
        const newVenueId = update.venueId !== undefined ? update.venueId : reminder.venueId;

        const dateChanged = Boolean(update.kickoffDate && update.kickoffDate !== reminder.kickoffDate);
        const timeChanged = Boolean(update.kickoffTime && update.kickoffTime !== reminder.kickoffTime);

        const venueChanged = Boolean(
          update.venueId !== undefined && update.venueId !== reminder.venueId,
        );

        if (!dateChanged && !timeChanged && !venueChanged) {
          continue;
        }

        const match = await this.db.query.matches.findFirst({
          where: eq(matches.id, reminder.matchId),
          with: {
            homeTeam: true,
            guestTeam: true,
            venue: true,
          },
        });

        if (!match) {
          continue;
        }

        const homeName = match.homeTeam?.name ?? 'Heim';
        const guestName = match.guestTeam?.name ?? 'Gast';
        const title = `⚠️ Spieländerung: ${homeName} vs. ${guestName}`;

        const details: string[] = [];

        if (dateChanged || timeChanged) {
          details.push(`Neuer Termin: ${newDate ?? ''} um ${newTime ?? ''} Uhr`);
        }

        if (venueChanged) {
          details.push(`Neue Halle: ${match.venue?.name ?? 'Verlegt'}`);
        }

        const body = `${details.join(' • ')}. Tippe für aktuelle Details.`;

        const sendResult = await sendWebPushNotification({
          subscription: {
            endpoint: reminder.endpoint,
            keys: {
              p256dh: reminder.p256dh,
              auth: reminder.auth,
            },
          },
          payload: {
            title,
            body,
            matchId: reminder.matchId,
            url: `/matches/${reminder.matchId}`,
          },
          vapidPublicKey: this.vapidPublicKey,
          vapidPrivateKey: this.vapidPrivateKey,
          vapidSubject: this.vapidSubject,
        });

        if (sendResult.expired) {
          await this.db
            .delete(pushReminders)
            .where(eq(pushReminders.id, reminder.id));
        } else {
          // If postponed and new trigger time is in the future again, reset reminderSentAt
          const isDueNow = isReminderDue(reminder.leadTime, newDate, newTime, new Date());
          const resetReminder = !isDueNow;

          await this.db
            .update(pushReminders)
            .set({
              kickoffDate: newDate,
              kickoffTime: newTime,
              venueId: newVenueId,
              reminderSentAt: resetReminder ? null : reminder.reminderSentAt,
              updatedAt: new Date(),
            })
            .where(eq(pushReminders.id, reminder.id));

          notifiedChangeEndpoints.add(`${reminder.endpoint}|${reminder.matchId}`);
          notifiedCount++;
        }
      }

      const teamNotifiedCount = await this.handleTeamSubscriptionMatchUpdates(
        updates,
        notifiedChangeEndpoints,
      );

      return notifiedCount + teamNotifiedCount;
    } catch (err) {
      this.logger.error('Error handling match updates for push reminders:', err);

      return 0;
    }
  }

  private async handleTeamSubscriptionMatchUpdates(
    updates: MatchUpdateSnapshot[],
    alreadyNotifiedChangeKeys: Set<string>,
    now: Date = new Date(),
  ): Promise<number> {
    if (!this.db || !this.vapidPublicKey || !this.vapidPrivateKey) {
      return 0;
    }

    const relevantTeamIds = new Set<number>();

    for (const u of updates) {
      if (u.homeTeamId && u.homeTeamId > 0) {
        relevantTeamIds.add(u.homeTeamId);
      }

      if (u.guestTeamId && u.guestTeamId > 0) {
        relevantTeamIds.add(u.guestTeamId);
      }
    }

    if (relevantTeamIds.size === 0) {
      return 0;
    }

    const subs = await this.db
      .select()
      .from(teamPushSubscriptions)
      .where(inArray(teamPushSubscriptions.teamId, Array.from(relevantTeamIds)));

    if (subs.length === 0) {
      return 0;
    }

    const matchIds = [...new Set(updates.map((u) => u.matchId))];

    const existingResultDeliveries = await this.db
      .select({
        endpoint: teamPushDeliveries.endpoint,
        matchId: teamPushDeliveries.matchId,
      })
      .from(teamPushDeliveries)
      .where(
        and(
          inArray(teamPushDeliveries.matchId, matchIds),
          eq(teamPushDeliveries.eventType, 'result'),
        ),
      );

    const deliveredResultKeys = new Set<string>(
      existingResultDeliveries.map((d) => `${d.endpoint}|${d.matchId}`),
    );

    let notifiedCount = 0;

    for (const update of updates) {
      const matchingSubs = subs.filter(
        (s) => s.teamId === update.homeTeamId || s.teamId === update.guestTeamId,
      );

      if (matchingSubs.length === 0) {
        continue;
      }

      const dateChanged = Boolean(
        update.previousKickoffDate &&
          update.kickoffDate &&
          update.kickoffDate !== update.previousKickoffDate,
      );

      const timeChanged = Boolean(
        update.previousKickoffTime &&
          update.kickoffTime &&
          update.kickoffTime !== update.previousKickoffTime,
      );

      const venueChanged = Boolean(
        update.previousVenueId != null &&
          update.venueId != null &&
          update.venueId !== update.previousVenueId,
      );

      const hadPreviousResult = Boolean(parseValidResultScore(update.previousResult));
      const newParsedScore = parseValidResultScore(update.result);

      const isNewRecentResult =
        !hadPreviousResult &&
        newParsedScore !== null &&
        isRecentMatchForResultPush(update.kickoffDate, now);

      if (!dateChanged && !timeChanged && !venueChanged && !isNewRecentResult) {
        continue;
      }

      const fullMatch = await this.db.query.matches.findFirst({
        where: eq(matches.id, update.matchId),
        with: {
          homeTeam: true,
          guestTeam: true,
          venue: true,
        },
      });

      if (!fullMatch) {
        continue;
      }

      const homeName = fullMatch.homeTeam?.name ?? 'Heim';
      const guestName = fullMatch.guestTeam?.name ?? 'Gast';

      // 1. Schedule / Venue change alert for subscribed teams
      if (dateChanged || timeChanged || venueChanged) {
        const details: string[] = [];

        if (dateChanged || timeChanged) {
          details.push(
            `Neuer Termin: ${update.kickoffDate ?? ''} um ${update.kickoffTime ?? ''} Uhr`,
          );
        }

        if (venueChanged) {
          details.push(`Neue Halle: ${fullMatch.venue?.name ?? 'Verlegt'}`);
        }

        const changeTitle = `⚠️ Spieländerung: ${homeName} vs. ${guestName}`;
        const changeBody = `${details.join(' • ')}. Tippe für aktuelle Details.`;

        for (const sub of matchingSubs) {
          if (!sub.notifyKickoff) {
            continue;
          }

          // If date/time changed to a future slot, clear any previous kickoff delivery
          // so the subscriber receives a fresh tip-off reminder for the rescheduled date.
          if (dateChanged || timeChanged) {
            const newDate = update.kickoffDate ?? fullMatch.kickoffDate;
            const newTime = update.kickoffTime ?? fullMatch.kickoffTime;

            if (!isReminderDue(sub.leadTime, newDate, newTime, now)) {
              await this.db
                .delete(teamPushDeliveries)
                .where(
                  and(
                    eq(teamPushDeliveries.endpoint, sub.endpoint),
                    eq(teamPushDeliveries.matchId, update.matchId),
                    eq(teamPushDeliveries.eventType, 'kickoff'),
                  ),
                );
            }
          }

          const changeKey = `${sub.endpoint}|${update.matchId}`;

          if (alreadyNotifiedChangeKeys.has(changeKey)) {
            continue;
          }

          const sendResult = await sendWebPushNotification({
            subscription: {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload: {
              title: changeTitle,
              body: changeBody,
              matchId: update.matchId,
              url: `/matches/${update.matchId}`,
            },
            vapidPublicKey: this.vapidPublicKey,
            vapidPrivateKey: this.vapidPrivateKey,
            vapidSubject: this.vapidSubject,
          });

          if (sendResult.expired) {
            await this.db
              .delete(teamPushSubscriptions)
              .where(eq(teamPushSubscriptions.endpoint, sub.endpoint));
          } else if (sendResult.success) {
            alreadyNotifiedChangeKeys.add(changeKey);
            notifiedCount += 1;
          } else {
            this.logger.warn(
              `Failed to send schedule-change team push for match ${update.matchId}: ${sendResult.error ?? `HTTP ${sendResult.statusCode}`}`,
            );
          }
        }
      }

      // 2. Final result push (strictly for newly entered results <= 7 days old)
      if (isNewRecentResult && newParsedScore) {
        for (const sub of matchingSubs) {
          if (!sub.notifyResults) {
            continue;
          }

          const resultKey = `${sub.endpoint}|${update.matchId}`;

          if (deliveredResultKeys.has(resultKey)) {
            continue;
          }

          const { title, body } = formatTeamResultPushMessage({
            followedTeamId: sub.teamId,
            homeTeamId: fullMatch.homeTeamId,
            homeTeamName: homeName,
            guestTeamName: guestName,
            homePts: newParsedScore.homePts,
            guestPts: newParsedScore.guestPts,
          });

          const sendResult = await sendWebPushNotification({
            subscription: {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload: {
              title,
              body,
              matchId: update.matchId,
              url: `/matches/${update.matchId}`,
            },
            vapidPublicKey: this.vapidPublicKey,
            vapidPrivateKey: this.vapidPrivateKey,
            vapidSubject: this.vapidSubject,
          });

          if (sendResult.expired) {
            await this.db
              .delete(teamPushSubscriptions)
              .where(eq(teamPushSubscriptions.endpoint, sub.endpoint));
          } else if (sendResult.success) {
            deliveredResultKeys.add(resultKey);

            await this.db
              .insert(teamPushDeliveries)
              .values({
                endpoint: sub.endpoint,
                matchId: update.matchId,
                eventType: 'result',
                sentAt: new Date(),
              })
              .onConflictDoNothing();

            notifiedCount += 1;
          } else {
            this.logger.warn(
              `Failed to send result team push for match ${update.matchId}: ${sendResult.error ?? `HTTP ${sendResult.statusCode}`}`,
            );
          }
        }
      }
    }

    return notifiedCount;
  }
}
