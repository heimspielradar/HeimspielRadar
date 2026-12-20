import {
  boolean,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export interface GeographyPoint {
  lng: number;
  lat: number;
}

function parseEwkbPoint(hex: string): GeographyPoint | null {
  try {
    const buf = Buffer.from(hex, 'hex');

    if (buf.length < 21) {
      return null;
    }

    const isLittleEndian = buf.readUInt8(0) === 1;
    const typeAndFlags = isLittleEndian ? buf.readUInt32LE(1) : buf.readUInt32BE(1);
    const hasSrid = (typeAndFlags & 0x20000000) !== 0;
    const offset = hasSrid ? 9 : 5;

    if (buf.length < offset + 16) {
      return null;
    }

    const lng = isLittleEndian ? buf.readDoubleLE(offset) : buf.readDoubleBE(offset);
    const lat = isLittleEndian ? buf.readDoubleLE(offset + 8) : buf.readDoubleBE(offset + 8);

    return { lng, lat };
  } catch {
    return null;
  }
}

export const geography = customType<{
  data: GeographyPoint | [number, number];
  driverData: string;
  config: { type?: string; srid?: number };
}>({
  dataType(config) {
    const type = config?.type ?? 'Point';
    const srid = config?.srid ?? 4326;

    return `geography(${type}, ${srid})`;
  },
  toDriver(value: GeographyPoint | [number, number]): string {
    if (Array.isArray(value)) {
      return `SRID=4326;POINT(${value[0]} ${value[1]})`;
    }

    return `SRID=4326;POINT(${value.lng} ${value.lat})`;
  },
  fromDriver(value: string): GeographyPoint | null {
    if (!value) {
      return null;
    }

    if (value.includes('POINT')) {
      const match = value.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);

      if (match) {
        return { lng: parseFloat(match[1]), lat: parseFloat(match[2]) };
      }
    }

    return parseEwkbPoint(value);
  },
});

export interface LeagueRawData {
  skName?: string;
  akName?: string;
  geschlecht?: string;
  tabelle?: unknown;
  seasonId?: number;
  seasonName?: string;
  ligaId?: number;
  liganame?: string;
  liganr?: number;
  verbandId?: number;
  verbandName?: string;
}

export interface MatchQuarterScoresRow {
  homeQ1: number | null;
  guestQ1: number | null;
  homeQ2: number | null;
  guestQ2: number | null;
  homeQ3: number | null;
  guestQ3: number | null;
  homeQ4: number | null;
  guestQ4: number | null;
  homeOt1?: number | null;
  guestOt1?: number | null;
  homeOt2?: number | null;
  guestOt2?: number | null;
}

export const leagues = pgTable('leagues', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  dbbId: integer('dbb_id').unique().notNull(),
  name: text('name').notNull(),
  seasonId: integer('season_id'),
  seasonName: text('season_name'),
  verbandName: text('verband_name'),
  skName: text('sk_name'),
  akName: text('ak_name'),
  geschlecht: text('geschlecht'),
  rawData: jsonb('raw_data').$type<LeagueRawData>(),
  boxscoresTrackedAt: timestamp('boxscores_tracked_at'),
  boxscoresSyncedAt: timestamp('boxscores_synced_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const teams = pgTable(
  'teams',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    dbbId: integer('dbb_id').unique().notNull(),
    name: text('name').notNull(),
    shortName: text('short_name'),
    clubId: integer('club_id'),
    leagueId: integer('league_id').references(() => leagues.id, { onDelete: 'set null' }),
    primaryVenueId: integer('primary_venue_id').references(() => venues.id, { onDelete: 'set null' }),
    rawData: jsonb('raw_data'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('teams_name_idx').on(table.name),
    index('teams_short_name_idx').on(table.shortName),
    index('teams_club_id_idx').on(table.clubId),
    index('teams_league_id_idx').on(table.leagueId),
  ]
);

export const venues = pgTable(
  'venues',
  {
    id: integer('id').primaryKey(), // Using DBB spielfeld.id directly
    name: text('name').notNull(),
    street: text('street'),
    postalCode: text('postal_code'),
    city: text('city'),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    location: geography('location', { type: 'Point', srid: 4326 }),
    geocodedAt: timestamp('geocoded_at'),
    kioskDescription: text('kiosk_description'),
    parkingNotes: text('parking_notes'),
    rawData: jsonb('raw_data'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('venues_location_idx').using('gist', table.location),
  ]
);

export const matches = pgTable(
  'matches',
  {
    id: integer('id').primaryKey(), // Using DBB matchId directly
    leagueId: integer('league_id')
      .notNull()
      .references(() => leagues.id, { onDelete: 'cascade' }),
    matchDay: integer('match_day').notNull(),
    matchNo: integer('match_no'),
    kickoffDate: text('kickoff_date'), // 'YYYY-MM-DD'
    kickoffTime: text('kickoff_time'), // 'HH:mm'
    homeTeamId: integer('home_team_id')
      .notNull()
      .references(() => teams.id),
    guestTeamId: integer('guest_team_id')
      .notNull()
      .references(() => teams.id),
    venueId: integer('venue_id').references(() => venues.id),
    isVenueVerified: boolean('is_venue_verified').default(false).notNull(),
    result: text('result'),
    confirmed: boolean('confirmed').default(false).notNull(),
    admissionFee: text('admission_fee'),
    kioskDescription: text('kiosk_description'),
    parkingNotes: text('parking_notes'),
    matchNotes: text('match_notes'),
    submitterName: text('submitter_name'),
    submitterRole: text('submitter_role'),
    isFeatured: boolean('is_featured').default(false).notNull(),
    featuredUntil: timestamp('featured_until'),
    featuredReason: text('featured_reason'),
    featuredMeta: jsonb('featured_meta'),
    quarterScores: jsonb('quarter_scores').$type<MatchQuarterScoresRow>(),
    boxscoreSyncedAt: timestamp('boxscore_synced_at'),
    rawData: jsonb('raw_data'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('matches_home_team_id_idx').on(table.homeTeamId),
    index('matches_guest_team_id_idx').on(table.guestTeamId),
    index('matches_league_id_idx').on(table.leagueId),
    index('matches_kickoff_date_idx').on(table.kickoffDate),
  ]
);

export const matchPlayerStats = pgTable(
  'match_player_stats',
  {
    id: serial('id').primaryKey(),
    matchId: integer('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    leagueId: integer('league_id')
      .notNull()
      .references(() => leagues.id, { onDelete: 'cascade' }),
    teamId: integer('team_id')
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    personId: integer('person_id').default(0).notNull(),
    dbbPlayerId: integer('dbb_player_id'),
    firstName: text('first_name'),
    lastName: text('last_name'),
    jerseyNo: text('jersey_no'),
    isAnonymous: boolean('is_anonymous').default(false).notNull(),
    pts: integer('pts').default(0).notNull(),
    twoMade: integer('two_made').default(0).notNull(),
    threeMade: integer('three_made').default(0).notNull(),
    ftMade: integer('ft_made').default(0).notNull(),
    ftAtt: integer('ft_att').default(0).notNull(),
    fouls: integer('fouls').default(0).notNull(),
    eff: integer('eff').default(0).notNull(),
    minutes: integer('minutes').default(0).notNull(),
    rebOff: integer('reb_off').default(0).notNull(),
    rebDef: integer('reb_def').default(0).notNull(),
    rebTotal: integer('reb_total').default(0).notNull(),
    assists: integer('assists').default(0).notNull(),
    steals: integer('steals').default(0).notNull(),
    blocks: integer('blocks').default(0).notNull(),
    turnovers: integer('turnovers').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('match_player_stats_match_id_idx').on(table.matchId),
    index('match_player_stats_league_person_idx').on(table.leagueId, table.personId),
    index('match_player_stats_team_person_idx').on(table.teamId, table.personId),
  ]
);

export type VenueSubmissionScope = 'match' | 'matchday';

export type VenueSubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface VenueSubmissionData {
  admissionFee?: string | null;
  kioskDescription?: string | null;
  kiosk?: string | null;
  parkingNotes?: string | null;
  parking?: string | null;
  matchNotes?: string | null;
  notes?: string | null;
}

export const venueSubmissions = pgTable('venue_submissions', {
  id: serial('id').primaryKey(),
  matchId: integer('match_id').references(() => matches.id, { onDelete: 'set null' }),
  venueId: integer('venue_id').references(() => venues.id, { onDelete: 'set null' }),
  submitterName: text('submitter_name'),
  submitterRole: text('submitter_role'),
  submittedData: jsonb('submitted_data').$type<VenueSubmissionData>().notNull(),
  scope: text('scope').$type<VenueSubmissionScope>().default('matchday').notNull(),
  status: text('status').$type<VenueSubmissionStatus>().default('pending').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export type PushLeadTime = '1h' | '2h' | '1d';

export type TeamPushEventType = 'kickoff' | 'result' | 'change';

export const pushReminders = pgTable(
  'push_reminders',
  {
    id: serial('id').primaryKey(),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    matchId: integer('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    leadTime: varchar('lead_time', { length: 8 }).$type<PushLeadTime>().notNull(),
    reminderSentAt: timestamp('reminder_sent_at'),
    kickoffDate: varchar('kickoff_date', { length: 32 }),
    kickoffTime: varchar('kickoff_time', { length: 32 }),
    venueId: integer('venue_id').references(() => venues.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('push_reminders_endpoint_match_id_idx').on(table.endpoint, table.matchId),
    index('push_reminders_match_id_idx').on(table.matchId),
    index('push_reminders_reminder_sent_at_idx').on(table.reminderSentAt),
  ]
);

export const teamPushSubscriptions = pgTable(
  'team_push_subscriptions',
  {
    id: serial('id').primaryKey(),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    teamId: integer('team_id')
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    notifyKickoff: boolean('notify_kickoff').default(true).notNull(),
    leadTime: varchar('lead_time', { length: 8 })
      .$type<PushLeadTime>()
      .default('2h')
      .notNull(),
    notifyResults: boolean('notify_results').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('team_push_subscriptions_endpoint_team_id_idx').on(
      table.endpoint,
      table.teamId
    ),
    index('team_push_subscriptions_team_id_idx').on(table.teamId),
  ]
);

export const teamPushDeliveries = pgTable(
  'team_push_deliveries',
  {
    id: serial('id').primaryKey(),
    endpoint: text('endpoint').notNull(),
    matchId: integer('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    eventType: varchar('event_type', { length: 16 })
      .$type<TeamPushEventType>()
      .notNull(),
    sentAt: timestamp('sent_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('team_push_deliveries_endpoint_match_event_idx').on(
      table.endpoint,
      table.matchId,
      table.eventType
    ),
    index('team_push_deliveries_match_id_idx').on(table.matchId),
  ]
);

export const syncFailures = pgTable('sync_failures', {
  id: serial('id').primaryKey(),
  entityType: text('entity_type').notNull(), // 'league' | 'match'
  dbbLeagueId: integer('dbb_league_id').notNull(),
  leagueName: text('league_name'),
  dbbMatchId: integer('dbb_match_id'),
  verbandId: integer('verband_id'),
  errorMessage: text('error_message').notNull(),
  retryCount: integer('retry_count').default(0).notNull(),
  failedAt: timestamp('failed_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const syncRuns = pgTable('sync_runs', {
  id: serial('id').primaryKey(),
  syncType: text('sync_type').notNull(), // 'delta' | 'deep' | 'manual'
  target: text('target').notNull(), // 'all' | 'verband:1' | 'verband:31' | 'league:53941'
  startedAt: timestamp('started_at').defaultNow().notNull(),
  finishedAt: timestamp('finished_at'),
  durationMs: integer('duration_ms'),
  totalLeagues: integer('total_leagues').default(0).notNull(),
  successfulLeagues: integer('successful_leagues').default(0).notNull(),
  syncedMatches: integer('synced_matches').default(0).notNull(),
  geocodedVenues: integer('geocoded_venues').default(0).notNull(),
  failuresCount: integer('failures_count').default(0).notNull(),
  status: text('status').default('running').notNull(), // 'running' | 'success' | 'partial' | 'error'
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const leaguesRelations = relations(leagues, ({ many }) => ({
  matches: many(matches),
}));

export const teamsRelations = relations(teams, ({ one, many }) => ({
  league: one(leagues, {
    fields: [teams.leagueId],
    references: [leagues.id],
  }),
  homeMatches: many(matches, { relationName: 'homeTeam' }),
  guestMatches: many(matches, { relationName: 'guestTeam' }),
  primaryVenue: one(venues, {
    fields: [teams.primaryVenueId],
    references: [venues.id],
  }),
}));

export const venuesRelations = relations(venues, ({ many }) => ({
  matches: many(matches),
  submissions: many(venueSubmissions),
}));

export const matchesRelations = relations(matches, ({ one, many }) => ({
  league: one(leagues, {
    fields: [matches.leagueId],
    references: [leagues.id],
  }),
  homeTeam: one(teams, {
    fields: [matches.homeTeamId],
    references: [teams.id],
    relationName: 'homeTeam',
  }),
  guestTeam: one(teams, {
    fields: [matches.guestTeamId],
    references: [teams.id],
    relationName: 'guestTeam',
  }),
  venue: one(venues, {
    fields: [matches.venueId],
    references: [venues.id],
  }),
  submissions: many(venueSubmissions),
  pushReminders: many(pushReminders),
  playerStats: many(matchPlayerStats),
}));

export const matchPlayerStatsRelations = relations(matchPlayerStats, ({ one }) => ({
  match: one(matches, {
    fields: [matchPlayerStats.matchId],
    references: [matches.id],
  }),
  league: one(leagues, {
    fields: [matchPlayerStats.leagueId],
    references: [leagues.id],
  }),
  team: one(teams, {
    fields: [matchPlayerStats.teamId],
    references: [teams.id],
  }),
}));

export const venueSubmissionsRelations = relations(venueSubmissions, ({ one }) => ({
  match: one(matches, {
    fields: [venueSubmissions.matchId],
    references: [matches.id],
  }),
  venue: one(venues, {
    fields: [venueSubmissions.venueId],
    references: [venues.id],
  }),
}));

export const pushRemindersRelations = relations(pushReminders, ({ one }) => ({
  match: one(matches, {
    fields: [pushReminders.matchId],
    references: [matches.id],
  }),
  venue: one(venues, {
    fields: [pushReminders.venueId],
    references: [venues.id],
  }),
}));
