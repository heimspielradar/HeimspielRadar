import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  aliasedTable,
  and,
  asc,
  eq,
  ilike,
  inArray,
  or,
  sql,
  SQL,
} from 'drizzle-orm';
import {
  FormResult,
  getUpcomingCutoffBerlin,
  isMatchUpcoming,
  LeagueAverages,
  LeagueDashboardResponse,
  LeaguesQuery,
  LeagueSummary,
  Match,
  MatchQuarterScores,
  RankHistoryEntry,
  RankHistoryPoint,
  StandingsRow,
  Team,
  TeamCompetitionInfo,
  TeamDetailResponse,
  TeamGameMargin,
  TeamMatchSnippet,
  TeamQuarterAverage,
  TeamQuarterStats,
  TeamRecordHighlight,
  TeamRecordsAndStreaks,
  TeamShootingStats,
  TeamsQuery,
  TeamSummary,
  TeamSummaryStanding,
} from '@heimspielradar/shared-types';
import { DRIZZLE_DB, DrizzleDb } from '../database/database.module';
import {
  LeagueRawData,
  leagues,
  matches,
  teams,
  venues,
} from '../database/schema';
import {
  DbbClientService,
  DbbTabelleEntry,
  DbbTeam,
  DbbTeamStatisticEntry,
} from '../scraper/dbb-client.service';
import { MatchesService } from './matches.service';

export interface ParsedMatchScore {
  homePts: number;
  guestPts: number;
}

interface TeamStandingAccumulator {
  teamId: number;
  teamDbbId: number;
  teamName: string;
  shortName: string | null;
  clubId: number | null;
  games: number;
  wins: number;
  losses: number;
  points: number;
  pointsFor: number;
  pointsAgainst: number;
  results: FormResult[];
}

interface TeamStatCacheEntry {
  fetchedAt: number;
  entries: DbbTeamStatisticEntry[];
}

interface RawTableWrapper {
  entries?: unknown;
}

interface LeagueRowRecord {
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
}

interface TeamQuarterMatchInput {
  homeTeamId: number;
  guestTeamId: number;
  quarterScores?: MatchQuarterScores | null;
}

const TEAM_STATS_CACHE_TTL_MS = 45 * 60 * 1000;
const DEFAULT_TEAMS_LIMIT = 60;
const MAX_TEAMS_LIMIT = 120;
const MAX_SUMMARY_TEAM_IDS = 50;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Returns true if the league name indicates a cup / Pokal competition rather than a regular league.
 */
export function isCupLeagueName(name?: string | null): boolean {
  if (!name) {
    return false;
  }

  return /pokal|\bcup\b/i.test(name);
}

function isFiniteQuarterNumber(
  value: number | null | undefined
): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

/**
 * Computes average points scored, conceded, and differential per quarter (Q1–Q4)
 * plus first-half and second-half differentials from matches with complete Q1–Q4 data.
 */
export function computeTeamQuarterStats(
  teamId: number,
  leagueMatches: TeamQuarterMatchInput[]
): TeamQuarterStats {
  const sumFor = [0, 0, 0, 0];
  const sumAgainst = [0, 0, 0, 0];
  let sampleSize = 0;

  for (const m of leagueMatches) {
    const isHome = m.homeTeamId === teamId;
    const isGuest = m.guestTeamId === teamId;

    if (!isHome && !isGuest) {
      continue;
    }

    const qs = m.quarterScores;

    if (!qs) {
      continue;
    }

    if (
      !isFiniteQuarterNumber(qs.homeQ1) ||
      !isFiniteQuarterNumber(qs.guestQ1) ||
      !isFiniteQuarterNumber(qs.homeQ2) ||
      !isFiniteQuarterNumber(qs.guestQ2) ||
      !isFiniteQuarterNumber(qs.homeQ3) ||
      !isFiniteQuarterNumber(qs.guestQ3) ||
      !isFiniteQuarterNumber(qs.homeQ4) ||
      !isFiniteQuarterNumber(qs.guestQ4)
    ) {
      continue;
    }

    const homeQuarters = [qs.homeQ1, qs.homeQ2, qs.homeQ3, qs.homeQ4];
    const guestQuarters = [qs.guestQ1, qs.guestQ2, qs.guestQ3, qs.guestQ4];

    for (let i = 0; i < 4; i++) {
      sumFor[i] += isHome ? homeQuarters[i] : guestQuarters[i];
      sumAgainst[i] += isHome ? guestQuarters[i] : homeQuarters[i];
    }

    sampleSize += 1;
  }

  const labels: Array<'Q1' | 'Q2' | 'Q3' | 'Q4'> = ['Q1', 'Q2', 'Q3', 'Q4'];
  const quarters: TeamQuarterAverage[] = [];

  for (let i = 0; i < 4; i++) {
    if (sampleSize === 0) {
      quarters.push({
        label: labels[i],
        ptsFor: 0,
        ptsAgainst: 0,
        diff: 0,
      });
      continue;
    }

    const ptsFor = round1(sumFor[i] / sampleSize);
    const ptsAgainst = round1(sumAgainst[i] / sampleSize);
    const diff = round1(ptsFor - ptsAgainst);

    quarters.push({
      label: labels[i],
      ptsFor,
      ptsAgainst,
      diff,
    });
  }

  const firstHalfDiff = round1(quarters[0].diff + quarters[1].diff);
  const secondHalfDiff = round1(quarters[2].diff + quarters[3].diff);

  return {
    sampleSize,
    quarters,
    firstHalfDiff,
    secondHalfDiff,
  };
}

function toRecordHighlight(margin: TeamGameMargin): TeamRecordHighlight {
  return {
    matchId: margin.matchId,
    matchDay: margin.matchDay,
    kickoffDate: margin.kickoffDate,
    opponentTeamId: margin.opponentTeamId,
    opponentName: margin.opponentName,
    opponentShortName: margin.opponentShortName,
    isHome: margin.isHome,
    ptsFor: margin.ptsFor,
    ptsAgainst: margin.ptsAgainst,
    margin: margin.margin,
  };
}

/**
 * Computes streaks, biggest win, closest loss, crunch-time (<= 5 pts) record,
 * and average scoring margin from chronologically ordered team game margins.
 */
export function computeTeamRecordsAndStreaks(
  margins: TeamGameMargin[]
): TeamRecordsAndStreaks {
  if (margins.length === 0) {
    return {
      currentStreak: null,
      longestWinStreak: 0,
      longestLossStreak: 0,
      biggestWin: null,
      closestLoss: null,
      crunchTimeWins: 0,
      crunchTimeLosses: 0,
      avgMargin: 0,
    };
  }

  let runWin = 0;
  let runLoss = 0;
  let longestWinStreak = 0;
  let longestLossStreak = 0;
  let biggestWin: TeamRecordHighlight | null = null;
  let closestLoss: TeamRecordHighlight | null = null;
  let crunchTimeWins = 0;
  let crunchTimeLosses = 0;
  let marginSum = 0;

  for (const game of margins) {
    marginSum += game.margin;

    if (game.result === 'W') {
      runWin += 1;
      runLoss = 0;

      if (runWin > longestWinStreak) {
        longestWinStreak = runWin;
      }
    } else {
      runLoss += 1;
      runWin = 0;

      if (runLoss > longestLossStreak) {
        longestLossStreak = runLoss;
      }
    }

    if (game.margin > 0) {
      if (!biggestWin || game.margin > biggestWin.margin) {
        biggestWin = toRecordHighlight(game);
      }

      if (game.margin <= 5) {
        crunchTimeWins += 1;
      }
    } else if (game.margin < 0) {
      if (
        !closestLoss ||
        Math.abs(game.margin) < Math.abs(closestLoss.margin)
      ) {
        closestLoss = toRecordHighlight(game);
      }

      if (Math.abs(game.margin) <= 5) {
        crunchTimeLosses += 1;
      }
    }
  }

  const lastGame = margins[margins.length - 1];

  const currentStreak = {
    type: lastGame.result,
    count: lastGame.result === 'W' ? runWin : runLoss,
  };

  return {
    currentStreak,
    longestWinStreak,
    longestLossStreak,
    biggestWin,
    closestLoss,
    crunchTimeWins,
    crunchTimeLosses,
    avgMargin: round1(marginSum / margins.length),
  };
}

function compareCompetitions(
  a: TeamCompetitionInfo,
  b: TeamCompetitionInfo
): number {
  if (a.isCup !== b.isCup) {
    return a.isCup ? 1 : -1;
  }

  if (b.matchCount !== a.matchCount) {
    return b.matchCount - a.matchCount;
  }

  return a.name.localeCompare(b.name);
}

function buildTeamCompetitionsFromMatches(
  teamMatches: Match[]
): TeamCompetitionInfo[] {
  const byLeagueId = new Map<number, TeamCompetitionInfo>();

  for (const m of teamMatches) {
    const existing = byLeagueId.get(m.leagueId);

    if (existing) {
      existing.matchCount += 1;
      continue;
    }

    const league = m.league;
    const name = league?.name ?? `Liga ${m.leagueId}`;

    byLeagueId.set(m.leagueId, {
      leagueId: m.leagueId,
      dbbId: league?.dbbId ?? m.leagueId,
      name,
      seasonName: league?.seasonName ?? null,
      verbandName: league?.verbandName ?? null,
      skName: league?.skName ?? null,
      akName: league?.akName ?? null,
      geschlecht: league?.geschlecht ?? null,
      isCup: isCupLeagueName(name),
      matchCount: 1,
    });
  }

  return Array.from(byLeagueId.values()).sort(compareCompetitions);
}

function buildTeamMatchSnippet(
  teamId: number,
  match: Match
): TeamMatchSnippet {
  const isHome = match.homeTeam.id === teamId;
  const opponent = isHome ? match.guestTeam : match.homeTeam;
  const score = parseMatchScore(match.result);

  let teamOutcome: FormResult | null = null;

  if (score) {
    const teamPts = isHome ? score.homePts : score.guestPts;
    const oppPts = isHome ? score.guestPts : score.homePts;

    teamOutcome = teamPts > oppPts ? 'W' : 'L';
  }

  return {
    matchId: match.id,
    leagueId: match.leagueId,
    leagueName: match.league?.name ?? '',
    matchDay: match.matchDay,
    kickoffDate: match.kickoffDate ?? null,
    kickoffTime: match.kickoffTime ?? null,
    isHome,
    opponentTeamId: opponent.id,
    opponentName: opponent.name,
    opponentShortName: opponent.shortName || opponent.name,
    result: match.result ?? null,
    teamOutcome,
    venueName: match.venue?.name ?? null,
    venueCity: match.venue?.city || null,
  };
}

/**
 * Safely parses a DBB result string like "75:68" into home and guest scores.
 * Returns null for unplayed, malformed, or 0:0 placeholder scores.
 */
export function parseMatchScore(
  result?: string | null
): ParsedMatchScore | null {
  if (!result) {
    return null;
  }

  const parsed = result.match(/^\s*(\d+)\s*:\s*(\d+)\s*$/);

  if (!parsed) {
    return null;
  }

  const homePts = parseInt(parsed[1], 10);
  const guestPts = parseInt(parsed[2], 10);

  if (
    Number.isNaN(homePts) ||
    Number.isNaN(guestPts) ||
    (homePts === 0 && guestPts === 0)
  ) {
    return null;
  }

  return { homePts, guestPts };
}

function normalizeKickoffTimeForSort(time?: string | null): string {
  if (!time || time.trim() === '' || time === '00:00') {
    return '99:99';
  }

  return time;
}

function compareMatchesChronologically(a: Match, b: Match): number {
  const dateA = a.kickoffDate ?? '9999-99-99';
  const dateB = b.kickoffDate ?? '9999-99-99';

  if (dateA !== dateB) {
    return dateA.localeCompare(dateB);
  }

  const timeA = normalizeKickoffTimeForSort(a.kickoffTime);
  const timeB = normalizeKickoffTimeForSort(b.kickoffTime);

  if (timeA !== timeB) {
    return timeA.localeCompare(timeB);
  }

  if (a.matchDay !== b.matchDay) {
    return a.matchDay - b.matchDay;
  }

  return a.id - b.id;
}

function compareStandingsAccumulators(
  a: TeamStandingAccumulator,
  b: TeamStandingAccumulator
): number {
  if (b.points !== a.points) {
    return b.points - a.points;
  }

  const diffA = a.pointsFor - a.pointsAgainst;
  const diffB = b.pointsFor - b.pointsAgainst;

  if (diffB !== diffA) {
    return diffB - diffA;
  }

  if (b.pointsFor !== a.pointsFor) {
    return b.pointsFor - a.pointsFor;
  }

  if (b.wins !== a.wins) {
    return b.wins - a.wins;
  }

  return a.teamName.localeCompare(b.teamName);
}

function resolveDbbTeamId(team?: DbbTeam | null): number {
  if (!team) {
    return 0;
  }

  return (
    team.seasonTeamId ?? team.teamCompetitionId ?? team.teamPermanentId ?? 0
  );
}

function extractOfficialTabelleEntries(
  rawData: LeagueRawData | null | undefined
): DbbTabelleEntry[] {
  const rawTabelle = rawData?.tabelle;

  if (Array.isArray(rawTabelle)) {
    // SAFETY: Persisted rawData.tabelle is an array of DbbTabelleEntry items
    return rawTabelle as DbbTabelleEntry[];
  }

  if (
    rawTabelle !== null &&
    rawTabelle !== undefined &&
    'entries' in Object(rawTabelle)
  ) {
    // SAFETY: Legacy DBB rawData.tabelle wrapper holds an optional entries array
    const entries = (rawTabelle as RawTableWrapper).entries;

    if (Array.isArray(entries)) {
      // SAFETY: Validated entries is an array of DbbTabelleEntry items
      return entries as DbbTabelleEntry[];
    }
  }

  return [];
}

@Injectable()
export class LeagueStatsService {
  private readonly logger = new Logger(LeagueStatsService.name);
  private readonly teamStatsCache = new Map<number, TeamStatCacheEntry>();

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: DrizzleDb | null,
    private readonly matchesService: MatchesService,
    @Optional() private readonly dbbClient?: DbbClientService
  ) {}

  /**
   * Lists leagues with optional multi-token text search (matching league metadata or
   * participating teams) and optional PostGIS spatial radius filtering.
   * When called without filters, delegates to MatchesService.findAllLeagues() for
   * full backward compatibility.
   */
  async findLeagues(query?: LeaguesQuery): Promise<LeagueSummary[]> {
    if (!this.db) {
      throw new Error(
        'Database is not configured! Please configure DATABASE_URL in .env.'
      );
    }

    const trimmedQ = query?.q?.trim() ?? '';

    const hasSpatialCoords =
      query?.lat !== undefined &&
      query?.lat !== null &&
      query?.lng !== undefined &&
      query?.lng !== null &&
      !Number.isNaN(query.lat) &&
      !Number.isNaN(query.lng);

    if (!trimmedQ && !hasSpatialCoords) {
      return this.matchesService.findAllLeagues();
    }

    const tokens = trimmedQ ? trimmedQ.split(/\s+/).filter(Boolean) : [];

    const tokenConditions: SQL[] = tokens.map((token) => {
      const pattern = `%${token}%`;

      return or(
        ilike(leagues.name, pattern),
        ilike(leagues.verbandName, pattern),
        ilike(
          sql`coalesce(${leagues.skName}, ${leagues.rawData}->>'skName')`,
          pattern
        ),
        ilike(
          sql`coalesce(${leagues.akName}, ${leagues.rawData}->>'akName')`,
          pattern
        ),
        sql`EXISTS (
          SELECT 1 FROM ${teams}
          WHERE ${teams.leagueId} = ${leagues.id}
            AND (${ilike(teams.name, pattern)} OR ${ilike(teams.shortName, pattern)})
        )`
      )!;
    });

    if (hasSpatialCoords && query?.lat != null && query?.lng != null) {
      const radiusKm =
        query.radiusKm !== undefined &&
        query.radiusKm !== null &&
        !Number.isNaN(query.radiusKm)
          ? query.radiusKm
          : 30;

      const radiusMeters = radiusKm * 1000;
      const originPoint = sql`ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography`;
      const nearestDistanceSql = sql<number>`round((min(ST_Distance(${venues.location}, ${originPoint})) / 1000.0)::numeric, 1)`;
      const matchCountSql = sql<number>`count(distinct ${matches.id})::int`;

      const spatialConditions: SQL[] = [
        sql`ST_DWithin(${venues.location}, ${originPoint}, ${radiusMeters})`,
        ...tokenConditions,
      ];

      const rows = await this.db
        .select({
          id: leagues.id,
          dbbId: leagues.dbbId,
          name: leagues.name,
          seasonId: leagues.seasonId,
          seasonName: leagues.seasonName,
          verbandName: leagues.verbandName,
          skName: sql<string | null>`coalesce(${leagues.skName}, ${leagues.rawData}->>'skName')`,
          akName: sql<string | null>`coalesce(${leagues.akName}, ${leagues.rawData}->>'akName')`,
          geschlecht: sql<string | null>`coalesce(${leagues.geschlecht}, ${leagues.rawData}->>'geschlecht')`,
          rawData: leagues.rawData,
          nearestDistanceKm: nearestDistanceSql,
          matchCount: matchCountSql,
        })
        .from(leagues)
        .innerJoin(matches, eq(matches.leagueId, leagues.id))
        .innerJoin(venues, eq(matches.venueId, venues.id))
        .where(and(...spatialConditions))
        .groupBy(leagues.id)
        .orderBy(asc(nearestDistanceSql), asc(leagues.name));

      return rows.map((row) => ({
        ...this.matchesService.mapLeague(row),
        nearestDistanceKm:
          row.nearestDistanceKm !== null && row.nearestDistanceKm !== undefined
            ? round1(Number(row.nearestDistanceKm))
            : null,
        matchCount:
          row.matchCount !== null && row.matchCount !== undefined
            ? Number(row.matchCount)
            : 0,
      }));
    }

    const rows = await this.db
      .select({
        id: leagues.id,
        dbbId: leagues.dbbId,
        name: leagues.name,
        seasonId: leagues.seasonId,
        seasonName: leagues.seasonName,
        verbandName: leagues.verbandName,
        skName: sql<string | null>`coalesce(${leagues.skName}, ${leagues.rawData}->>'skName')`,
        akName: sql<string | null>`coalesce(${leagues.akName}, ${leagues.rawData}->>'akName')`,
        geschlecht: sql<string | null>`coalesce(${leagues.geschlecht}, ${leagues.rawData}->>'geschlecht')`,
        rawData: leagues.rawData,
      })
      .from(leagues)
      .where(and(...tokenConditions))
      .orderBy(asc(leagues.name));

    return rows.map((row) => this.matchesService.mapLeague(row));
  }

  /**
   * Builds the full League Dashboard payload including official/derived standings,
   * home/away splits, rank progression history, cross-table, and cached DBB shooting stats.
   */
  async getLeagueDashboard(leagueId: number): Promise<LeagueDashboardResponse> {
    if (!this.db) {
      throw new Error(
        'Database is not configured! Please configure DATABASE_URL in .env.'
      );
    }

    const leagueRow = await this.findLeagueRowByIdOrDbbId(leagueId);

    if (!leagueRow) {
      throw new NotFoundException(`League with ID ${leagueId} not found`);
    }

    const leagueDto = this.matchesService.mapLeague(leagueRow);

    const homeTeam = aliasedTable(teams, 'home_team');
    const guestTeam = aliasedTable(teams, 'guest_team');

    const matchRows = await this.db
      .select({
        match: matches,
        league: leagues,
        homeTeam,
        guestTeam,
        venue: venues,
      })
      .from(matches)
      .innerJoin(leagues, eq(matches.leagueId, leagues.id))
      .innerJoin(homeTeam, eq(matches.homeTeamId, homeTeam.id))
      .innerJoin(guestTeam, eq(matches.guestTeamId, guestTeam.id))
      .leftJoin(venues, eq(matches.venueId, venues.id))
      .where(eq(matches.leagueId, leagueRow.id))
      .orderBy(
        asc(matches.kickoffDate),
        asc(matches.kickoffTime),
        asc(matches.matchDay),
        asc(matches.id)
      );

    const mappedMatches = matchRows
      .map((row) =>
        this.matchesService.mapRelationalMatch({
          match: row.match,
          league: row.league,
          homeTeam: row.homeTeam,
          guestTeam: row.guestTeam,
          venue: row.venue,
        })
      )
      .sort(compareMatchesChronologically);

    const leagueTeams = this.collectLeagueTeams(mappedMatches);
    const overallFormByTeamId = this.computeTeamFormMap(mappedMatches, 'overall');

    const computedOverall = this.computeStandingsFromMatches(
      mappedMatches,
      leagueTeams,
      'overall'
    );

    const homeStandings = this.computeStandingsFromMatches(
      mappedMatches,
      leagueTeams,
      'home'
    );

    const awayStandings = this.computeStandingsFromMatches(
      mappedMatches,
      leagueTeams,
      'away'
    );

    const officialEntries = extractOfficialTabelleEntries(leagueRow.rawData);

    const overallStandings =
      officialEntries.length > 0
        ? this.mapOfficialStandings(
            officialEntries,
            leagueTeams,
            overallFormByTeamId
          )
        : computedOverall;

    const rankHistory = this.computeRankHistory(
      mappedMatches,
      leagueTeams,
      overallStandings
    );

    const rawTeamStats = await this.fetchCachedTeamStatistics(leagueDto.dbbId);
    const teamStats = this.mapTeamShootingStats(rawTeamStats, leagueTeams);
    const hasFullScouting = teamStats.some((stat) => stat.hasFullScouting);

    const averages = this.computeLeagueAverages(
      overallStandings,
      teamStats,
      hasFullScouting
    );

    const crossTable = this.buildCrossTable(mappedMatches);

    let totalMatchDays = 0;
    let currentMatchDay = 0;

    for (const m of mappedMatches) {
      if (m.matchDay > totalMatchDays) {
        totalMatchDays = m.matchDay;
      }

      if (parseMatchScore(m.result) !== null && m.matchDay > currentMatchDay) {
        currentMatchDay = m.matchDay;
      }
    }

    return {
      league: leagueDto,
      dbbStandingsUrl: `https://www.basketball-bund.net/static/#/liga/${leagueDto.dbbId}/tabelle`,
      totalMatchDays,
      currentMatchDay,
      standings: {
        overall: overallStandings,
        home: homeStandings,
        away: awayStandings,
      },
      averages,
      rankHistory,
      teamStats,
      hasFullScouting,
      matches: mappedMatches,
      crossTable,
    };
  }

  /**
   * Builds the Team Detail view for a specific team inside a league, reusing the
   * computed League Dashboard data.
   */
  async getTeamDetail(
    leagueId: number,
    teamId: number
  ): Promise<TeamDetailResponse> {
    const dashboard = await this.getLeagueDashboard(leagueId);
    const matchedTeam = this.findTeamInDashboard(dashboard, teamId);

    if (!matchedTeam) {
      throw new NotFoundException(
        `Team with ID ${teamId} not found in league ${leagueId}`
      );
    }

    const teamMatches = dashboard.matches.filter(
      (m) =>
        m.homeTeam.id === matchedTeam.id || m.guestTeam.id === matchedTeam.id
    );

    const margins: TeamGameMargin[] = [];

    for (const m of teamMatches) {
      const score = parseMatchScore(m.result);

      if (!score) {
        continue;
      }

      const isHome = m.homeTeam.id === matchedTeam.id;
      const opponent = isHome ? m.guestTeam : m.homeTeam;
      const ptsFor = isHome ? score.homePts : score.guestPts;
      const ptsAgainst = isHome ? score.guestPts : score.homePts;
      const margin = ptsFor - ptsAgainst;
      const result: FormResult = ptsFor > ptsAgainst ? 'W' : 'L';

      margins.push({
        matchId: m.id,
        matchDay: m.matchDay,
        kickoffDate: m.kickoffDate ?? null,
        opponentTeamId: opponent.id,
        opponentName: opponent.name,
        opponentShortName: opponent.shortName || opponent.name,
        isHome,
        ptsFor,
        ptsAgainst,
        margin,
        result,
      });
    }

    const matchesStandingTeam = (row: StandingsRow): boolean =>
      row.teamId === matchedTeam.id ||
      (matchedTeam.dbbId > 0 && row.teamDbbId === matchedTeam.dbbId);

    const standing =
      dashboard.standings.overall.find(matchesStandingTeam) ?? null;

    const homeStanding =
      dashboard.standings.home.find(matchesStandingTeam) ?? null;

    const awayStanding =
      dashboard.standings.away.find(matchesStandingTeam) ?? null;

    const shootingStats =
      dashboard.teamStats.find(
        (stat) =>
          stat.teamId === matchedTeam.id ||
          (matchedTeam.dbbId > 0 && stat.teamDbbId === matchedTeam.dbbId)
      ) ?? null;

    const allCompetitionMatches = await this.loadMatchesForTeams([
      matchedTeam.id,
    ]);

    const quarterRows = await this.loadTeamQuarterRows(
      dashboard.league.id,
      matchedTeam.id
    );

    const rankHistoryEntry = dashboard.rankHistory.find(
      (entry) =>
        entry.teamId === matchedTeam.id ||
        (matchedTeam.dbbId > 0 && entry.teamDbbId === matchedTeam.dbbId)
    );

    return {
      league: dashboard.league,
      team: {
        id: matchedTeam.id,
        dbbId: matchedTeam.dbbId,
        name: matchedTeam.name,
        shortName: matchedTeam.shortName ?? null,
        clubId: matchedTeam.clubId ?? null,
      },
      standing,
      homeStanding,
      awayStanding,
      shootingStats,
      leagueAverages: dashboard.averages,
      hasFullScouting: dashboard.hasFullScouting,
      margins,
      matches: teamMatches,
      competitions: buildTeamCompetitionsFromMatches(allCompetitionMatches),
      rankHistory: rankHistoryEntry?.ranks ?? [],
      quarterStats: computeTeamQuarterStats(matchedTeam.id, quarterRows),
      records: computeTeamRecordsAndStreaks(margins),
      allCompetitionMatches,
    };
  }

  /**
   * Resolves the canonical Team Detail for a team: uses the explicit leagueId when given,
   * otherwise prefers the non-cup league with the most matches, falling back to teams.leagueId.
   */
  async getCanonicalTeamDetail(
    teamId: number,
    leagueId?: number
  ): Promise<TeamDetailResponse> {
    if (!this.db) {
      throw new Error(
        'Database is not configured! Please configure DATABASE_URL in .env.'
      );
    }

    const [teamRow] = await this.db
      .select({ id: teams.id, leagueId: teams.leagueId })
      .from(teams)
      .where(eq(teams.id, teamId))
      .limit(1);

    if (!teamRow) {
      throw new NotFoundException(`Team with ID ${teamId} not found`);
    }

    if (leagueId !== undefined) {
      return this.getTeamDetail(leagueId, teamRow.id);
    }

    const teamMatches = await this.loadMatchesForTeams([teamRow.id]);
    const competitions = buildTeamCompetitionsFromMatches(teamMatches);
    const resolvedLeagueId = competitions[0]?.leagueId ?? teamRow.leagueId;

    if (resolvedLeagueId === null || resolvedLeagueId === undefined) {
      throw new NotFoundException(`No league found for team ${teamId}`);
    }

    return this.getTeamDetail(resolvedLeagueId, teamRow.id);
  }

  /**
   * Searches teams by multi-token text (team and league metadata), optional PostGIS radius
   * around home venues, and league attribute filters. Results are hydrated in batched queries.
   */
  async findTeams(query: TeamsQuery = {}): Promise<TeamSummary[]> {
    if (!this.db) {
      throw new Error(
        'Database is not configured! Please configure DATABASE_URL in .env.'
      );
    }

    const limit = Math.min(
      MAX_TEAMS_LIMIT,
      Math.max(
        1,
        query.limit !== undefined && Number.isFinite(query.limit)
          ? Math.floor(query.limit)
          : DEFAULT_TEAMS_LIMIT
      )
    );

    const skSql = sql`coalesce(${leagues.skName}, ${leagues.rawData}->>'skName')`;
    const akSql = sql`coalesce(${leagues.akName}, ${leagues.rawData}->>'akName')`;
    const genderSql = sql`coalesce(${leagues.geschlecht}, ${leagues.rawData}->>'geschlecht')`;
    const conditions: SQL[] = [];

    const tokens = (query.q ?? '').trim().split(/\s+/).filter(Boolean);

    for (const token of tokens) {
      const pattern = `%${token}%`;

      const condition = or(
        ilike(teams.name, pattern),
        ilike(teams.shortName, pattern),
        ilike(leagues.name, pattern),
        ilike(leagues.verbandName, pattern),
        ilike(akSql, pattern),
        ilike(skSql, pattern)
      );

      if (condition) {
        conditions.push(condition);
      }
    }

    const attributeFilters: Array<[SQL, string | undefined]> = [
      [sql`${leagues.verbandName}`, query.verband],
      [genderSql, query.gender],
      [akSql, query.ageClass],
      [skSql, query.skillLevel],
    ];

    for (const [column, value] of attributeFilters) {
      const trimmed = value?.trim();

      if (trimmed) {
        conditions.push(ilike(column, `%${trimmed}%`));
      }
    }

    const hasSpatial =
      query.lat !== undefined &&
      query.lng !== undefined &&
      Number.isFinite(query.lat) &&
      Number.isFinite(query.lng);

    const distanceByTeamId = new Map<number, number>();
    let rows: Array<{ id: number; nearestDistanceKm?: number | string | null }>;

    if (hasSpatial) {
      const radiusKm =
        query.radiusKm !== undefined && Number.isFinite(query.radiusKm)
          ? query.radiusKm
          : 30;

      const originPoint = sql`ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography`;

      const nearestDistanceSql = sql<number | null>`(
        SELECT round((min(ST_Distance(${venues.location}, ${originPoint})) / 1000.0)::numeric, 1)
        FROM ${matches}
        INNER JOIN ${venues} ON ${venues.id} = ${matches.venueId}
        WHERE ${matches.homeTeamId} = ${teams.id}
      )`;

      conditions.push(sql`EXISTS (
        SELECT 1 FROM ${matches}
        INNER JOIN ${venues} ON ${venues.id} = ${matches.venueId}
        WHERE ${matches.homeTeamId} = ${teams.id}
          AND ST_DWithin(${venues.location}, ${originPoint}, ${radiusKm * 1000})
      )`);

      rows = await this.db
        .select({ id: teams.id, nearestDistanceKm: nearestDistanceSql })
        .from(teams)
        .leftJoin(leagues, eq(teams.leagueId, leagues.id))
        .where(and(...conditions))
        .orderBy(asc(nearestDistanceSql), asc(teams.name))
        .limit(limit);

      for (const row of rows) {
        if (row.nearestDistanceKm !== null && row.nearestDistanceKm !== undefined) {
          distanceByTeamId.set(row.id, round1(Number(row.nearestDistanceKm)));
        }
      }
    } else {
      rows = await this.db
        .select({ id: teams.id })
        .from(teams)
        .leftJoin(leagues, eq(teams.leagueId, leagues.id))
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(asc(teams.name))
        .limit(limit);
    }

    return this.hydrateTeamSummaries(
      rows.map((row) => row.id),
      distanceByTeamId
    );
  }

  /**
   * Returns hydrated team summaries for explicit team IDs (max 50), preserving request order.
   */
  async findTeamSummariesByIds(teamIds: number[]): Promise<TeamSummary[]> {
    if (!this.db) {
      throw new Error(
        'Database is not configured! Please configure DATABASE_URL in .env.'
      );
    }

    const uniqueIds = Array.from(new Set(teamIds)).slice(
      0,
      MAX_SUMMARY_TEAM_IDS
    );

    return this.hydrateTeamSummaries(uniqueIds, new Map());
  }

  private async queryMatches(where: SQL | undefined): Promise<Match[]> {
    if (!this.db) {
      return [];
    }

    const homeTeam = aliasedTable(teams, 'home_team');
    const guestTeam = aliasedTable(teams, 'guest_team');

    const rows = await this.db
      .select({
        match: matches,
        league: leagues,
        homeTeam,
        guestTeam,
        venue: venues,
      })
      .from(matches)
      .innerJoin(leagues, eq(matches.leagueId, leagues.id))
      .innerJoin(homeTeam, eq(matches.homeTeamId, homeTeam.id))
      .innerJoin(guestTeam, eq(matches.guestTeamId, guestTeam.id))
      .leftJoin(venues, eq(matches.venueId, venues.id))
      .where(where)
      .orderBy(
        asc(matches.kickoffDate),
        asc(matches.kickoffTime),
        asc(matches.matchDay),
        asc(matches.id)
      );

    return rows
      .map((row) =>
        this.matchesService.mapRelationalMatch({
          match: row.match,
          league: row.league,
          homeTeam: row.homeTeam,
          guestTeam: row.guestTeam,
          venue: row.venue,
        })
      )
      .sort(compareMatchesChronologically);
  }

  private loadMatchesForTeams(teamIds: number[]): Promise<Match[]> {
    if (teamIds.length === 0) {
      return Promise.resolve([]);
    }

    return this.queryMatches(
      or(
        inArray(matches.homeTeamId, teamIds),
        inArray(matches.guestTeamId, teamIds)
      )
    );
  }

  private async loadTeamQuarterRows(
    leagueId: number,
    teamId: number
  ): Promise<TeamQuarterMatchInput[]> {
    if (!this.db) {
      return [];
    }

    const rows = await this.db
      .select({
        homeTeamId: matches.homeTeamId,
        guestTeamId: matches.guestTeamId,
        quarterScores: matches.quarterScores,
      })
      .from(matches)
      .where(
        and(
          eq(matches.leagueId, leagueId),
          or(eq(matches.homeTeamId, teamId), eq(matches.guestTeamId, teamId))
        )
      )
      .orderBy(asc(matches.id));

    return rows;
  }

  private async loadLeagueRows(
    leagueIds: number[]
  ): Promise<Map<number, LeagueRowRecord>> {
    const result = new Map<number, LeagueRowRecord>();

    if (!this.db || leagueIds.length === 0) {
      return result;
    }

    const rows = await this.db
      .select({
        id: leagues.id,
        dbbId: leagues.dbbId,
        name: leagues.name,
        seasonId: leagues.seasonId,
        seasonName: leagues.seasonName,
        verbandName: leagues.verbandName,
        skName: sql<string | null>`coalesce(${leagues.skName}, ${leagues.rawData}->>'skName')`,
        akName: sql<string | null>`coalesce(${leagues.akName}, ${leagues.rawData}->>'akName')`,
        geschlecht: sql<string | null>`coalesce(${leagues.geschlecht}, ${leagues.rawData}->>'geschlecht')`,
        rawData: leagues.rawData,
      })
      .from(leagues)
      .where(inArray(leagues.id, leagueIds));

    for (const row of rows) {
      result.set(row.id, row);
    }

    return result;
  }

  /**
   * Hydrates team summaries with batched queries (teams, their matches, league rows,
   * and primary-league matches) instead of per-team lookups.
   */
  private async hydrateTeamSummaries(
    teamIds: number[],
    distanceByTeamId: Map<number, number>
  ): Promise<TeamSummary[]> {
    if (!this.db || teamIds.length === 0) {
      return [];
    }

    const teamRows = await this.db
      .select({
        id: teams.id,
        dbbId: teams.dbbId,
        name: teams.name,
        shortName: teams.shortName,
        clubId: teams.clubId,
        leagueId: teams.leagueId,
      })
      .from(teams)
      .where(inArray(teams.id, teamIds));

    const teamRowById = new Map(teamRows.map((row) => [row.id, row]));
    const allTeamMatches = await this.loadMatchesForTeams(teamRows.map((r) => r.id));

    const matchesByTeamId = new Map<number, Match[]>();

    for (const m of allTeamMatches) {
      for (const id of new Set([m.homeTeam.id, m.guestTeam.id])) {
        if (!teamRowById.has(id)) {
          continue;
        }

        const list = matchesByTeamId.get(id) ?? [];

        list.push(m);
        matchesByTeamId.set(id, list);
      }
    }

    const competitionsByTeamId = new Map<number, TeamCompetitionInfo[]>();
    const primaryLeagueIdByTeamId = new Map<number, number>();

    for (const row of teamRows) {
      const competitions = buildTeamCompetitionsFromMatches(
        matchesByTeamId.get(row.id) ?? []
      );

      const primaryLeagueId = competitions[0]?.leagueId ?? row.leagueId;

      competitionsByTeamId.set(row.id, competitions);

      if (primaryLeagueId !== null && primaryLeagueId !== undefined) {
        primaryLeagueIdByTeamId.set(row.id, primaryLeagueId);
      }
    }

    const primaryLeagueIds = Array.from(
      new Set(primaryLeagueIdByTeamId.values())
    );

    const leagueRows = await this.loadLeagueRows(primaryLeagueIds);

    const leagueMatches =
      primaryLeagueIds.length > 0
        ? await this.queryMatches(inArray(matches.leagueId, primaryLeagueIds))
        : [];

    const matchesByLeagueId = new Map<number, Match[]>();

    for (const m of leagueMatches) {
      const list = matchesByLeagueId.get(m.leagueId) ?? [];

      list.push(m);
      matchesByLeagueId.set(m.leagueId, list);
    }

    const standingsByLeagueId = new Map<number, StandingsRow[]>();

    for (const leagueId of primaryLeagueIds) {
      const leagueRow = leagueRows.get(leagueId);

      if (!leagueRow) {
        continue;
      }

      standingsByLeagueId.set(
        leagueId,
        this.computeOverallStandings(
          leagueRow,
          matchesByLeagueId.get(leagueId) ?? []
        )
      );
    }

    const cutoff = getUpcomingCutoffBerlin();
    const summaries: TeamSummary[] = [];

    for (const id of teamIds) {
      const row = teamRowById.get(id);
      const primaryLeagueId = primaryLeagueIdByTeamId.get(id);

      const leagueRow =
        primaryLeagueId !== undefined ? leagueRows.get(primaryLeagueId) : undefined;

      if (!row || primaryLeagueId === undefined || !leagueRow) {
        continue;
      }

      const teamMatches = matchesByTeamId.get(id) ?? [];

      const standingRow = (standingsByLeagueId.get(primaryLeagueId) ?? []).find(
        (s) => s.teamId === id || (row.dbbId > 0 && s.teamDbbId === row.dbbId)
      );

      const nextMatch = teamMatches.find((m) => isMatchUpcoming(m, cutoff));

      const playedMatches = teamMatches.filter(
        (m) => parseMatchScore(m.result) !== null
      );

      const lastMatch = playedMatches[playedMatches.length - 1];

      const standing: TeamSummaryStanding | null = standingRow
        ? {
            rank: standingRow.rank,
            games: standingRow.games,
            wins: standingRow.wins,
            losses: standingRow.losses,
            ppg: standingRow.ppg,
            oppg: standingRow.oppg,
            diff: standingRow.diff,
            form: standingRow.form ?? [],
          }
        : null;

      const distance = distanceByTeamId.get(id);

      const summary: TeamSummary = {
        teamId: row.id,
        dbbId: row.dbbId,
        name: row.name,
        shortName: row.shortName ?? null,
        clubId: row.clubId ?? null,
        primaryLeague: this.matchesService.mapLeague(leagueRow),
        competitions: competitionsByTeamId.get(id) ?? [],
        standing,
        nextMatch: nextMatch ? buildTeamMatchSnippet(id, nextMatch) : null,
        lastMatch: lastMatch ? buildTeamMatchSnippet(id, lastMatch) : null,
      };

      if (distance !== undefined) {
        summary.nearestDistanceKm = distance;
      }

      summaries.push(summary);
    }

    return summaries;
  }

  private computeOverallStandings(
    leagueRow: LeagueRowRecord,
    leagueMatches: Match[]
  ): StandingsRow[] {
    const leagueTeams = this.collectLeagueTeams(leagueMatches);
    const officialEntries = extractOfficialTabelleEntries(leagueRow.rawData);

    if (officialEntries.length > 0) {
      return this.mapOfficialStandings(
        officialEntries,
        leagueTeams,
        this.computeTeamFormMap(leagueMatches, 'overall')
      );
    }

    return this.computeStandingsFromMatches(
      leagueMatches,
      leagueTeams,
      'overall'
    );
  }

  /**
   * Clears the in-memory teamstatistic TTL cache (useful for testing).
   */
  clearTeamStatsCache(): void {
    this.teamStatsCache.clear();
  }

  private async findLeagueRowByIdOrDbbId(leagueId: number): Promise<{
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
  } | null> {
    if (!this.db) {
      return null;
    }

    const selectFields = {
      id: leagues.id,
      dbbId: leagues.dbbId,
      name: leagues.name,
      seasonId: leagues.seasonId,
      seasonName: leagues.seasonName,
      verbandName: leagues.verbandName,
      skName: sql<string | null>`coalesce(${leagues.skName}, ${leagues.rawData}->>'skName')`,
      akName: sql<string | null>`coalesce(${leagues.akName}, ${leagues.rawData}->>'akName')`,
      geschlecht: sql<string | null>`coalesce(${leagues.geschlecht}, ${leagues.rawData}->>'geschlecht')`,
      rawData: leagues.rawData,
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

    return byDbbId ?? null;
  }

  private collectLeagueTeams(leagueMatches: Match[]): Map<number, Team> {
    const teamMap = new Map<number, Team>();

    for (const m of leagueMatches) {
      if (!teamMap.has(m.homeTeam.id)) {
        teamMap.set(m.homeTeam.id, m.homeTeam);
      }

      if (!teamMap.has(m.guestTeam.id)) {
        teamMap.set(m.guestTeam.id, m.guestTeam);
      }
    }

    return teamMap;
  }

  private matchInternalTeam(
    teamDbbId: number,
    teamName: string | undefined,
    leagueTeams: Map<number, Team>
  ): Team | null {
    if (teamDbbId > 0) {
      for (const team of leagueTeams.values()) {
        if (team.dbbId === teamDbbId) {
          return team;
        }
      }
    }

    const normalizedName = teamName?.trim().toLowerCase();

    if (normalizedName) {
      for (const team of leagueTeams.values()) {
        if (team.name.trim().toLowerCase() === normalizedName) {
          return team;
        }
      }
    }

    return null;
  }

  private computeTeamFormMap(
    leagueMatches: Match[],
    mode: 'overall' | 'home' | 'away'
  ): Map<number, FormResult[]> {
    const formMap = new Map<number, FormResult[]>();

    for (const m of leagueMatches) {
      const score = parseMatchScore(m.result);

      if (!score) {
        continue;
      }

      if (mode === 'overall' || mode === 'home') {
        const homeForm = formMap.get(m.homeTeam.id) ?? [];
        homeForm.push(score.homePts > score.guestPts ? 'W' : 'L');
        formMap.set(m.homeTeam.id, homeForm);
      }

      if (mode === 'overall' || mode === 'away') {
        const guestForm = formMap.get(m.guestTeam.id) ?? [];
        guestForm.push(score.guestPts > score.homePts ? 'W' : 'L');
        formMap.set(m.guestTeam.id, guestForm);
      }
    }

    for (const [teamId, results] of formMap.entries()) {
      formMap.set(teamId, results.slice(-5));
    }

    return formMap;
  }

  private computeStandingsFromMatches(
    leagueMatches: Match[],
    leagueTeams: Map<number, Team>,
    mode: 'overall' | 'home' | 'away'
  ): StandingsRow[] {
    const accMap = new Map<number, TeamStandingAccumulator>();

    for (const team of leagueTeams.values()) {
      accMap.set(team.id, {
        teamId: team.id,
        teamDbbId: team.dbbId,
        teamName: team.name,
        shortName: team.shortName ?? null,
        clubId: team.clubId ?? null,
        games: 0,
        wins: 0,
        losses: 0,
        points: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        results: [],
      });
    }

    for (const m of leagueMatches) {
      const score = parseMatchScore(m.result);

      if (!score) {
        continue;
      }

      if (mode === 'overall' || mode === 'home') {
        const homeAcc = accMap.get(m.homeTeam.id);

        if (homeAcc) {
          homeAcc.games += 1;
          homeAcc.pointsFor += score.homePts;
          homeAcc.pointsAgainst += score.guestPts;

          if (score.homePts > score.guestPts) {
            homeAcc.wins += 1;
            homeAcc.points += 2;
            homeAcc.results.push('W');
          } else {
            homeAcc.losses += 1;
            homeAcc.results.push('L');
          }
        }
      }

      if (mode === 'overall' || mode === 'away') {
        const guestAcc = accMap.get(m.guestTeam.id);

        if (guestAcc) {
          guestAcc.games += 1;
          guestAcc.pointsFor += score.guestPts;
          guestAcc.pointsAgainst += score.homePts;

          if (score.guestPts > score.homePts) {
            guestAcc.wins += 1;
            guestAcc.points += 2;
            guestAcc.results.push('W');
          } else {
            guestAcc.losses += 1;
            guestAcc.results.push('L');
          }
        }
      }
    }

    const sorted = Array.from(accMap.values()).sort(
      compareStandingsAccumulators
    );

    return sorted.map((acc, idx) => ({
      rank: idx + 1,
      teamId: acc.teamId,
      teamDbbId: acc.teamDbbId,
      teamName: acc.teamName,
      shortName: acc.shortName,
      clubId: acc.clubId,
      games: acc.games,
      wins: acc.wins,
      losses: acc.losses,
      points: acc.points,
      pointsFor: acc.pointsFor,
      pointsAgainst: acc.pointsAgainst,
      diff: acc.pointsFor - acc.pointsAgainst,
      ppg: acc.games > 0 ? round1(acc.pointsFor / acc.games) : 0,
      oppg: acc.games > 0 ? round1(acc.pointsAgainst / acc.games) : 0,
      form: acc.results.slice(-5),
    }));
  }

  private mapOfficialStandings(
    entries: DbbTabelleEntry[],
    leagueTeams: Map<number, Team>,
    overallFormByTeamId: Map<number, FormResult[]>
  ): StandingsRow[] {
    const sortedEntries = [...entries].sort(
      (a, b) => Number(a.rang ?? 0) - Number(b.rang ?? 0)
    );

    return sortedEntries.map((entry, idx) => {
      const entryDbbId = resolveDbbTeamId(entry.team);

      const matchedTeam = this.matchInternalTeam(
        entryDbbId,
        entry.team?.teamname,
        leagueTeams
      );

      const games = Number(entry.anzspiele ?? 0);
      const wins = Number(entry.s ?? 0);
      const losses = Number(entry.n ?? 0);

      const points =
        entry.anzGewinnpunkte !== undefined && entry.anzGewinnpunkte !== null
          ? Number(entry.anzGewinnpunkte)
          : wins * 2;

      const pointsFor = Number(entry.koerbe ?? 0);
      const pointsAgainst = Number(entry.gegenKoerbe ?? 0);

      const diff =
        entry.korbdiff !== undefined && entry.korbdiff !== null
          ? Number(entry.korbdiff)
          : pointsFor - pointsAgainst;

      return {
        rank: entry.rang ? Number(entry.rang) : idx + 1,
        teamId: matchedTeam?.id ?? null,
        teamDbbId: matchedTeam?.dbbId ?? entryDbbId,
        teamName: matchedTeam?.name ?? entry.team?.teamname ?? 'Unbekannt',
        shortName: matchedTeam?.shortName ?? entry.team?.teamnameSmall ?? null,
        clubId: matchedTeam?.clubId ?? entry.team?.clubId ?? null,
        games,
        wins,
        losses,
        points,
        pointsFor,
        pointsAgainst,
        diff,
        ppg: games > 0 ? round1(pointsFor / games) : 0,
        oppg: games > 0 ? round1(pointsAgainst / games) : 0,
        form: matchedTeam ? (overallFormByTeamId.get(matchedTeam.id) ?? []) : [],
        isWithdrawn: Boolean(entry.team?.verzicht) || undefined,
      };
    });
  }

  private computeRankHistory(
    leagueMatches: Match[],
    leagueTeams: Map<number, Team>,
    overallStandings: StandingsRow[]
  ): RankHistoryEntry[] {
    const playedByDay = new Map<number, Match[]>();

    for (const m of leagueMatches) {
      if (parseMatchScore(m.result) === null) {
        continue;
      }

      const dayList = playedByDay.get(m.matchDay) ?? [];
      dayList.push(m);
      playedByDay.set(m.matchDay, dayList);
    }

    const sortedMatchDays = Array.from(playedByDay.keys()).sort((a, b) => a - b);

    if (sortedMatchDays.length === 0 || leagueTeams.size === 0) {
      return [];
    }

    const cumulative = new Map<number, TeamStandingAccumulator>();
    const historyByTeam = new Map<number, RankHistoryPoint[]>();

    for (const team of leagueTeams.values()) {
      cumulative.set(team.id, {
        teamId: team.id,
        teamDbbId: team.dbbId,
        teamName: team.name,
        shortName: team.shortName ?? null,
        clubId: team.clubId ?? null,
        games: 0,
        wins: 0,
        losses: 0,
        points: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        results: [],
      });
      historyByTeam.set(team.id, []);
    }

    for (const matchDay of sortedMatchDays) {
      const dayMatches = playedByDay.get(matchDay) ?? [];

      for (const m of dayMatches) {
        const score = parseMatchScore(m.result);

        if (!score) {
          continue;
        }

        const homeAcc = cumulative.get(m.homeTeam.id);
        const guestAcc = cumulative.get(m.guestTeam.id);

        if (homeAcc) {
          homeAcc.games += 1;
          homeAcc.pointsFor += score.homePts;
          homeAcc.pointsAgainst += score.guestPts;

          if (score.homePts > score.guestPts) {
            homeAcc.wins += 1;
            homeAcc.points += 2;
          } else {
            homeAcc.losses += 1;
          }
        }

        if (guestAcc) {
          guestAcc.games += 1;
          guestAcc.pointsFor += score.guestPts;
          guestAcc.pointsAgainst += score.homePts;

          if (score.guestPts > score.homePts) {
            guestAcc.wins += 1;
            guestAcc.points += 2;
          } else {
            guestAcc.losses += 1;
          }
        }
      }

      const ranked = Array.from(cumulative.values()).sort(
        compareStandingsAccumulators
      );

      for (let idx = 0; idx < ranked.length; idx++) {
        const acc = ranked[idx];
        const points = historyByTeam.get(acc.teamId);

        if (points) {
          points.push({ matchDay, rank: idx + 1 });
        }
      }
    }

    const orderIndex = new Map<number, number>();

    for (let idx = 0; idx < overallStandings.length; idx++) {
      const row = overallStandings[idx];

      if (row.teamId !== null) {
        orderIndex.set(row.teamId, idx);
      }
    }

    return Array.from(leagueTeams.values())
      .sort((a, b) => {
        const idxA = orderIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const idxB = orderIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER;

        if (idxA !== idxB) {
          return idxA - idxB;
        }

        return a.name.localeCompare(b.name);
      })
      .map((team) => ({
        teamId: team.id,
        teamDbbId: team.dbbId,
        teamName: team.name,
        shortName: team.shortName || team.name,
        ranks: historyByTeam.get(team.id) ?? [],
      }));
  }

  private async fetchCachedTeamStatistics(
    leagueDbbId: number
  ): Promise<DbbTeamStatisticEntry[]> {
    if (!this.dbbClient) {
      return [];
    }

    const cached = this.teamStatsCache.get(leagueDbbId);
    const now = Date.now();

    if (cached && now - cached.fetchedAt < TEAM_STATS_CACHE_TTL_MS) {
      return cached.entries;
    }

    try {
      const response = await this.dbbClient.fetchTeamStatistic(leagueDbbId);
      const entries = response?.data?.teamStatistik?.statisticEntries ?? [];

      this.teamStatsCache.set(leagueDbbId, {
        fetchedAt: now,
        entries,
      });

      return entries;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Could not fetch DBB team statistics for league ${leagueDbbId}: ${message}`
      );

      return [];
    }
  }

  private mapTeamShootingStats(
    entries: DbbTeamStatisticEntry[],
    leagueTeams: Map<number, Team>
  ): TeamShootingStats[] {
    return entries.map((entry) => {
      const dbbTeam = entry.tableTeamEntry?.team;
      const entryDbbId = resolveDbbTeamId(dbbTeam);

      const matchedTeam = this.matchInternalTeam(
        entryDbbId,
        dbbTeam?.teamname,
        leagueTeams
      );

      const games = Number(entry.tableTeamEntry?.anzspiele ?? 0);
      const pts = Number(entry.pts ?? 0);
      const twoMade = Number(entry.twoPoints?.made ?? 0);
      const threeMade = Number(entry.threePoints?.made ?? 0);
      const ftMade = Number(entry.onePoints?.made ?? 0);
      const ftAtt = Number(entry.onePoints?.attempted ?? 0);

      const rawQuota = entry.onePoints?.quota;

      const numericQuota =
        rawQuota !== undefined && rawQuota !== null ? Number(rawQuota) : null;

      // DBB's onePoints.quota is often a 0..1 ratio (e.g. 0.504 for 50.4%);
      // compute directly from ftMade/ftAtt when available and normalize ratios otherwise.
      const ftPct =
        ftAtt > 0
          ? round1((ftMade / ftAtt) * 100)
          : numericQuota !== null && Number.isFinite(numericQuota)
            ? round1(numericQuota > 0 && numericQuota <= 1 ? numericQuota * 100 : numericQuota)
            : 0;

      const fouls = Number(entry.fouls ?? 0);
      const foulsPg = games > 0 ? round1(fouls / games) : 0;
      const eff = Number(entry.eff ?? 0);
      const effPg = games > 0 ? round1(eff / games) : 0;

      const rt = Number(entry.rt ?? 0);
      const as = Number(entry.as ?? 0);
      const st = Number(entry.st ?? 0);
      const bs = Number(entry.bs ?? 0);
      const to = Number(entry.to ?? 0);

      const hasFullScouting = rt > 0 || as > 0 || st > 0 || bs > 0;
      const teamName = matchedTeam?.name ?? dbbTeam?.teamname ?? 'Unbekannt';

      const shortName =
        matchedTeam?.shortName ?? dbbTeam?.teamnameSmall ?? teamName;

      const base: TeamShootingStats = {
        teamId: matchedTeam?.id ?? null,
        teamDbbId: matchedTeam?.dbbId ?? entryDbbId,
        teamName,
        shortName,
        games,
        pts,
        twoMade,
        threeMade,
        ftMade,
        ftAtt,
        ftPct,
        fouls,
        foulsPg,
        eff,
        effPg,
        hasFullScouting,
      };

      if (hasFullScouting) {
        return {
          ...base,
          rpg: games > 0 ? round1(rt / games) : 0,
          apg: games > 0 ? round1(as / games) : 0,
          spg: games > 0 ? round1(st / games) : 0,
          bpg: games > 0 ? round1(bs / games) : 0,
          tpg: games > 0 ? round1(to / games) : 0,
        };
      }

      return base;
    });
  }

  private computeLeagueAverages(
    overallStandings: StandingsRow[],
    teamStats: TeamShootingStats[],
    hasFullScouting: boolean
  ): LeagueAverages {
    let totalGames = 0;
    let totalPointsFor = 0;
    let totalPointsAgainst = 0;

    for (const row of overallStandings) {
      totalGames += row.games;
      totalPointsFor += row.pointsFor;
      totalPointsAgainst += row.pointsAgainst;
    }

    const ppg = totalGames > 0 ? round1(totalPointsFor / totalGames) : 0;
    const oppg = totalGames > 0 ? round1(totalPointsAgainst / totalGames) : 0;

    let totalStatGames = 0;
    let totalThreeMade = 0;
    let totalFouls = 0;
    let totalFtMade = 0;
    let totalFtAtt = 0;
    let ftPctSum = 0;
    let ftPctCount = 0;

    for (const stat of teamStats) {
      totalStatGames += stat.games;
      totalThreeMade += stat.threeMade;
      totalFouls += stat.fouls;
      totalFtMade += stat.ftMade;
      totalFtAtt += stat.ftAtt;

      if (stat.games > 0) {
        ftPctSum += stat.ftPct;
        ftPctCount += 1;
      }
    }

    const ftPct =
      totalFtAtt > 0
        ? round1((totalFtMade / totalFtAtt) * 100)
        : ftPctCount > 0
          ? round1(ftPctSum / ftPctCount)
          : 0;

    const threePg =
      totalStatGames > 0 ? round1(totalThreeMade / totalStatGames) : 0;

    const foulsPg =
      totalStatGames > 0 ? round1(totalFouls / totalStatGames) : 0;

    const averages: LeagueAverages = {
      ppg,
      oppg,
      ftPct,
      threePg,
      foulsPg,
    };

    if (hasFullScouting) {
      const scoutingTeams = teamStats.filter(
        (stat) => stat.hasFullScouting && stat.games > 0
      );

      if (scoutingTeams.length > 0) {
        const rpgSum = scoutingTeams.reduce(
          (sum, stat) => sum + (stat.rpg ?? 0),
          0
        );

        const apgSum = scoutingTeams.reduce(
          (sum, stat) => sum + (stat.apg ?? 0),
          0
        );

        const spgSum = scoutingTeams.reduce(
          (sum, stat) => sum + (stat.spg ?? 0),
          0
        );

        averages.rpg = round1(rpgSum / scoutingTeams.length);
        averages.apg = round1(apgSum / scoutingTeams.length);
        averages.spg = round1(spgSum / scoutingTeams.length);
      }
    }

    return averages;
  }

  private buildCrossTable(
    leagueMatches: Match[]
  ): LeagueDashboardResponse['crossTable'] {
    const table: LeagueDashboardResponse['crossTable'] = {};

    for (const m of leagueMatches) {
      const homeKey = String(m.homeTeam.id);
      const guestKey = String(m.guestTeam.id);
      const score = parseMatchScore(m.result);

      if (!table[homeKey]) {
        table[homeKey] = {};
      }

      if (!table[homeKey][guestKey]) {
        table[homeKey][guestKey] = [];
      }

      table[homeKey][guestKey].push({
        matchId: m.id,
        result: m.result ?? null,
        confirmed: m.confirmed,
        kickoffDate: m.kickoffDate ?? null,
        homePts: score?.homePts ?? null,
        guestPts: score?.guestPts ?? null,
      });
    }

    return table;
  }

  private findTeamInDashboard(
    dashboard: LeagueDashboardResponse,
    teamId: number
  ): Team | null {
    const teamMap = this.collectLeagueTeams(dashboard.matches);
    const direct = teamMap.get(teamId);

    if (direct) {
      return direct;
    }

    for (const team of teamMap.values()) {
      if (team.dbbId === teamId) {
        return team;
      }
    }

    const standingFallback = dashboard.standings.overall.find(
      (row) => row.teamId === teamId || row.teamDbbId === teamId
    );

    if (standingFallback) {
      return {
        id: standingFallback.teamId ?? standingFallback.teamDbbId,
        dbbId: standingFallback.teamDbbId,
        name: standingFallback.teamName,
        shortName: standingFallback.shortName ?? undefined,
        clubId: standingFallback.clubId ?? undefined,
      };
    }

    return null;
  }
}
