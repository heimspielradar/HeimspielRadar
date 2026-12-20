import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { aliasedTable, and, asc, eq } from 'drizzle-orm';
import {
  LeagueBoxscoreStatusResponse,
  LeaguePlayersQuery,
  LeaguePlayersResponse,
  PlayerDetailResponse,
  PlayerGameLogEntry,
  PlayerPercentiles,
  PlayerSeasonStatsRow,
  PlayerSortMetric,
  TeamRosterResponse,
} from '@sundayleague/shared-types';
import { DRIZZLE_DB, DrizzleDb } from '../database/database.module';
import {
  leagues,
  matches,
  matchPlayerStats,
  teams,
} from '../database/schema';
import { BoxscoreSyncService } from '../scraper/boxscore-sync.service';
import { parseMatchScore } from './league-stats.service';

export interface RawPlayerStatRow {
  matchId: number;
  teamId: number;
  teamDbbId?: number | null;
  teamName: string;
  teamShortName: string | null;
  personId: number;
  firstName: string | null;
  lastName: string | null;
  jerseyNo: string | null;
  isAnonymous: boolean;
  pts: number;
  twoMade: number;
  threeMade: number;
  ftMade: number;
  ftAtt: number;
  fouls: number;
  eff: number;
  minutes: number;
  rebOff: number;
  rebDef: number;
  rebTotal: number;
  assists: number;
  steals: number;
  blocks: number;
  turnovers: number;
}

export interface AggregatedPlayerStatsResult {
  players: PlayerSeasonStatsRow[];
  anonymousRows: RawPlayerStatRow[];
  anonymousCount: number;
  hasFullScouting: boolean;
}

interface PlayerAccumulator {
  personId: number;
  firstName: string | null;
  lastName: string | null;
  jerseyNo: string | null;
  teamId: number;
  teamName: string;
  teamShortName: string;
  games: number;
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
}

interface ResolvedLeague {
  id: number;
  dbbId: number;
  name: string;
}

interface ResolvedTeam {
  id: number;
  dbbId: number;
  name: string;
  shortName: string | null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function detectHasFullScouting(rows: RawPlayerStatRow[]): boolean {
  return rows.some(
    (row) =>
      row.minutes > 0 ||
      row.rebTotal > 0 ||
      row.assists > 0 ||
      row.steals > 0 ||
      row.blocks > 0 ||
      row.turnovers > 0
  );
}

function formatPlayerName(
  firstName: string | null,
  lastName: string | null,
  personId: number
): string {
  const parts = [firstName?.trim(), lastName?.trim()].filter(
    (part): part is string => Boolean(part)
  );

  if (parts.length > 0) {
    return parts.join(' ');
  }

  return `Spieler #${personId}`;
}

function pickPreferredJerseyNo(
  current: string | null,
  candidate: string | null
): string | null {
  const trimmedCandidate = candidate?.trim() || null;

  if (!trimmedCandidate) {
    return current;
  }

  if (!current || (current === '0' && trimmedCandidate !== '0')) {
    return trimmedCandidate;
  }

  return current;
}

/**
 * Aggregates raw match_player_stats rows per (personId, teamId).
 * Separates anonymous rows (isAnonymous === true || personId === 0) and excludes them
 * from the returned players array for DSGVO compliance.
 */
export function aggregatePlayerRows(
  rows: RawPlayerStatRow[],
  explicitHasFullScouting?: boolean
): AggregatedPlayerStatsResult {
  const hasFullScouting =
    explicitHasFullScouting === true || explicitHasFullScouting === false
      ? explicitHasFullScouting
      : detectHasFullScouting(rows);

  const anonymousRows: RawPlayerStatRow[] = [];
  const accumulators = new Map<string, PlayerAccumulator>();

  for (const row of rows) {
    if (row.isAnonymous || row.personId === 0) {
      anonymousRows.push(row);
      continue;
    }

    const key = `${row.personId}:${row.teamId}`;
    let acc = accumulators.get(key);

    if (!acc) {
      acc = {
        personId: row.personId,
        firstName: row.firstName,
        lastName: row.lastName,
        jerseyNo: row.jerseyNo?.trim() || null,
        teamId: row.teamId,
        teamName: row.teamName,
        teamShortName: row.teamShortName || row.teamName,
        games: 0,
        pts: 0,
        twoMade: 0,
        threeMade: 0,
        ftMade: 0,
        ftAtt: 0,
        fouls: 0,
        eff: 0,
        minutes: 0,
        rebTotal: 0,
        assists: 0,
        steals: 0,
        blocks: 0,
        turnovers: 0,
      };

      accumulators.set(key, acc);
    }

    if (!acc.firstName && row.firstName) {
      acc.firstName = row.firstName;
    }

    if (!acc.lastName && row.lastName) {
      acc.lastName = row.lastName;
    }

    acc.jerseyNo = pickPreferredJerseyNo(acc.jerseyNo, row.jerseyNo);
    acc.games += 1;
    acc.pts += row.pts;
    acc.twoMade += row.twoMade;
    acc.threeMade += row.threeMade;
    acc.ftMade += row.ftMade;
    acc.ftAtt += row.ftAtt;
    acc.fouls += row.fouls;
    acc.eff += row.eff;
    acc.minutes += row.minutes;
    acc.rebTotal += row.rebTotal;
    acc.assists += row.assists;
    acc.steals += row.steals;
    acc.blocks += row.blocks;
    acc.turnovers += row.turnovers;
  }

  const players: PlayerSeasonStatsRow[] = Array.from(accumulators.values()).map(
    (acc) => {
      const base: PlayerSeasonStatsRow = {
        personId: acc.personId,
        name: formatPlayerName(acc.firstName, acc.lastName, acc.personId),
        jerseyNo: acc.jerseyNo,
        teamId: acc.teamId,
        teamName: acc.teamName,
        teamShortName: acc.teamShortName,
        games: acc.games,
        pts: acc.pts,
        ppg: acc.games > 0 ? round1(acc.pts / acc.games) : 0,
        twoMade: acc.twoMade,
        threeMade: acc.threeMade,
        threePg: acc.games > 0 ? round1(acc.threeMade / acc.games) : 0,
        ftMade: acc.ftMade,
        ftAtt: acc.ftAtt,
        ftPct: acc.ftAtt > 0 ? round1((acc.ftMade / acc.ftAtt) * 100) : 0,
        fouls: acc.fouls,
        foulsPg: acc.games > 0 ? round1(acc.fouls / acc.games) : 0,
        eff: acc.eff,
        effPg: acc.games > 0 ? round1(acc.eff / acc.games) : 0,
      };

      if (hasFullScouting) {
        base.mpg = acc.games > 0 ? round1(acc.minutes / acc.games) : 0;
        base.rpg = acc.games > 0 ? round1(acc.rebTotal / acc.games) : 0;
        base.apg = acc.games > 0 ? round1(acc.assists / acc.games) : 0;
        base.spg = acc.games > 0 ? round1(acc.steals / acc.games) : 0;
        base.bpg = acc.games > 0 ? round1(acc.blocks / acc.games) : 0;
        base.tpg = acc.games > 0 ? round1(acc.turnovers / acc.games) : 0;
      }

      return base;
    }
  );

  return {
    players,
    anonymousRows,
    anonymousCount: anonymousRows.length,
    hasFullScouting,
  };
}

/**
 * Aggregates all anonymous stat entries of a team into a single DSGVO-compliant summary row.
 */
export function buildAnonymousSummaryRow(
  anonymousRows: RawPlayerStatRow[],
  team: { id: number; name: string; shortName: string | null },
  hasFullScouting: boolean
): PlayerSeasonStatsRow | null {
  if (anonymousRows.length === 0) {
    return null;
  }

  const distinctMatches = new Set(anonymousRows.map((row) => row.matchId));
  const games = distinctMatches.size > 0 ? distinctMatches.size : anonymousRows.length;

  let pts = 0;
  let twoMade = 0;
  let threeMade = 0;
  let ftMade = 0;
  let ftAtt = 0;
  let fouls = 0;
  let eff = 0;
  let minutes = 0;
  let rebTotal = 0;
  let assists = 0;
  let steals = 0;
  let blocks = 0;
  let turnovers = 0;

  for (const row of anonymousRows) {
    pts += row.pts;
    twoMade += row.twoMade;
    threeMade += row.threeMade;
    ftMade += row.ftMade;
    ftAtt += row.ftAtt;
    fouls += row.fouls;
    eff += row.eff;
    minutes += row.minutes;
    rebTotal += row.rebTotal;
    assists += row.assists;
    steals += row.steals;
    blocks += row.blocks;
    turnovers += row.turnovers;
  }

  const summary: PlayerSeasonStatsRow = {
    personId: 0,
    name: 'Anonyme Spieler (Team-Anteil)',
    jerseyNo: '—',
    teamId: team.id,
    teamName: team.name,
    teamShortName: team.shortName || team.name,
    isAnonymous: true,
    games,
    pts,
    ppg: games > 0 ? round1(pts / games) : 0,
    twoMade,
    threeMade,
    threePg: games > 0 ? round1(threeMade / games) : 0,
    ftMade,
    ftAtt,
    ftPct: ftAtt > 0 ? round1((ftMade / ftAtt) * 100) : 0,
    fouls,
    foulsPg: games > 0 ? round1(fouls / games) : 0,
    eff,
    effPg: games > 0 ? round1(eff / games) : 0,
  };

  if (hasFullScouting) {
    summary.mpg = games > 0 ? round1(minutes / games) : 0;
    summary.rpg = games > 0 ? round1(rebTotal / games) : 0;
    summary.apg = games > 0 ? round1(assists / games) : 0;
    summary.spg = games > 0 ? round1(steals / games) : 0;
    summary.bpg = games > 0 ? round1(blocks / games) : 0;
    summary.tpg = games > 0 ? round1(turnovers / games) : 0;
  }

  return summary;
}

function computeSinglePercentile(
  values: number[],
  targetValue: number,
  lowerIsBetter = false
): number {
  const total = values.length;

  if (total <= 1) {
    return 50;
  }

  let betterThanCount = 0;
  let equalCount = 0;

  for (const val of values) {
    if (val === targetValue) {
      equalCount++;
    } else if (lowerIsBetter ? val > targetValue : val < targetValue) {
      betterThanCount++;
    }
  }

  const rawScore =
    ((betterThanCount + 0.5 * Math.max(0, equalCount - 1)) / (total - 1)) * 99;

  return Math.min(99, Math.max(0, Math.round(rawScore)));
}

/**
 * Computes 0-99 league percentiles for a target player across all non-anonymous league players.
 * For foulDiscipline, LOWER foulsPg receives a HIGHER percentile.
 */
export function computePercentiles(
  players: PlayerSeasonStatsRow[],
  targetPersonId: number,
  hasFullScouting: boolean
): PlayerPercentiles {
  const target = players.find((p) => p.personId === targetPersonId);

  if (!target) {
    const empty: PlayerPercentiles = {
      ppg: 0,
      threePg: 0,
      ftPct: 0,
      effPg: 0,
      foulDiscipline: 0,
    };

    if (hasFullScouting) {
      empty.rpg = 0;
      empty.apg = 0;
      empty.spg = 0;
    }

    return empty;
  }

  const result: PlayerPercentiles = {
    ppg: computeSinglePercentile(
      players.map((p) => p.ppg),
      target.ppg
    ),
    threePg: computeSinglePercentile(
      players.map((p) => p.threePg),
      target.threePg
    ),
    ftPct: computeSinglePercentile(
      players.map((p) => p.ftPct),
      target.ftPct
    ),
    effPg: computeSinglePercentile(
      players.map((p) => p.effPg),
      target.effPg
    ),
    foulDiscipline: computeSinglePercentile(
      players.map((p) => p.foulsPg),
      target.foulsPg,
      true
    ),
  };

  if (hasFullScouting) {
    result.rpg = computeSinglePercentile(
      players.map((p) => p.rpg ?? 0),
      target.rpg ?? 0
    );
    result.apg = computeSinglePercentile(
      players.map((p) => p.apg ?? 0),
      target.apg ?? 0
    );
    result.spg = computeSinglePercentile(
      players.map((p) => p.spg ?? 0),
      target.spg ?? 0
    );
  }

  return result;
}

function getSortMetricValue(
  player: PlayerSeasonStatsRow,
  metric: PlayerSortMetric
): number {
  switch (metric) {
    case 'pts':
      return player.pts;
    case 'effPg':
      return player.effPg;
    case 'threePg':
      return player.threePg;
    case 'threeMade':
      return player.threeMade;
    case 'ftPct':
      return player.ftPct;
    case 'foulsPg':
      return player.foulsPg;
    case 'rpg':
      return player.rpg ?? 0;
    case 'apg':
      return player.apg ?? 0;
    case 'spg':
      return player.spg ?? 0;
    case 'ppg':
    default:
      return player.ppg;
  }
}

function normalizeKickoffTimeForSort(time?: string | null): string {
  if (!time || time.trim() === '' || time === '00:00') {
    return '99:99';
  }

  return time;
}

@Injectable()
export class PlayerStatsService {
  private readonly logger = new Logger(PlayerStatsService.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: DrizzleDb | null,
    @Optional() private readonly boxscoreSyncService?: BoxscoreSyncService
  ) {}

  /**
   * Returns aggregated, sortable, filterable league player leaderboard stats.
   * Excludes anonymous players (DSGVO) and triggers non-blocking boxscore sync.
   */
  async getLeaguePlayers(
    leagueId: number,
    query?: LeaguePlayersQuery
  ): Promise<LeaguePlayersResponse> {
    const league = await this.resolveLeague(leagueId);
    const boxscoreStatus = await this.triggerAndGetBoxscoreStatus(league);
    const rawRows = await this.loadLeaguePlayerRows(league.id);
    const aggregated = aggregatePlayerRows(rawRows);

    const teamDbbIdByInternalId = new Map<number, number>();

    for (const row of rawRows) {
      if (row.teamDbbId) {
        teamDbbIdByInternalId.set(row.teamId, row.teamDbbId);
      }
    }

    const minGames =
      query?.minGames !== undefined && !Number.isNaN(query.minGames)
        ? Math.max(0, query.minGames)
        : 1;

    const searchQ = query?.q?.trim().toLowerCase() ?? '';
    const sortBy: PlayerSortMetric = query?.sortBy ?? 'ppg';
    const sortDir: 'asc' | 'desc' = query?.sortDir === 'asc' ? 'asc' : 'desc';

    const filtered = aggregated.players.filter((player) => {
      if (player.games < minGames) {
        return false;
      }

      if (query?.teamId !== undefined && !Number.isNaN(query.teamId)) {
        const dbbId = teamDbbIdByInternalId.get(player.teamId);

        if (player.teamId !== query.teamId && dbbId !== query.teamId) {
          return false;
        }
      }

      if (searchQ) {
        const matchesName = player.name.toLowerCase().includes(searchQ);
        const matchesTeam = player.teamName.toLowerCase().includes(searchQ);

        const matchesShort = player.teamShortName
          .toLowerCase()
          .includes(searchQ);

        if (!matchesName && !matchesTeam && !matchesShort) {
          return false;
        }
      }

      return true;
    });

    const sorted = filtered.sort((a, b) => {
      const valA = getSortMetricValue(a, sortBy);
      const valB = getSortMetricValue(b, sortBy);

      if (valA !== valB) {
        return sortDir === 'asc' ? valA - valB : valB - valA;
      }

      if (b.pts !== a.pts) {
        return b.pts - a.pts;
      }

      return a.name.localeCompare(b.name);
    });

    return {
      leagueId: league.id,
      hasFullScouting: aggregated.hasFullScouting,
      boxscoreStatus,
      players: sorted,
      anonymousCount: aggregated.anonymousCount,
    };
  }

  /**
   * Returns full team roster stats (including 0-point players) plus an aggregated
   * DSGVO-compliant anonymousSummary row when anonymous entries exist.
   */
  async getTeamRoster(
    leagueId: number,
    teamId: number
  ): Promise<TeamRosterResponse> {
    const league = await this.resolveLeague(leagueId);
    const team = await this.resolveTeam(teamId);
    const boxscoreStatus = await this.triggerAndGetBoxscoreStatus(league);
    const rawRows = await this.loadTeamPlayerRows(league.id, team.id);
    const aggregated = aggregatePlayerRows(rawRows);

    const sortedPlayers = [...aggregated.players].sort((a, b) => {
      if (b.ppg !== a.ppg) {
        return b.ppg - a.ppg;
      }

      if (b.pts !== a.pts) {
        return b.pts - a.pts;
      }

      return a.name.localeCompare(b.name);
    });

    const anonymousSummary = buildAnonymousSummaryRow(
      aggregated.anonymousRows,
      team,
      aggregated.hasFullScouting
    );

    return {
      leagueId: league.id,
      teamId: team.id,
      teamName: team.name,
      hasFullScouting: aggregated.hasFullScouting,
      boxscoreStatus,
      players: sortedPlayers,
      anonymousSummary,
    };
  }

  /**
   * Returns a single non-anonymous player's season stats, league percentiles,
   * season highs, and chronological game log.
   */
  async getPlayerDetail(
    leagueId: number,
    personId: number
  ): Promise<PlayerDetailResponse> {
    if (personId <= 0) {
      throw new NotFoundException(
        `Player with personId ${personId} not found in league ${leagueId}`
      );
    }

    if (!this.db) {
      throw new Error(
        'Database is not configured! Please set DATABASE_URL in .env.'
      );
    }

    const league = await this.resolveLeague(leagueId);
    const allLeagueRows = await this.loadLeaguePlayerRows(league.id);
    const aggregated = aggregatePlayerRows(allLeagueRows);

    const matchingPlayers = aggregated.players.filter(
      (p) => p.personId === personId
    );

    if (matchingPlayers.length === 0) {
      throw new NotFoundException(
        `Player with personId ${personId} not found in league ${leagueId}`
      );
    }

    const player = matchingPlayers.sort((a, b) => b.games - a.games)[0];

    const percentiles = computePercentiles(
      aggregated.players,
      personId,
      aggregated.hasFullScouting
    );

    const homeTeam = aliasedTable(teams, 'home_team');
    const guestTeam = aliasedTable(teams, 'guest_team');

    const logRows = await this.db
      .select({
        stat: matchPlayerStats,
        match: matches,
        homeTeam,
        guestTeam,
      })
      .from(matchPlayerStats)
      .innerJoin(matches, eq(matchPlayerStats.matchId, matches.id))
      .innerJoin(homeTeam, eq(matches.homeTeamId, homeTeam.id))
      .innerJoin(guestTeam, eq(matches.guestTeamId, guestTeam.id))
      .where(
        and(
          eq(matchPlayerStats.leagueId, league.id),
          eq(matchPlayerStats.personId, personId)
        )
      )
      .orderBy(
        asc(matches.kickoffDate),
        asc(matches.kickoffTime),
        asc(matches.matchDay),
        asc(matches.id)
      );

    const sortedLogRows = [...logRows].sort((a, b) => {
      const dateA = a.match.kickoffDate ?? '9999-99-99';
      const dateB = b.match.kickoffDate ?? '9999-99-99';

      if (dateA !== dateB) {
        return dateA.localeCompare(dateB);
      }

      const timeA = normalizeKickoffTimeForSort(a.match.kickoffTime);
      const timeB = normalizeKickoffTimeForSort(b.match.kickoffTime);

      if (timeA !== timeB) {
        return timeA.localeCompare(timeB);
      }

      if (a.match.matchDay !== b.match.matchDay) {
        return a.match.matchDay - b.match.matchDay;
      }

      return a.match.id - b.match.id;
    });

    const gameLog: PlayerGameLogEntry[] = sortedLogRows.map((row) => {
      const isHome = row.stat.teamId === row.match.homeTeamId;
      const opponent = isHome ? row.guestTeam : row.homeTeam;
      const score = parseMatchScore(row.match.result);

      const teamScore = score
        ? isHome
          ? score.homePts
          : score.guestPts
        : null;

      const oppScore = score
        ? isHome
          ? score.guestPts
          : score.homePts
        : null;

      const entry: PlayerGameLogEntry = {
        matchId: row.match.id,
        matchDay: row.match.matchDay,
        kickoffDate: row.match.kickoffDate ?? null,
        opponentTeamId: opponent.id,
        opponentName: opponent.name,
        opponentShortName: opponent.shortName || opponent.name,
        isHome,
        teamScore,
        oppScore,
        pts: row.stat.pts,
        twoMade: row.stat.twoMade,
        threeMade: row.stat.threeMade,
        ftMade: row.stat.ftMade,
        ftAtt: row.stat.ftAtt,
        fouls: row.stat.fouls,
        eff: row.stat.eff,
      };

      if (aggregated.hasFullScouting) {
        entry.reb = row.stat.rebTotal;
        entry.ast = row.stat.assists;
        entry.stl = row.stat.steals;
        entry.blk = row.stat.blocks;
        entry.to = row.stat.turnovers;
        entry.min = row.stat.minutes;
      }

      return entry;
    });

    const seasonHighPts = gameLog.reduce(
      (max, entry) => (entry.pts > max ? entry.pts : max),
      0
    );

    const doubleDigitGames = gameLog.filter((entry) => entry.pts >= 10).length;

    return {
      leagueId: league.id,
      leagueName: league.name,
      hasFullScouting: aggregated.hasFullScouting,
      player,
      percentiles,
      seasonHighPts,
      doubleDigitGames,
      gameLog,
    };
  }

  private async resolveLeague(leagueId: number): Promise<ResolvedLeague> {
    if (!this.db) {
      throw new Error(
        'Database is not configured! Please set DATABASE_URL in .env.'
      );
    }

    const selectFields = {
      id: leagues.id,
      dbbId: leagues.dbbId,
      name: leagues.name,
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

  private async resolveTeam(teamId: number): Promise<ResolvedTeam> {
    if (!this.db) {
      throw new Error(
        'Database is not configured! Please set DATABASE_URL in .env.'
      );
    }

    const selectFields = {
      id: teams.id,
      dbbId: teams.dbbId,
      name: teams.name,
      shortName: teams.shortName,
    };

    const [byId] = await this.db
      .select(selectFields)
      .from(teams)
      .where(eq(teams.id, teamId))
      .limit(1);

    if (byId) {
      return byId;
    }

    const [byDbbId] = await this.db
      .select(selectFields)
      .from(teams)
      .where(eq(teams.dbbId, teamId))
      .limit(1);

    if (!byDbbId) {
      throw new NotFoundException(`Team with ID ${teamId} not found`);
    }

    return byDbbId;
  }

  private async triggerAndGetBoxscoreStatus(
    league: ResolvedLeague
  ): Promise<LeagueBoxscoreStatusResponse> {
    if (this.boxscoreSyncService) {
      try {
        return await this.boxscoreSyncService.enqueueLeagueBoxscoreSync(
          league.id
        );
      } catch (err) {
        this.logger.warn(
          `Non-blocking boxscore sync trigger failed for league ${league.id}:`,
          err
        );

        try {
          return await this.boxscoreSyncService.getLeagueBoxscoreStatus(
            league.id
          );
        } catch {
          // Fall through to idle status
        }
      }
    }

    return {
      leagueId: league.id,
      dbbLeagueId: league.dbbId,
      totalPlayedMatches: 0,
      cachedBoxscores: 0,
      missingBoxscores: 0,
      queueStatus: 'idle',
      activeRunId: null,
      lastSyncedAt: null,
    };
  }

  private async loadLeaguePlayerRows(
    leagueInternalId: number
  ): Promise<RawPlayerStatRow[]> {
    if (!this.db) {
      return [];
    }

    return this.db
      .select({
        matchId: matchPlayerStats.matchId,
        teamId: matchPlayerStats.teamId,
        teamDbbId: teams.dbbId,
        teamName: teams.name,
        teamShortName: teams.shortName,
        personId: matchPlayerStats.personId,
        firstName: matchPlayerStats.firstName,
        lastName: matchPlayerStats.lastName,
        jerseyNo: matchPlayerStats.jerseyNo,
        isAnonymous: matchPlayerStats.isAnonymous,
        pts: matchPlayerStats.pts,
        twoMade: matchPlayerStats.twoMade,
        threeMade: matchPlayerStats.threeMade,
        ftMade: matchPlayerStats.ftMade,
        ftAtt: matchPlayerStats.ftAtt,
        fouls: matchPlayerStats.fouls,
        eff: matchPlayerStats.eff,
        minutes: matchPlayerStats.minutes,
        rebOff: matchPlayerStats.rebOff,
        rebDef: matchPlayerStats.rebDef,
        rebTotal: matchPlayerStats.rebTotal,
        assists: matchPlayerStats.assists,
        steals: matchPlayerStats.steals,
        blocks: matchPlayerStats.blocks,
        turnovers: matchPlayerStats.turnovers,
      })
      .from(matchPlayerStats)
      .innerJoin(teams, eq(matchPlayerStats.teamId, teams.id))
      .where(eq(matchPlayerStats.leagueId, leagueInternalId));
  }

  private async loadTeamPlayerRows(
    leagueInternalId: number,
    teamInternalId: number
  ): Promise<RawPlayerStatRow[]> {
    if (!this.db) {
      return [];
    }

    return this.db
      .select({
        matchId: matchPlayerStats.matchId,
        teamId: matchPlayerStats.teamId,
        teamDbbId: teams.dbbId,
        teamName: teams.name,
        teamShortName: teams.shortName,
        personId: matchPlayerStats.personId,
        firstName: matchPlayerStats.firstName,
        lastName: matchPlayerStats.lastName,
        jerseyNo: matchPlayerStats.jerseyNo,
        isAnonymous: matchPlayerStats.isAnonymous,
        pts: matchPlayerStats.pts,
        twoMade: matchPlayerStats.twoMade,
        threeMade: matchPlayerStats.threeMade,
        ftMade: matchPlayerStats.ftMade,
        ftAtt: matchPlayerStats.ftAtt,
        fouls: matchPlayerStats.fouls,
        eff: matchPlayerStats.eff,
        minutes: matchPlayerStats.minutes,
        rebOff: matchPlayerStats.rebOff,
        rebDef: matchPlayerStats.rebDef,
        rebTotal: matchPlayerStats.rebTotal,
        assists: matchPlayerStats.assists,
        steals: matchPlayerStats.steals,
        blocks: matchPlayerStats.blocks,
        turnovers: matchPlayerStats.turnovers,
      })
      .from(matchPlayerStats)
      .innerJoin(teams, eq(matchPlayerStats.teamId, teams.id))
      .where(
        and(
          eq(matchPlayerStats.leagueId, leagueInternalId),
          eq(matchPlayerStats.teamId, teamInternalId)
        )
      );
  }
}
