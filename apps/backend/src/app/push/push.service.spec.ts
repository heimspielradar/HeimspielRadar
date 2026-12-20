import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { DRIZZLE_DB } from '../database/database.module';
import {
  formatTeamResultPushMessage,
  isRecentMatchForResultPush,
  parseValidResultScore,
  PushService,
} from './push.service';
import * as webPushUtil from './web-push.util';

interface MockDatabase {
  select: jest.Mock;
  insert: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
  query: {
    matches: {
      findFirst: jest.Mock;
    };
  };
}

interface MockConfigService {
  get: jest.Mock;
}

describe('PushService', () => {
  let service: PushService;

  let mockDb: MockDatabase;

  let mockConfig: MockConfigService;

  beforeEach(async () => {
    mockDb = {
      select: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      query: {
        matches: {
          findFirst: jest.fn(),
        },
      },
    };

    mockConfig = {
      get: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PushService,
        {
          provide: DRIZZLE_DB,
          useValue: mockDb,
        },
        {
          provide: ConfigService,
          useValue: mockConfig,
        },
      ],
    }).compile();

    service = module.get<PushService>(PushService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('initVapidKeys (3-tier fallback)', () => {
    it('Tier 1: loads VAPID keys from environment variables / ConfigService', async () => {
      mockConfig.get.mockImplementation((key: string) => {
        if (key === 'VAPID_PUBLIC_KEY') {
          return 'env-public-key';
        }

        if (key === 'VAPID_PRIVATE_KEY') {
          return 'env-private-key';
        }

        if (key === 'VAPID_SUBJECT') {
          return 'mailto:admin@heimspielradar.de';
        }

        return null;
      });

      await service.initVapidKeys();

      expect(service.getVapidPublicKey().publicKey).toBe('env-public-key');
      expect(service.getVapidPrivateKey()).toBe('env-private-key');
      expect(service.getVapidSubject()).toBe('mailto:admin@heimspielradar.de');
      expect(mockDb.select).not.toHaveBeenCalled();
    });

    it('Tier 2: loads VAPID keys from system_settings DB table when not in env', async () => {
      mockConfig.get.mockReturnValue(null);

      mockDb.select.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([
            { key: 'vapid_public_key', value: 'db-public-key' },
            { key: 'vapid_private_key', value: 'db-private-key' },
          ]),
        }),
      });

      await service.initVapidKeys();

      expect(service.getVapidPublicKey().publicKey).toBe('db-public-key');
      expect(service.getVapidPrivateKey()).toBe('db-private-key');
      expect(mockDb.insert).not.toHaveBeenCalled();
    });

    it('Tier 3: generates and persists new VAPID keys to system_settings when not found in DB', async () => {
      mockConfig.get.mockReturnValue(null);

      mockDb.select.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([]),
        }),
      });

      const onConflictMock = jest.fn().mockResolvedValue({});

      mockDb.insert.mockReturnValue({
        values: jest.fn().mockReturnValue({
          onConflictDoUpdate: onConflictMock,
        }),
      });

      await service.initVapidKeys();

      expect(service.getVapidPublicKey().publicKey).toBeDefined();
      expect(service.getVapidPrivateKey()).toBeDefined();
      expect(mockDb.insert).toHaveBeenCalled();
      expect(onConflictMock).toHaveBeenCalled();
    });

    it('Fallback: generates ephemeral keys if database is unavailable', async () => {
      const emptyModule: TestingModule = await Test.createTestingModule({
        providers: [
          PushService,
          {
            provide: DRIZZLE_DB,
            useValue: null,
          },
          {
            provide: ConfigService,
            useValue: mockConfig,
          },
        ],
      }).compile();

      const ephemeralService = emptyModule.get<PushService>(PushService);
      mockConfig.get.mockReturnValue(null);

      await ephemeralService.initVapidKeys();

      expect(ephemeralService.getVapidPublicKey().publicKey).toBeDefined();
      expect(ephemeralService.getVapidPrivateKey()).toBeDefined();
    });
  });

  describe('registerReminder', () => {
    beforeEach(async () => {
      mockConfig.get.mockImplementation((key: string) => {
        if (key === 'VAPID_PUBLIC_KEY') {
          return 'test-pub';
        }

        if (key === 'VAPID_PRIVATE_KEY') {
          return 'test-priv';
        }

        return null;
      });

      await service.initVapidKeys();
    });

    it('throws BadRequestException for invalid matchId or leadTime', async () => {
      await expect(
        service.registerReminder({
          matchId: 0,
          leadTime: '1h',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.registerReminder({
          matchId: 10,
          // SAFETY: Testing invalid leadTime rejection at runtime
          leadTime: '' as '1h',
          subscription: {
            endpoint: 'https://push',
            keys: { p256dh: 'k', auth: 'a' },
          },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when the match does not exist in the database', async () => {
      mockDb.query.matches.findFirst.mockResolvedValue(null);

      await expect(
        service.registerReminder({
          matchId: 9999,
          leadTime: '2h',
          subscription: {
            endpoint: 'https://push',
            keys: { p256dh: 'k', auth: 'a' },
          },
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('upserts subscription with match snapshot into push_reminders', async () => {
      mockDb.query.matches.findFirst.mockResolvedValue({
        id: 42,
        kickoffDate: '2026-11-08',
        kickoffTime: '15:00',
        venueId: 101,
      });

      const onConflictMock = jest.fn().mockResolvedValue({});

      mockDb.insert.mockReturnValue({
        values: jest.fn().mockReturnValue({
          onConflictDoUpdate: onConflictMock,
        }),
      });

      const res = await service.registerReminder({
        matchId: 42,
        leadTime: '1h',
        subscription: {
          endpoint: 'https://endpoint.example',
          keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
        },
      });

      expect(res).toEqual({
        success: true,
        matchId: 42,
        leadTime: '1h',
      });
      expect(mockDb.insert).toHaveBeenCalled();
      expect(onConflictMock).toHaveBeenCalled();
    });
  });

  describe('deleteReminder', () => {
    it('deletes reminder by matchId and endpoint', async () => {
      const whereMock = jest.fn().mockResolvedValue({});

      mockDb.delete.mockReturnValue({
        where: whereMock,
      });

      const res = await service.deleteReminder(42, 'https://endpoint');

      expect(res).toEqual({ success: true });
      expect(whereMock).toHaveBeenCalled();
    });
  });

  describe('checkDueReminders', () => {
    beforeEach(async () => {
      mockConfig.get.mockImplementation((key: string) => {
        if (key === 'VAPID_PUBLIC_KEY') {
          return 'test-pub';
        }

        if (key === 'VAPID_PRIVATE_KEY') {
          return 'test-priv';
        }

        return null;
      });

      await service.initVapidKeys();
    });

    it('skips execution and returns { sent: 0, failed: 0 } when ENABLE_CRON_SYNC is false', async () => {
      mockConfig.get.mockImplementation((key: string) => {
        if (key === 'ENABLE_CRON_SYNC') {
          return 'false';
        }

        if (key === 'VAPID_PUBLIC_KEY') {
          return 'test-pub';
        }

        if (key === 'VAPID_PRIVATE_KEY') {
          return 'test-priv';
        }

        return null;
      });

      const res = await service.checkDueReminders();

      expect(res).toEqual({ sent: 0, failed: 0 });
      expect(mockDb.select).not.toHaveBeenCalled();
    });

    it('skips execution and returns { sent: 0, failed: 0 } when DISABLE_CRON is true', async () => {
      mockConfig.get.mockImplementation((key: string) => {
        if (key === 'DISABLE_CRON') {
          return 'true';
        }

        if (key === 'VAPID_PUBLIC_KEY') {
          return 'test-pub';
        }

        if (key === 'VAPID_PRIVATE_KEY') {
          return 'test-priv';
        }

        return null;
      });

      const res = await service.checkDueReminders();

      expect(res).toEqual({ sent: 0, failed: 0 });
      expect(mockDb.select).not.toHaveBeenCalled();
    });

    it('skips execution when process.env[ENABLE_CRON_SYNC] is false and ConfigService returns undefined', async () => {
      const origEnv = process.env['ENABLE_CRON_SYNC'];
      process.env['ENABLE_CRON_SYNC'] = 'false';

      try {
        mockConfig.get.mockImplementation((key: string) => {
          if (key === 'VAPID_PUBLIC_KEY') {
            return 'test-pub';
          }

          if (key === 'VAPID_PRIVATE_KEY') {
            return 'test-priv';
          }

          return undefined;
        });

        const res = await service.checkDueReminders();

        expect(res).toEqual({ sent: 0, failed: 0 });
        expect(mockDb.select).not.toHaveBeenCalled();
      } finally {
        if (origEnv === undefined) {
          delete process.env['ENABLE_CRON_SYNC'];
        } else {
          process.env['ENABLE_CRON_SYNC'] = origEnv;
        }
      }
    });

    it('prunes expired 404/410 subscriptions automatically', async () => {
      mockDb.select.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([
            {
              id: 1,
              endpoint: 'https://push.expired',
              p256dh: 'k',
              auth: 'a',
              matchId: 10,
              leadTime: '1h',
              kickoffDate: '2026-11-08',
              kickoffTime: '15:00',
              reminderSentAt: null,
            },
          ]),
        }),
      });

      mockDb.query.matches.findFirst.mockResolvedValue({
        id: 10,
        homeTeam: { name: 'Alba' },
        guestTeam: { name: 'Bayern' },
        venue: { name: 'Max-Schmeling-Halle' },
      });

      jest.spyOn(webPushUtil, 'sendWebPushNotification').mockResolvedValue({
        success: false,
        statusCode: 410,
        expired: true,
      });

      const deleteWhere = jest.fn().mockResolvedValue({});

      mockDb.delete.mockReturnValue({ where: deleteWhere });

      const now = new Date('2026-11-08T13:30:00.000Z');
      const sent = await service.checkDueReminders(now);

      expect(sent).toEqual({ sent: 0, failed: 0 });
      expect(deleteWhere).toHaveBeenCalled();
    });

    it('sends notification and sets reminderSentAt on success', async () => {
      mockDb.select.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([
            {
              id: 5,
              endpoint: 'https://push.active',
              p256dh: 'k',
              auth: 'a',
              matchId: 20,
              leadTime: '2h',
              kickoffDate: '2026-11-08',
              kickoffTime: '15:00',
              reminderSentAt: null,
            },
          ]),
        }),
      });

      mockDb.query.matches.findFirst.mockResolvedValue({
        id: 20,
        homeTeam: { name: 'Neukölln' },
        guestTeam: { name: 'Moabit' },
        venue: { name: 'Sporthalle Neukölln' },
      });

      const sendSpy = jest.spyOn(webPushUtil, 'sendWebPushNotification').mockResolvedValue({
        success: true,
        statusCode: 201,
        expired: false,
      });

      const updateWhere = jest.fn().mockResolvedValue({});

      mockDb.update.mockReturnValue({
        set: jest.fn().mockReturnValue({
          where: updateWhere,
        }),
      });

      const now = new Date('2026-11-08T12:05:00.000Z');
      const sent = await service.checkDueReminders(now);

      expect(sent).toEqual({ sent: 1, failed: 0 });
      expect(sendSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            title: expect.stringContaining('In 2 Stunden Anwurf'),
          }),
        }),
      );
      expect(updateWhere).toHaveBeenCalled();
    });
  });

  describe('handleMatchesUpdated', () => {
    beforeEach(async () => {
      mockConfig.get.mockImplementation((key: string) => {
        if (key === 'VAPID_PUBLIC_KEY') {
          return 'test-pub';
        }

        if (key === 'VAPID_PRIVATE_KEY') {
          return 'test-priv';
        }

        return null;
      });

      await service.initVapidKeys();
    });

    it('sends reschedule push and resets reminderSentAt if match is moved to the future', async () => {
      mockDb.select.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([
            {
              id: 99,
              endpoint: 'https://push.reschedule',
              p256dh: 'k',
              auth: 'a',
              matchId: 77,
              leadTime: '1h',
              kickoffDate: '2026-11-08',
              kickoffTime: '14:00',
              venueId: 10,
              reminderSentAt: new Date('2026-11-08T12:00:00.000Z'),
            },
          ]),
        }),
      });

      mockDb.query.matches.findFirst.mockResolvedValue({
        id: 77,
        homeTeam: { name: 'Heim 77' },
        guestTeam: { name: 'Gast 77' },
        venue: { name: 'Neue Halle' },
      });

      const sendSpy = jest.spyOn(webPushUtil, 'sendWebPushNotification').mockResolvedValue({
        success: true,
        statusCode: 200,
        expired: false,
      });

      const setMock = jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue({}),
      });

      mockDb.update.mockReturnValue({ set: setMock });

      const notified = await service.handleMatchesUpdated([
        {
          matchId: 77,
          kickoffDate: '2026-11-20',
          kickoffTime: '18:00',
          venueId: 12,
        },
      ]);

      expect(notified).toBe(1);
      expect(sendSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            title: expect.stringContaining('Spieländerung'),
          }),
        }),
      );
      expect(setMock).toHaveBeenCalledWith(
        expect.objectContaining({
          reminderSentAt: null,
          kickoffDate: '2026-11-20',
          kickoffTime: '18:00',
          venueId: 12,
        }),
      );
    });
  });

  describe('Team Auto-Push helpers', () => {
    it('parses valid result scores and rejects placeholders like 0:0', () => {
      expect(parseValidResultScore('78:64')).toEqual({ homePts: 78, guestPts: 64 });
      expect(parseValidResultScore(' 82 : 79 ')).toEqual({ homePts: 82, guestPts: 79 });
      expect(parseValidResultScore('0:0')).toBeNull();
      expect(parseValidResultScore('')).toBeNull();
      expect(parseValidResultScore(null)).toBeNull();
    });

    it('enforces the 7-day anti-spam guard for stale results while allowing early-played future-dated games', () => {
      const now = new Date('2026-12-20T18:00:00Z');

      expect(isRecentMatchForResultPush('2026-12-20', now)).toBe(true);
      expect(isRecentMatchForResultPush('2026-12-14', now)).toBe(true);
      expect(isRecentMatchForResultPush('2027-03-20', now)).toBe(true);
      expect(isRecentMatchForResultPush('2026-12-01', now)).toBe(false);
      expect(isRecentMatchForResultPush(null, now)).toBe(false);
    });

    it('clears prior kickoff delivery when a subscribed team match is rescheduled to a future date', async () => {
      mockConfig.get.mockImplementation((key: string) => {
        if (key === 'VAPID_PUBLIC_KEY') {
          return 'test-pub';
        }

        if (key === 'VAPID_PRIVATE_KEY') {
          return 'test-priv';
        }

        return null;
      });

      await service.initVapidKeys();

      let selectCall = 0;

      mockDb.select.mockImplementation(() => {
        selectCall += 1;

        if (selectCall === 1) {
          // active manual pushReminders
          return {
            from: jest.fn().mockReturnValue({
              where: jest.fn().mockResolvedValue([]),
            }),
          };
        }

        if (selectCall === 2) {
          // teamPushSubscriptions
          return {
            from: jest.fn().mockReturnValue({
              where: jest.fn().mockResolvedValue([
                {
                  id: 1,
                  endpoint: 'https://push.team-sub',
                  p256dh: 'k',
                  auth: 'a',
                  teamId: 1270,
                  notifyKickoff: true,
                  leadTime: '1d',
                  notifyResults: true,
                },
              ]),
            }),
          };
        }

        // existingResultDeliveries
        return {
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockResolvedValue([]),
          }),
        };
      });

      mockDb.query.matches.findFirst.mockResolvedValue({
        id: 2894612,
        homeTeamId: 1270,
        guestTeamId: 1269,
        kickoffDate: '2029-05-15',
        kickoffTime: '18:00',
        homeTeam: { name: 'SV Pfrondorf' },
        guestTeam: { name: 'VfL Sindelfingen 3' },
        venue: { name: 'Schönbuchhalle' },
      });

      const deleteWhere = jest.fn().mockResolvedValue({});
      mockDb.delete.mockReturnValue({ where: deleteWhere });

      const sendSpy = jest.spyOn(webPushUtil, 'sendWebPushNotification').mockResolvedValue({
        success: true,
        statusCode: 201,
        expired: false,
      });

      const notified = await service.handleMatchesUpdated([
        {
          matchId: 2894612,
          homeTeamId: 1270,
          guestTeamId: 1269,
          previousKickoffDate: '2026-12-20',
          previousKickoffTime: '16:00',
          kickoffDate: '2029-05-15',
          kickoffTime: '18:00',
        },
      ]);

      expect(notified).toBe(1);
      expect(deleteWhere).toHaveBeenCalledTimes(1);
      expect(sendSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            title: expect.stringContaining('Spieländerung'),
          }),
        }),
      );
    });

    it('formats result push messages from the followed team perspective', () => {
      const winMsg = formatTeamResultPushMessage({
        followedTeamId: 306,
        homeTeamId: 306,
        homeTeamName: 'SV Pfrondorf',
        guestTeamName: 'TV Derendingen',
        homePts: 78,
        guestPts: 64,
      });

      expect(winMsg.title).toContain('SV Pfrondorf gewinnt 78:64');
      expect(winMsg.body).toContain('TV Derendingen');

      const lossMsg = formatTeamResultPushMessage({
        followedTeamId: 306,
        homeTeamId: 102,
        homeTeamName: 'MTV Stuttgart 2',
        guestTeamName: 'SV Pfrondorf',
        homePts: 80,
        guestPts: 65,
      });

      expect(lossMsg.title).toContain('SV Pfrondorf verliert 80:65');
      expect(lossMsg.body).toContain('MTV Stuttgart 2');
    });
  });
});
