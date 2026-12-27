import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { aliasedTable, and, asc, eq, gt, inArray } from 'drizzle-orm';
import {
  computeMatchPrediction,
  GlobalPlayerCompetitionSummary,
  GlobalPlayerHighlights,
  GlobalPlayerProfileResponse,
  GlobalPlayersQuery,
  GlobalPlayersResponse,
  GlobalPlayerSortMetric,
  GlobalPlayerSummary,
  LeagueBoxscoreStatusResponse,
  LeagueDashboardResponse,
  LeaguePlayersQuery,
  LeaguePlayersResponse,
  MatchBoxscorePlayerRow,
  MatchH2HMeetingSummary,
  MatchPreGamePreview,
  MatchQuarterBreakdownPoint,
  MatchStatsResponse,
  MatchTeamComparisonRow,
  MatchTeamPreviewInfo,
  PlayerDetailResponse,
  PlayerGameLogEntry,
  PlayerPercentiles,
  PlayerSeasonStatsRow,
  PlayerSortMetric,
  StandingsRow,
  SyncedLeagueCoverageItem,
  TeamRosterResponse,
} from '@heimspielradar/shared-types';
import { DRIZZLE_DB, DrizzleDb } from '../database/database.module';
import {
  leagues,
  matches,
  matchPlayerStats,
  MatchQuarterScoresRow,
  teams,
} from '../database/schema';
import { BoxscoreSyncService } from '../scraper/boxscore-sync.service';
import { LeagueStatsService, parseMatchScore } from './league-stats.service';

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

/**
 * Transforms raw DB quarter scores into cumulative quarter breakdown points (Q1-Q4 + optional OT1/OT2).
 */
export function buildQuarterBreakdown(
  quarterScores: MatchQuarterScoresRow | null | undefined
): MatchQuarterBreakdownPoint[] {
  if (!quarterScores) {
    return [];
  }

  const rawPeriods: Array<{
    label: string;
    homePts: number | null | undefined;
    guestPts: number | null | undefined;
  }> = [
    {
      label: 'Q1',
      homePts: quarterScores.homeQ1,
      guestPts: quarterScores.guestQ1,
    },
    {
      label: 'Q2',
      homePts: quarterScores.homeQ2,
      guestPts: quarterScores.guestQ2,
    },
    {
      label: 'Q3',
      homePts: quarterScores.homeQ3,
      guestPts: quarterScores.guestQ3,
    },
    {
      label: 'Q4',
      homePts: quarterScores.homeQ4,
      guestPts: quarterScores.guestQ4,
    },
    {
      label: 'OT1',
      homePts: quarterScores.homeOt1,
      guestPts: quarterScores.guestOt1,
    },
    {
      label: 'OT2',
      homePts: quarterScores.homeOt2,
      guestPts: quarterScores.guestOt2,
    },
  ];

  const points: MatchQuarterBreakdownPoint[] = [];
  let homeCum = 0;
  let guestCum = 0;

  for (const period of rawPeriods) {
    if (
      period.homePts === null ||
      period.homePts === undefined ||
      period.guestPts === null ||
      period.guestPts === undefined ||
      !Number.isFinite(period.homePts) ||
      !Number.isFinite(period.guestPts)
    ) {
      continue;
    }

    homeCum += period.homePts;
    guestCum += period.guestPts;

    points.push({
      label: period.label,
      homePts: period.homePts,
      guestPts: period.guestPts,
      homeCum,
      guestCum,
      leadDiff: homeCum - guestCum,
    });
  }

  return points;
}

function sumBoxscoreRows(rows: MatchBoxscorePlayerRow[]) {
  let twoMade = 0;
  let threeMade = 0;
  let ftMade = 0;
  let ftAtt = 0;
  let fouls = 0;
  let eff = 0;
  let rebTotal = 0;
  let assists = 0;
  let steals = 0;
  let turnovers = 0;

  for (const row of rows) {
    twoMade += row.twoMade;
    threeMade += row.threeMade;
    ftMade += row.ftMade;
    ftAtt += row.ftAtt;
    fouls += row.fouls;
    eff += row.eff;
    rebTotal += row.rebTotal ?? 0;
    assists += row.assists ?? 0;
    steals += row.steals ?? 0;
    turnovers += row.turnovers ?? 0;
  }

  return {
    twoMade,
    threeMade,
    ftMade,
    ftAtt,
    ftPct: ftAtt > 0 ? round1((ftMade / ftAtt) * 100) : 0,
    fouls,
    eff,
    rebTotal,
    assists,
    steals,
    turnovers,
  };
}

/**
 * Builds head-to-head team comparison rows from home and guest match boxscore rows.
 */
export function buildTeamComparison(
  homeRows: MatchBoxscorePlayerRow[],
  guestRows: MatchBoxscorePlayerRow[],
  hasFullScouting: boolean
): MatchTeamComparisonRow[] {
  const home = sumBoxscoreRows(homeRows);
  const guest = sumBoxscoreRows(guestRows);

  const comparison: MatchTeamComparisonRow[] = [
    {
      key: 'two',
      label: '2-Punkte Treffer',
      home: home.twoMade,
      guest: guest.twoMade,
    },
    {
      key: 'three',
      label: '3-Punkte Treffer',
      home: home.threeMade,
      guest: guest.threeMade,
    },
    {
      key: 'ft',
      label: 'Freiwürfe getroffen',
      home: home.ftMade,
      guest: guest.ftMade,
    },
    {
      key: 'ftPct',
      label: 'Freiwurfquote',
      home: home.ftPct,
      guest: guest.ftPct,
      unit: '%',
    },
    {
      key: 'fouls',
      label: 'Team-Fouls',
      home: home.fouls,
      guest: guest.fouls,
      lowerIsBetter: true,
    },
    {
      key: 'eff',
      label: 'Team-Effektivität',
      home: home.eff,
      guest: guest.eff,
    },
  ];

  if (hasFullScouting) {
    comparison.push(
      {
        key: 'reb',
        label: 'Rebounds',
        home: home.rebTotal,
        guest: guest.rebTotal,
        fullScoutingOnly: true,
      },
      {
        key: 'ast',
        label: 'Assists',
        home: home.assists,
        guest: guest.assists,
        fullScoutingOnly: true,
      },
      {
        key: 'stl',
        label: 'Steals',
        home: home.steals,
        guest: guest.steals,
        fullScoutingOnly: true,
      },
      {
        key: 'to',
        label: 'Turnovers',
        home: home.turnovers,
        guest: guest.turnovers,
        fullScoutingOnly: true,
        lowerIsBetter: true,
      }
    );
  }

  return comparison;
}

function compareBoxscoreRows(
  a: MatchBoxscorePlayerRow,
  b: MatchBoxscorePlayerRow
): number {
  if (b.pts !== a.pts) {
    return b.pts - a.pts;
  }

  if (b.eff !== a.eff) {
    return b.eff - a.eff;
  }

  return a.name.localeCompare(b.name);
}

@Injectable()
export class PlayerStatsService {
  private readonly logger = new Logger(PlayerStatsService.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: DrizzleDb | null,
    @Optional() private readonly boxscoreSyncService?: BoxscoreSyncService,
    @Optional() private readonly leagueStatsService?: LeagueStatsService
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

  /**
   * Returns match-level quarter breakdown, boxscore & team comparison for finished matches,
   * or standings & H2H pre-game preview for upcoming matches.
   */
  async getMatchStats(matchId: number): Promise<MatchStatsResponse> {
    if (!this.db) {
      throw new Error(
        'Database is not configured! Please set DATABASE_URL in .env.'
      );
    }

    const homeTeam = aliasedTable(teams, 'home_team');
    const guestTeam = aliasedTable(teams, 'guest_team');

    const [matchRecord] = await this.db
      .select({
        match: matches,
        league: leagues,
        homeTeam,
        guestTeam,
      })
      .from(matches)
      .innerJoin(leagues, eq(matches.leagueId, leagues.id))
      .innerJoin(homeTeam, eq(matches.homeTeamId, homeTeam.id))
      .innerJoin(guestTeam, eq(matches.guestTeamId, guestTeam.id))
      .where(eq(matches.id, matchId))
      .limit(1);

    if (!matchRecord) {
      throw new NotFoundException(`Match with ID ${matchId} not found`);
    }

    const { match, league } = matchRecord;
    const isFinished = parseMatchScore(match.result) !== null;

    if (isFinished) {
      let resolvedQuarterScores = match.quarterScores ?? null;

      if (!match.boxscoreSyncedAt && this.boxscoreSyncService) {
        try {
          const syncResult = await this.boxscoreSyncService.syncMatchBoxscore({
            matchId: match.id,
            leagueId: match.leagueId,
            dbbLeagueId: league.dbbId,
            leagueName: league.name,
            homeTeamId: match.homeTeamId,
            guestTeamId: match.guestTeamId,
          });

          if (syncResult?.quarterScores) {
            resolvedQuarterScores = syncResult.quarterScores;
          } else {
            const [refreshed] = await this.db
              .select({ quarterScores: matches.quarterScores })
              .from(matches)
              .where(eq(matches.id, match.id))
              .limit(1);

            if (refreshed?.quarterScores) {
              resolvedQuarterScores = refreshed.quarterScores;
            }
          }
        } catch (err) {
          this.logger.warn(
            `On-demand boxscore sync failed for match ${match.id}:`,
            err
          );
        }
      }

      const statRows = await this.db
        .select()
        .from(matchPlayerStats)
        .where(eq(matchPlayerStats.matchId, match.id));

      const hasFullScouting = statRows.some(
        (row) =>
          (row.rebTotal ?? 0) > 0 ||
          (row.assists ?? 0) > 0 ||
          (row.steals ?? 0) > 0 ||
          (row.blocks ?? 0) > 0
      );

      const mappedRows: MatchBoxscorePlayerRow[] = statRows.map((row) => {
        const isAnonymous = Boolean(row.isAnonymous || row.personId === 0);

        const name = isAnonymous
          ? 'Anonymer Spieler'
          : formatPlayerName(row.firstName, row.lastName, row.personId);

        const ftPct =
          row.ftAtt > 0 ? round1((row.ftMade / row.ftAtt) * 100) : 0;

        const mapped: MatchBoxscorePlayerRow = {
          personId: isAnonymous ? 0 : row.personId,
          name,
          jerseyNo: row.jerseyNo ?? null,
          teamId: row.teamId,
          isHome: row.teamId === match.homeTeamId,
          isAnonymous,
          pts: row.pts,
          twoMade: row.twoMade,
          threeMade: row.threeMade,
          ftMade: row.ftMade,
          ftAtt: row.ftAtt,
          ftPct,
          fouls: row.fouls,
          eff: row.eff,
        };

        if (hasFullScouting) {
          mapped.minutes = row.minutes;
          mapped.rebOff = row.rebOff;
          mapped.rebDef = row.rebDef;
          mapped.rebTotal = row.rebTotal;
          mapped.assists = row.assists;
          mapped.steals = row.steals;
          mapped.blocks = row.blocks;
          mapped.turnovers = row.turnovers;
        }

        return mapped;
      });

      const homeBoxscore = mappedRows
        .filter((row) => row.teamId === match.homeTeamId)
        .sort(compareBoxscoreRows);

      const guestBoxscore = mappedRows
        .filter((row) => row.teamId === match.guestTeamId)
        .sort(compareBoxscoreRows);

      const hasBoxscore = homeBoxscore.length > 0 || guestBoxscore.length > 0;

      const topPerformers = [
        ...homeBoxscore.slice(0, 4),
        ...guestBoxscore.slice(0, 4),
      ].sort(compareBoxscoreRows);

      const quarters = buildQuarterBreakdown(resolvedQuarterScores);

      const teamComparison = hasBoxscore
        ? buildTeamComparison(homeBoxscore, guestBoxscore, hasFullScouting)
        : [];

      return {
        matchId: match.id,
        leagueId: match.leagueId,
        isFinished: true,
        hasBoxscore,
        hasFullScouting,
        quarters,
        teamComparison,
        homeBoxscore,
        guestBoxscore,
        topPerformers,
        preGamePreview: null,
      };
    }

    let preGamePreview: MatchPreGamePreview | null = null;

    if (this.leagueStatsService) {
      try {
        const dashboard = await this.leagueStatsService.getLeagueDashboard(
          match.leagueId
        );

        preGamePreview = this.buildPreGamePreview(
          matchRecord.homeTeam,
          matchRecord.guestTeam,
          dashboard
        );
      } catch (err) {
        this.logger.warn(
          `Failed to build pre-game preview for match ${match.id}:`,
          err
        );
      }
    }

    return {
      matchId: match.id,
      leagueId: match.leagueId,
      isFinished: false,
      hasBoxscore: false,
      hasFullScouting: false,
      quarters: [],
      teamComparison: [],
      homeBoxscore: [],
      guestBoxscore: [],
      topPerformers: [],
      preGamePreview,
    };
  }

  private buildPreGamePreview(
    homeTeam: ResolvedTeam,
    guestTeam: ResolvedTeam,
    dashboard: LeagueDashboardResponse
  ): MatchPreGamePreview {
    const findStanding = (
      team: ResolvedTeam,
      rows: StandingsRow[]
    ): StandingsRow | null =>
      rows.find(
        (row) =>
          row.teamId === team.id ||
          (team.dbbId > 0 && row.teamDbbId === team.dbbId)
      ) ?? null;

    const toPreviewInfo = (
      team: ResolvedTeam,
      standing: StandingsRow | null
    ): MatchTeamPreviewInfo => {
      const games = standing?.games ?? 0;
      const wins = standing?.wins ?? 0;
      const losses = standing?.losses ?? 0;

      return {
        teamId: team.id,
        teamName: team.name,
        shortName: team.shortName || standing?.shortName || team.name,
        rank: standing?.rank ?? null,
        games,
        wins,
        losses,
        winRatePct: games > 0 ? Math.round((wins / games) * 100) : 0,
        ppg: standing?.ppg ?? 0,
        oppg: standing?.oppg ?? 0,
        diff: standing?.diff ?? 0,
        form: standing?.form ?? [],
      };
    };

    const h2hMeetings: MatchH2HMeetingSummary[] = dashboard.matches
      .filter((m) => {
        const isBetweenTeams =
          (m.homeTeam.id === homeTeam.id && m.guestTeam.id === guestTeam.id) ||
          (m.homeTeam.id === guestTeam.id && m.guestTeam.id === homeTeam.id);

        return isBetweenTeams && parseMatchScore(m.result) !== null;
      })
      .sort((a, b) => {
        const dateA = a.kickoffDate ?? '';
        const dateB = b.kickoffDate ?? '';

        if (dateA !== dateB) {
          return dateB.localeCompare(dateA);
        }

        if (b.matchDay !== a.matchDay) {
          return b.matchDay - a.matchDay;
        }

        return b.id - a.id;
      })
      .map((m) => {
        const score = parseMatchScore(m.result);
        let winnerTeamId: number | null = null;

        if (score) {
          if (score.homePts > score.guestPts) {
            winnerTeamId = m.homeTeam.id;
          } else if (score.guestPts > score.homePts) {
            winnerTeamId = m.guestTeam.id;
          }
        }

        return {
          matchId: m.id,
          matchDay: m.matchDay,
          kickoffDate: m.kickoffDate ?? null,
          homeTeamId: m.homeTeam.id,
          homeTeamName: m.homeTeam.name,
          homeTeamShortName: m.homeTeam.shortName || m.homeTeam.name,
          guestTeamId: m.guestTeam.id,
          guestTeamName: m.guestTeam.name,
          guestTeamShortName: m.guestTeam.shortName || m.guestTeam.name,
          result:
            m.result ?? (score ? `${score.homePts}:${score.guestPts}` : ''),
          winnerTeamId,
        };
      });

    const home = toPreviewInfo(
      homeTeam,
      findStanding(homeTeam, dashboard.standings.overall)
    );

    const guest = toPreviewInfo(
      guestTeam,
      findStanding(guestTeam, dashboard.standings.overall)
    );

    const homeSplitRow = findStanding(homeTeam, dashboard.standings.home);

    const guestAwaySplitRow = findStanding(
      guestTeam,
      dashboard.standings.away
    );

    const prediction = computeMatchPrediction({
      home,
      guest,
      homeSplit: homeSplitRow
        ? {
            games: homeSplitRow.games,
            wins: homeSplitRow.wins,
            losses: homeSplitRow.losses,
          }
        : null,
      guestAwaySplit: guestAwaySplitRow
        ? {
            games: guestAwaySplitRow.games,
            wins: guestAwaySplitRow.wins,
            losses: guestAwaySplitRow.losses,
          }
        : null,
      h2hMeetings,
    });

    return {
      home,
      guest,
      h2hMeetings,
      prediction,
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

  private getGlobalPlayerSortValue(
    player: GlobalPlayerSummary,
    metric: GlobalPlayerSortMetric
  ): number {
    switch (metric) {
      case 'games':
        return player.games;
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

  private aggregateGlobalRows(
    rows: Array<{
      matchId: number;
      leagueId: number;
      leagueName: string;
      teamId: number;
      teamName: string;
      teamShortName: string | null;
      personId: number;
      firstName: string | null;
      lastName: string | null;
      jerseyNo: string | null;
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
    }>
  ): GlobalPlayerSummary[] {
    interface GlobalAcc {
      personId: number;
      firstName: string | null;
      lastName: string | null;
      jerseyNo: string | null;
      teamLeagueCounts: Map<
        string,
        {
          teamId: number;
          teamName: string;
          teamShortName: string;
          leagueId: number;
          leagueName: string;
          count: number;
        }
      >;
      leagueIds: Set<number>;
      games: number;
      pts: number;
      twoMade: number;
      threeMade: number;
      ftMade: number;
      ftAtt: number;
      fouls: number;
      eff: number;
      rebTotal: number;
      assists: number;
      steals: number;
      blocks: number;
      turnovers: number;
      hasFullScouting: boolean;
    }

    const byPerson = new Map<number, GlobalAcc>();

    for (const r of rows) {
      let acc = byPerson.get(r.personId);

      if (!acc) {
        acc = {
          personId: r.personId,
          firstName: r.firstName,
          lastName: r.lastName,
          jerseyNo: r.jerseyNo,
          teamLeagueCounts: new Map(),
          leagueIds: new Set(),
          games: 0,
          pts: 0,
          twoMade: 0,
          threeMade: 0,
          ftMade: 0,
          ftAtt: 0,
          fouls: 0,
          eff: 0,
          rebTotal: 0,
          assists: 0,
          steals: 0,
          blocks: 0,
          turnovers: 0,
          hasFullScouting: false,
        };

        byPerson.set(r.personId, acc);
      }

      if (!acc.firstName && r.firstName) {
        acc.firstName = r.firstName;
      }

      if (!acc.lastName && r.lastName) {
        acc.lastName = r.lastName;
      }

      if (!acc.jerseyNo && r.jerseyNo) {
        acc.jerseyNo = r.jerseyNo;
      }

      const tlKey = `${r.leagueId}:${r.teamId}`;
      const existingTl = acc.teamLeagueCounts.get(tlKey);

      if (existingTl) {
        existingTl.count += 1;
      } else {
        acc.teamLeagueCounts.set(tlKey, {
          teamId: r.teamId,
          teamName: r.teamName,
          teamShortName: r.teamShortName || r.teamName.slice(0, 6),
          leagueId: r.leagueId,
          leagueName: r.leagueName,
          count: 1,
        });
      }

      acc.leagueIds.add(r.leagueId);
      acc.games += 1;
      acc.pts += r.pts;
      acc.twoMade += r.twoMade;
      acc.threeMade += r.threeMade;
      acc.ftMade += r.ftMade;
      acc.ftAtt += r.ftAtt;
      acc.fouls += r.fouls;
      acc.eff += r.eff;
      acc.rebTotal += r.rebTotal;
      acc.assists += r.assists;
      acc.steals += r.steals;
      acc.blocks += r.blocks;
      acc.turnovers += r.turnovers;

      if (r.rebTotal > 0 || r.assists > 0 || r.steals > 0 || r.blocks > 0) {
        acc.hasFullScouting = true;
      }
    }

    const summaries: GlobalPlayerSummary[] = [];

    for (const acc of byPerson.values()) {
      const sortedTls = [...acc.teamLeagueCounts.values()].sort(
        (a, b) => b.count - a.count
      );

      const primary = sortedTls[0];

      if (!primary) {
        continue;
      }

      const fullName = [acc.firstName, acc.lastName]
        .filter((s) => Boolean(s && s.trim()))
        .join(' ')
        .trim();

      const g = acc.games;
      const ftPct = acc.ftAtt > 0 ? Number(((acc.ftMade / acc.ftAtt) * 100).toFixed(1)) : 0;

      const summary: GlobalPlayerSummary = {
        personId: acc.personId,
        name: fullName || `Spieler #${acc.personId}`,
        jerseyNo: acc.jerseyNo,
        primaryTeamId: primary.teamId,
        primaryTeamName: primary.teamName,
        primaryTeamShortName: primary.teamShortName,
        primaryLeagueId: primary.leagueId,
        primaryLeagueName: primary.leagueName,
        competitionsCount: acc.leagueIds.size,
        games: g,
        pts: acc.pts,
        ppg: g > 0 ? Number((acc.pts / g).toFixed(1)) : 0,
        twoMade: acc.twoMade,
        threeMade: acc.threeMade,
        threePg: g > 0 ? Number((acc.threeMade / g).toFixed(1)) : 0,
        ftMade: acc.ftMade,
        ftAtt: acc.ftAtt,
        ftPct,
        fouls: acc.fouls,
        foulsPg: g > 0 ? Number((acc.fouls / g).toFixed(1)) : 0,
        eff: acc.eff,
        effPg: g > 0 ? Number((acc.eff / g).toFixed(1)) : 0,
        hasFullScouting: acc.hasFullScouting,
      };

      if (acc.hasFullScouting && g > 0) {
        summary.rpg = Number((acc.rebTotal / g).toFixed(1));
        summary.apg = Number((acc.assists / g).toFixed(1));
        summary.spg = Number((acc.steals / g).toFixed(1));
        summary.bpg = Number((acc.blocks / g).toFixed(1));
        summary.tpg = Number((acc.turnovers / g).toFixed(1));
      }

      summaries.push(summary);
    }

    return summaries;
  }

  /**
   * Global player search & leaderboard across all synced boxscores (excludes anonymous rows).
   */
  async searchGlobalPlayers(
    query: GlobalPlayersQuery = {}
  ): Promise<GlobalPlayersResponse> {
    if (!this.db) {
      return {
        players: [],
        totalMatched: 0,
        totalCachedPlayers: 0,
        totalCachedLeagues: 0,
        totalCachedMatches: 0,
        syncedLeagues: [],
      };
    }

    const conditions = [
      eq(matchPlayerStats.isAnonymous, false),
      gt(matchPlayerStats.personId, 0),
    ];

    if (query.leagueId && Number.isFinite(query.leagueId) && query.leagueId > 0) {
      conditions.push(eq(matchPlayerStats.leagueId, query.leagueId));
    }

    if (query.teamId && Number.isFinite(query.teamId) && query.teamId > 0) {
      conditions.push(eq(matchPlayerStats.teamId, query.teamId));
    }

    const rawRows = await this.db
      .select({
        matchId: matchPlayerStats.matchId,
        leagueId: matchPlayerStats.leagueId,
        leagueName: leagues.name,
        teamId: matchPlayerStats.teamId,
        teamName: teams.name,
        teamShortName: teams.shortName,
        personId: matchPlayerStats.personId,
        firstName: matchPlayerStats.firstName,
        lastName: matchPlayerStats.lastName,
        jerseyNo: matchPlayerStats.jerseyNo,
        pts: matchPlayerStats.pts,
        twoMade: matchPlayerStats.twoMade,
        threeMade: matchPlayerStats.threeMade,
        ftMade: matchPlayerStats.ftMade,
        ftAtt: matchPlayerStats.ftAtt,
        fouls: matchPlayerStats.fouls,
        eff: matchPlayerStats.eff,
        minutes: matchPlayerStats.minutes,
        rebTotal: matchPlayerStats.rebTotal,
        assists: matchPlayerStats.assists,
        steals: matchPlayerStats.steals,
        blocks: matchPlayerStats.blocks,
        turnovers: matchPlayerStats.turnovers,
      })
      .from(matchPlayerStats)
      .innerJoin(teams, eq(matchPlayerStats.teamId, teams.id))
      .innerJoin(leagues, eq(matchPlayerStats.leagueId, leagues.id))
      .where(and(...conditions));

    // Compute coverage metrics from all loaded rows
    const matchIds = new Set<number>();

    const leaguePlayersMap = new Map<
      number,
      { leagueName: string; personIds: Set<number> }
    >();

    for (const r of rawRows) {
      matchIds.add(r.matchId);
      let entry = leaguePlayersMap.get(r.leagueId);

      if (!entry) {
        entry = { leagueName: r.leagueName, personIds: new Set() };
        leaguePlayersMap.set(r.leagueId, entry);
      }

      entry.personIds.add(r.personId);
    }

    const syncedLeagues: SyncedLeagueCoverageItem[] = [
      ...leaguePlayersMap.entries(),
    ]
      .map(([leagueId, info]) => ({
        leagueId,
        leagueName: info.leagueName,
        playerCount: info.personIds.size,
      }))
      .sort((a, b) => b.playerCount - a.playerCount);

    const allSummaries = this.aggregateGlobalRows(rawRows);
    const totalCachedPlayers = allSummaries.length;

    const search = query.q?.trim().toLowerCase() ?? '';
    const minGames = query.minGames && query.minGames > 0 ? query.minGames : 1;

    let filtered = allSummaries.filter((p) => {
      if (p.games < minGames) {
        return false;
      }

      if (!search) {
        return true;
      }

      return (
        p.name.toLowerCase().includes(search) ||
        p.primaryTeamName.toLowerCase().includes(search) ||
        p.primaryLeagueName.toLowerCase().includes(search)
      );
    });

    const sortBy: GlobalPlayerSortMetric = query.sortBy ?? 'ppg';
    const sortDir = query.sortDir === 'asc' ? 1 : -1;

    filtered = filtered.sort((a, b) => {
      const diff =
        this.getGlobalPlayerSortValue(a, sortBy) -
        this.getGlobalPlayerSortValue(b, sortBy);

      if (diff !== 0) {
        return diff * sortDir;
      }

      return b.pts - a.pts;
    });

    const totalMatched = filtered.length;
    const limit = Math.min(Math.max(query.limit ?? 80, 1), 250);

    return {
      players: filtered.slice(0, limit),
      totalMatched,
      totalCachedPlayers,
      totalCachedLeagues: syncedLeagues.length,
      totalCachedMatches: matchIds.size,
      syncedLeagues,
    };
  }

  /**
   * Batch summary lookup for followed players & comparison tray.
   */
  async getPlayersSummary(personIds: number[]): Promise<GlobalPlayerSummary[]> {
    const cleanIds = [...new Set(personIds.filter((id) => Number.isFinite(id) && id > 0))].slice(
      0,
      25
    );

    if (!this.db || cleanIds.length === 0) {
      return [];
    }

    const rawRows = await this.db
      .select({
        matchId: matchPlayerStats.matchId,
        leagueId: matchPlayerStats.leagueId,
        leagueName: leagues.name,
        teamId: matchPlayerStats.teamId,
        teamName: teams.name,
        teamShortName: teams.shortName,
        personId: matchPlayerStats.personId,
        firstName: matchPlayerStats.firstName,
        lastName: matchPlayerStats.lastName,
        jerseyNo: matchPlayerStats.jerseyNo,
        pts: matchPlayerStats.pts,
        twoMade: matchPlayerStats.twoMade,
        threeMade: matchPlayerStats.threeMade,
        ftMade: matchPlayerStats.ftMade,
        ftAtt: matchPlayerStats.ftAtt,
        fouls: matchPlayerStats.fouls,
        eff: matchPlayerStats.eff,
        minutes: matchPlayerStats.minutes,
        rebTotal: matchPlayerStats.rebTotal,
        assists: matchPlayerStats.assists,
        steals: matchPlayerStats.steals,
        blocks: matchPlayerStats.blocks,
        turnovers: matchPlayerStats.turnovers,
      })
      .from(matchPlayerStats)
      .innerJoin(teams, eq(matchPlayerStats.teamId, teams.id))
      .innerJoin(leagues, eq(matchPlayerStats.leagueId, leagues.id))
      .where(
        and(
          eq(matchPlayerStats.isAnonymous, false),
          inArray(matchPlayerStats.personId, cleanIds)
        )
      );

    const summaries = this.aggregateGlobalRows(rawRows);
    const byId = new Map(summaries.map((s) => [s.personId, s]));
    const ordered: GlobalPlayerSummary[] = [];

    for (const id of cleanIds) {
      const hit = byId.get(id);

      if (hit) {
        ordered.push(hit);
      }
    }

    return ordered;
  }

  /**
   * Canonical cross-competition player profile (/api/players/:personId?leagueId=).
   */
  async getGlobalPlayerProfile(
    personId: number,
    leagueId?: number | null
  ): Promise<GlobalPlayerProfileResponse> {
    if (!this.db) {
      throw new NotFoundException(`Player ${personId} not found`);
    }

    const homeTeamAlias = aliasedTable(teams, 'home_t');
    const guestTeamAlias = aliasedTable(teams, 'guest_t');

    const rows = await this.db
      .select({
        matchId: matchPlayerStats.matchId,
        leagueId: matchPlayerStats.leagueId,
        leagueName: leagues.name,
        teamId: matchPlayerStats.teamId,
        teamName: teams.name,
        teamShortName: teams.shortName,
        personId: matchPlayerStats.personId,
        firstName: matchPlayerStats.firstName,
        lastName: matchPlayerStats.lastName,
        jerseyNo: matchPlayerStats.jerseyNo,
        pts: matchPlayerStats.pts,
        twoMade: matchPlayerStats.twoMade,
        threeMade: matchPlayerStats.threeMade,
        ftMade: matchPlayerStats.ftMade,
        ftAtt: matchPlayerStats.ftAtt,
        fouls: matchPlayerStats.fouls,
        eff: matchPlayerStats.eff,
        minutes: matchPlayerStats.minutes,
        rebTotal: matchPlayerStats.rebTotal,
        assists: matchPlayerStats.assists,
        steals: matchPlayerStats.steals,
        blocks: matchPlayerStats.blocks,
        turnovers: matchPlayerStats.turnovers,
        matchDay: matches.matchDay,
        kickoffDate: matches.kickoffDate,
        result: matches.result,
        homeTeamId: matches.homeTeamId,
        guestTeamId: matches.guestTeamId,
        homeTeamName: homeTeamAlias.name,
        homeTeamShortName: homeTeamAlias.shortName,
        guestTeamName: guestTeamAlias.name,
        guestTeamShortName: guestTeamAlias.shortName,
      })
      .from(matchPlayerStats)
      .innerJoin(matches, eq(matchPlayerStats.matchId, matches.id))
      .innerJoin(teams, eq(matchPlayerStats.teamId, teams.id))
      .innerJoin(leagues, eq(matchPlayerStats.leagueId, leagues.id))
      .innerJoin(homeTeamAlias, eq(matches.homeTeamId, homeTeamAlias.id))
      .innerJoin(guestTeamAlias, eq(matches.guestTeamId, guestTeamAlias.id))
      .where(
        and(
          eq(matchPlayerStats.personId, personId),
          eq(matchPlayerStats.isAnonymous, false)
        )
      )
      .orderBy(asc(matches.kickoffDate), asc(matches.matchDay));

    if (rows.length === 0) {
      throw new NotFoundException(`Player ${personId} not found`);
    }

    // Build competition pills across all leagues/cups
    const compMap = new Map<
      number,
      {
        leagueId: number;
        leagueName: string;
        teamId: number;
        teamName: string;
        teamShortName: string;
        games: number;
        pts: number;
        threeMade: number;
        ftMade: number;
        ftAtt: number;
        eff: number;
      }
    >();

    for (const r of rows) {
      let comp = compMap.get(r.leagueId);

      if (!comp) {
        comp = {
          leagueId: r.leagueId,
          leagueName: r.leagueName,
          teamId: r.teamId,
          teamName: r.teamName,
          teamShortName: r.teamShortName || r.teamName.slice(0, 6),
          games: 0,
          pts: 0,
          threeMade: 0,
          ftMade: 0,
          ftAtt: 0,
          eff: 0,
        };

        compMap.set(r.leagueId, comp);
      }

      comp.games += 1;
      comp.pts += r.pts;
      comp.threeMade += r.threeMade;
      comp.ftMade += r.ftMade;
      comp.ftAtt += r.ftAtt;
      comp.eff += r.eff;
    }

    const competitions: GlobalPlayerCompetitionSummary[] = [
      ...compMap.values(),
    ]
      .map((c) => ({
        leagueId: c.leagueId,
        leagueName: c.leagueName,
        teamId: c.teamId,
        teamName: c.teamName,
        teamShortName: c.teamShortName,
        isCup: /pokal|cup/i.test(c.leagueName),
        games: c.games,
        pts: c.pts,
        ppg: c.games > 0 ? Number((c.pts / c.games).toFixed(1)) : 0,
        threePg: c.games > 0 ? Number((c.threeMade / c.games).toFixed(1)) : 0,
        ftPct: c.ftAtt > 0 ? Number(((c.ftMade / c.ftAtt) * 100).toFixed(1)) : 0,
        effPg: c.games > 0 ? Number((c.eff / c.games).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.games - a.games);

    const selectedLeagueId =
      leagueId != null && compMap.has(leagueId) ? leagueId : null;

    const scopedRows =
      selectedLeagueId != null
        ? rows.filter((r) => r.leagueId === selectedLeagueId)
        : rows;

    const aggregated = this.aggregateGlobalRows(scopedRows);
    const stats = aggregated[0];

    if (!stats) {
      throw new NotFoundException(`Player ${personId} not found`);
    }

    // Build season highlights & gameLog
    let highPts = 0;
    let highPtsMatchId: number | null = null;
    let highPtsOpponent: string | null = null;
    let highThree = 0;
    let highEff = 0;
    let doubleDigitGames = 0;
    let perfectFtGames = 0;

    const gameLog: GlobalPlayerProfileResponse['gameLog'] = scopedRows.map(
      (r) => {
        const isHome = r.teamId === r.homeTeamId;
        const opponentTeamId = isHome ? r.guestTeamId : r.homeTeamId;
        const opponentName = isHome ? r.guestTeamName : r.homeTeamName;

        const opponentShortName = isHome
          ? r.guestTeamShortName || r.guestTeamName.slice(0, 6)
          : r.homeTeamShortName || r.homeTeamName.slice(0, 6);

        const parsedScore = parseMatchScore(r.result);
        let teamOutcome: 'W' | 'L' | null = null;
        let teamScore: number | null = null;
        let oppScore: number | null = null;

        if (parsedScore) {
          teamScore = isHome ? parsedScore.homePts : parsedScore.guestPts;
          oppScore = isHome ? parsedScore.guestPts : parsedScore.homePts;
          teamOutcome = teamScore >= oppScore ? 'W' : 'L';
        }

        if (r.pts > highPts) {
          highPts = r.pts;
          highPtsMatchId = r.matchId;
          highPtsOpponent = opponentName;
        }

        if (r.threeMade > highThree) {
          highThree = r.threeMade;
        }

        if (r.eff > highEff) {
          highEff = r.eff;
        }

        if (r.pts >= 10) {
          doubleDigitGames += 1;
        }

        if (r.ftAtt >= 3 && r.ftMade === r.ftAtt) {
          perfectFtGames += 1;
        }

        const entry: GlobalPlayerProfileResponse['gameLog'][number] = {
          matchId: r.matchId,
          leagueId: r.leagueId,
          leagueName: r.leagueName,
          matchDay: r.matchDay,
          kickoffDate: r.kickoffDate,
          opponentTeamId,
          opponentName,
          opponentShortName,
          isHome,
          teamScore,
          oppScore,
          result: r.result ?? null,
          teamOutcome,
          pts: r.pts,
          twoMade: r.twoMade,
          threeMade: r.threeMade,
          ftMade: r.ftMade,
          ftAtt: r.ftAtt,
          fouls: r.fouls,
          eff: r.eff,
        };

        if (stats.hasFullScouting) {
          entry.min = r.minutes;
          entry.reb = r.rebTotal;
          entry.ast = r.assists;
          entry.stl = r.steals;
          entry.blk = r.blocks;
          entry.to = r.turnovers;
        }

        return entry;
      }
    );

    const highlights: GlobalPlayerHighlights = {
      highPts,
      highPtsMatchId,
      highPtsOpponent,
      highThree,
      highEff,
      doubleDigitGames,
      perfectFtGames,
    };

    // Compute league percentiles using selected league or primary league
    let percentiles: PlayerPercentiles | null = null;
    const pctLeagueId = selectedLeagueId ?? stats.primaryLeagueId;

    try {
      const leagueDetail = await this.getPlayerDetail(pctLeagueId, personId);
      percentiles = leagueDetail.percentiles;
    } catch {
      percentiles = null;
    }

    return {
      personId: stats.personId,
      name: stats.name,
      jerseyNo: stats.jerseyNo,
      selectedLeagueId,
      primaryTeamId: stats.primaryTeamId,
      primaryTeamName: stats.primaryTeamName,
      primaryLeagueId: stats.primaryLeagueId,
      primaryLeagueName: stats.primaryLeagueName,
      competitions,
      stats,
      highlights,
      percentiles,
      gameLog,
      hasFullScouting: stats.hasFullScouting,
    };
  }

  /**
   * Triggers background boxscore sync for a league from the Players Hub.
   */
  async enqueueLeagueBoxscoresForPlayers(
    leagueId: number
  ): Promise<LeagueBoxscoreStatusResponse | null> {
    if (!this.db || !this.boxscoreSyncService) {
      return null;
    }

    const league = await this.db.query.leagues.findFirst({
      where: eq(leagues.id, leagueId),
    });

    if (!league) {
      throw new NotFoundException(`League ${leagueId} not found`);
    }

    return this.boxscoreSyncService.enqueueLeagueBoxscoreSync(league.dbbId);
  }
}
