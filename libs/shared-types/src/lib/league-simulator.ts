import type { Match } from './basketball.types';
import type {
  FormResult,
  MatchH2HMeetingSummary,
  MatchTeamPreviewInfo,
  StandingsRow,
} from './league-stats.types';
import { computeMatchPrediction } from './match-prediction';

export type SimulatedWinnerSide = 'home' | 'guest';

export interface SimulatedMatchPick {
  winner: SimulatedWinnerSide;
  homePts?: number | null;
  guestPts?: number | null;
}

export type SimulationPicksMap = Record<number, SimulatedMatchPick>;

export type ScheduleDifficulty = 'easy' | 'medium' | 'hard';

export interface StrengthOfScheduleSummary {
  teamId: number;
  remainingGames: number;
  remainingHomeGames: number;
  remainingAwayGames: number;
  avgOpponentWinPct: number;
  avgOpponentRank: number;
  difficulty: ScheduleDifficulty;
}

export interface SimulatedStandingsRow extends StandingsRow {
  originalRank: number;
  rankDelta: number;
  simulatedGamesAdded: number;
  bestPossibleRank: number;
  worstPossibleRank: number;
  sos: StrengthOfScheduleSummary;
}

export interface SimulateLeagueInput {
  baseStandings: StandingsRow[];
  matches: Match[];
  picks: SimulationPicksMap;
}

export interface SimulateLeagueResult {
  standings: SimulatedStandingsRow[];
  totalOpenMatches: number;
  pickedCount: number;
}

interface InternalGameResult {
  homeTeamId: number;
  guestTeamId: number;
  winner: SimulatedWinnerSide;
  homePts: number | null;
  guestPts: number | null;
}

interface InternalTeamAccumulator {
  teamId: number;
  teamDbbId: number;
  teamName: string;
  shortName?: string | null;
  clubId?: number | null;
  originalRank: number;
  games: number;
  wins: number;
  losses: number;
  points: number;
  pointsFor: number;
  pointsAgainst: number;
  diff: number;
  form: FormResult[];
  simulatedGamesAdded: number;
}

export function parseMatchScore(
  result?: string | null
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

export function isMatchOpenForSimulation(match: Match): boolean {
  if (match.isWithdrawn || match.isCancelled) {
    return false;
  }

  return parseMatchScore(match.result) === null;
}

function resolveTeamKey(matchTeamId: number | undefined | null): number | null {
  return matchTeamId != null && Number.isFinite(matchTeamId) && matchTeamId > 0
    ? matchTeamId
    : null;
}

function buildAccumulatorsFromBase(
  baseStandings: StandingsRow[]
): Map<number, InternalTeamAccumulator> {
  const map = new Map<number, InternalTeamAccumulator>();

  for (const row of baseStandings) {
    const key = row.teamId ?? row.teamDbbId;

    map.set(key, {
      teamId: key,
      teamDbbId: row.teamDbbId,
      teamName: row.teamName,
      shortName: row.shortName ?? null,
      clubId: row.clubId ?? null,
      originalRank: row.rank,
      games: row.games,
      wins: row.wins,
      losses: row.losses,
      points: row.points,
      pointsFor: row.pointsFor,
      pointsAgainst: row.pointsAgainst,
      diff: row.diff,
      form: [...row.form],
      simulatedGamesAdded: 0,
    });
  }

  return map;
}

function applyGameToAccumulators(
  map: Map<number, InternalTeamAccumulator>,
  game: InternalGameResult,
  isSimulated: boolean
): void {
  const home = map.get(game.homeTeamId);
  const guest = map.get(game.guestTeamId);

  if (!home || !guest) {
    return;
  }

  home.games += 1;
  guest.games += 1;

  if (isSimulated) {
    home.simulatedGamesAdded += 1;
    guest.simulatedGamesAdded += 1;
  }

  if (game.winner === 'home') {
    home.wins += 1;
    home.points += 2;
    guest.losses += 1;
    home.form.push('W');
    guest.form.push('L');
  } else {
    guest.wins += 1;
    guest.points += 2;
    home.losses += 1;
    home.form.push('L');
    guest.form.push('W');
  }

  if (
    game.homePts != null &&
    game.guestPts != null &&
    Number.isFinite(game.homePts) &&
    Number.isFinite(game.guestPts)
  ) {
    home.pointsFor += game.homePts;
    home.pointsAgainst += game.guestPts;
    home.diff = home.pointsFor - home.pointsAgainst;

    guest.pointsFor += game.guestPts;
    guest.pointsAgainst += game.homePts;
    guest.diff = guest.pointsFor - guest.pointsAgainst;
  }
}

/**
 * Sorts teams using official DBB / FIBA tie-breaker order:
 * 1. Table points (2 per win) & wins
 * 2. Head-to-head sub-table among tied teams (H2H wins -> H2H point diff -> H2H points scored)
 * 3. Overall point differential -> overall points scored -> alphabetical name
 */
function sortWithDbbTieBreaker(
  teamsList: InternalTeamAccumulator[],
  allGames: InternalGameResult[]
): InternalTeamAccumulator[] {
  // Group by (points, wins)
  const groups = new Map<string, InternalTeamAccumulator[]>();

  for (const team of teamsList) {
    const key = `${team.points}|${team.wins}`;
    const existing = groups.get(key);

    if (existing) {
      existing.push(team);
    } else {
      groups.set(key, [team]);
    }
  }

  const sortedGroupKeys = [...groups.keys()].sort((a, b) => {
    const [ptsA, winsA] = a.split('|').map(Number);
    const [ptsB, winsB] = b.split('|').map(Number);

    if (ptsB !== ptsA) {
      return ptsB - ptsA;
    }

    return winsB - winsA;
  });

  const result: InternalTeamAccumulator[] = [];

  for (const key of sortedGroupKeys) {
    const tied = groups.get(key) ?? [];

    if (tied.length <= 1) {
      result.push(...tied);
      continue;
    }

    const tiedIds = new Set(tied.map((t) => t.teamId));

    const h2hStats = new Map<
      number,
      { wins: number; diff: number; pointsFor: number }
    >();

    for (const id of tiedIds) {
      h2hStats.set(id, { wins: 0, diff: 0, pointsFor: 0 });
    }

    for (const game of allGames) {
      if (!tiedIds.has(game.homeTeamId) || !tiedIds.has(game.guestTeamId)) {
        continue;
      }

      const homeH2h = h2hStats.get(game.homeTeamId);
      const guestH2h = h2hStats.get(game.guestTeamId);

      if (!homeH2h || !guestH2h) {
        continue;
      }

      if (game.winner === 'home') {
        homeH2h.wins += 1;
      } else {
        guestH2h.wins += 1;
      }

      if (game.homePts != null && game.guestPts != null) {
        homeH2h.pointsFor += game.homePts;
        homeH2h.diff += game.homePts - game.guestPts;

        guestH2h.pointsFor += game.guestPts;
        guestH2h.diff += game.guestPts - game.homePts;
      }
    }

    tied.sort((a, b) => {
      const ha = h2hStats.get(a.teamId);
      const hb = h2hStats.get(b.teamId);

      if (ha && hb) {
        if (hb.wins !== ha.wins) {
          return hb.wins - ha.wins;
        }

        if (hb.diff !== ha.diff) {
          return hb.diff - ha.diff;
        }

        if (hb.pointsFor !== ha.pointsFor) {
          return hb.pointsFor - ha.pointsFor;
        }
      }

      if (b.diff !== a.diff) {
        return b.diff - a.diff;
      }

      if (b.pointsFor !== a.pointsFor) {
        return b.pointsFor - a.pointsFor;
      }

      return a.teamName.localeCompare(b.teamName, 'de');
    });

    result.push(...tied);
  }

  return result;
}

export function computeStrengthOfSchedule(
  baseStandings: StandingsRow[],
  matches: Match[]
): Map<number, StrengthOfScheduleSummary> {
  const standingByTeamId = new Map<number, StandingsRow>();

  for (const row of baseStandings) {
    const key = row.teamId ?? row.teamDbbId;
    standingByTeamId.set(key, row);
  }

  const accMap = new Map<
    number,
    {
      remainingGames: number;
      remainingHomeGames: number;
      remainingAwayGames: number;
      oppWinPctSum: number;
      oppRankSum: number;
      oppCount: number;
    }
  >();

  for (const row of baseStandings) {
    const key = row.teamId ?? row.teamDbbId;

    accMap.set(key, {
      remainingGames: 0,
      remainingHomeGames: 0,
      remainingAwayGames: 0,
      oppWinPctSum: 0,
      oppRankSum: 0,
      oppCount: 0,
    });
  }

  const fallbackRank = Math.max(1, Math.ceil(baseStandings.length / 2));

  for (const match of matches) {
    if (!isMatchOpenForSimulation(match)) {
      continue;
    }

    const homeId = resolveTeamKey(match.homeTeam?.id);
    const guestId = resolveTeamKey(match.guestTeam?.id);

    if (!homeId || !guestId) {
      continue;
    }

    const homeAcc = accMap.get(homeId);
    const guestAcc = accMap.get(guestId);
    const homeStanding = standingByTeamId.get(homeId);
    const guestStanding = standingByTeamId.get(guestId);

    if (homeAcc) {
      homeAcc.remainingGames += 1;
      homeAcc.remainingHomeGames += 1;

      const oppWinPct =
        guestStanding && guestStanding.games > 0
          ? (guestStanding.wins / guestStanding.games) * 100
          : 50;

      homeAcc.oppWinPctSum += oppWinPct;
      homeAcc.oppRankSum += guestStanding?.rank ?? fallbackRank;
      homeAcc.oppCount += 1;
    }

    if (guestAcc) {
      guestAcc.remainingGames += 1;
      guestAcc.remainingAwayGames += 1;

      const oppWinPct =
        homeStanding && homeStanding.games > 0
          ? (homeStanding.wins / homeStanding.games) * 100
          : 50;

      guestAcc.oppWinPctSum += oppWinPct;
      guestAcc.oppRankSum += homeStanding?.rank ?? fallbackRank;
      guestAcc.oppCount += 1;
    }
  }

  const result = new Map<number, StrengthOfScheduleSummary>();

  for (const [teamId, acc] of accMap.entries()) {
    const avgOpponentWinPct =
      acc.oppCount > 0 ? Number((acc.oppWinPctSum / acc.oppCount).toFixed(1)) : 0;

    const avgOpponentRank =
      acc.oppCount > 0 ? Number((acc.oppRankSum / acc.oppCount).toFixed(1)) : 0;

    let difficulty: ScheduleDifficulty = 'medium';

    if (acc.oppCount === 0 || avgOpponentWinPct <= 42) {
      difficulty = 'easy';
    } else if (avgOpponentWinPct >= 58) {
      difficulty = 'hard';
    }

    result.set(teamId, {
      teamId,
      remainingGames: acc.remainingGames,
      remainingHomeGames: acc.remainingHomeGames,
      remainingAwayGames: acc.remainingAwayGames,
      avgOpponentWinPct,
      avgOpponentRank,
      difficulty,
    });
  }

  return result;
}

interface TeamRankBounds {
  bestPossibleRank: number;
  worstPossibleRank: number;
}

function computeRankBoundsForTeam(
  targetTeamId: number,
  baseAccumulators: Map<number, InternalTeamAccumulator>,
  playedAndPickedGames: InternalGameResult[],
  unpickedOpenMatches: Match[]
): TeamRankBounds {
  const cloneAccs = (): Map<number, InternalTeamAccumulator> => {
    const copy = new Map<number, InternalTeamAccumulator>();

    for (const [id, acc] of baseAccumulators.entries()) {
      copy.set(id, {
        ...acc,
        form: [...acc.form],
      });
    }

    return copy;
  };

  // Best case: target wins all remaining games; in other games, the lower-wins team wins
  const bestAccs = cloneAccs();
  const bestGames: InternalGameResult[] = [...playedAndPickedGames];

  for (const match of unpickedOpenMatches) {
    const homeId = resolveTeamKey(match.homeTeam?.id);
    const guestId = resolveTeamKey(match.guestTeam?.id);

    if (!homeId || !guestId) {
      continue;
    }

    let winner: SimulatedWinnerSide;
    let homePts: number | null = null;
    let guestPts: number | null = null;

    if (homeId === targetTeamId) {
      winner = 'home';
      homePts = 85;
      guestPts = 70;
    } else if (guestId === targetTeamId) {
      winner = 'guest';
      homePts = 70;
      guestPts = 85;
    } else {
      const homeWins = bestAccs.get(homeId)?.wins ?? 0;
      const guestWins = bestAccs.get(guestId)?.wins ?? 0;
      winner = homeWins <= guestWins ? 'home' : 'guest';
    }

    const g: InternalGameResult = {
      homeTeamId: homeId,
      guestTeamId: guestId,
      winner,
      homePts,
      guestPts,
    };

    bestGames.push(g);
    applyGameToAccumulators(bestAccs, g, true);
  }

  const bestSorted = sortWithDbbTieBreaker([...bestAccs.values()], bestGames);
  const bestIndex = bestSorted.findIndex((t) => t.teamId === targetTeamId);

  // Worst case: target loses all remaining games; in other games, the higher-wins team wins
  const worstAccs = cloneAccs();
  const worstGames: InternalGameResult[] = [...playedAndPickedGames];

  for (const match of unpickedOpenMatches) {
    const homeId = resolveTeamKey(match.homeTeam?.id);
    const guestId = resolveTeamKey(match.guestTeam?.id);

    if (!homeId || !guestId) {
      continue;
    }

    let winner: SimulatedWinnerSide;
    let homePts: number | null = null;
    let guestPts: number | null = null;

    if (homeId === targetTeamId) {
      winner = 'guest';
      homePts = 70;
      guestPts = 85;
    } else if (guestId === targetTeamId) {
      winner = 'home';
      homePts = 85;
      guestPts = 70;
    } else {
      const homeWins = worstAccs.get(homeId)?.wins ?? 0;
      const guestWins = worstAccs.get(guestId)?.wins ?? 0;
      winner = homeWins >= guestWins ? 'home' : 'guest';
    }

    const g: InternalGameResult = {
      homeTeamId: homeId,
      guestTeamId: guestId,
      winner,
      homePts,
      guestPts,
    };

    worstGames.push(g);
    applyGameToAccumulators(worstAccs, g, true);
  }

  const worstSorted = sortWithDbbTieBreaker([...worstAccs.values()], worstGames);
  const worstIndex = worstSorted.findIndex((t) => t.teamId === targetTeamId);

  const fallbackRank = baseAccumulators.get(targetTeamId)?.originalRank ?? 1;
  const bestPossibleRank = bestIndex >= 0 ? bestIndex + 1 : fallbackRank;
  const worstPossibleRank = worstIndex >= 0 ? worstIndex + 1 : fallbackRank;

  return {
    bestPossibleRank: Math.min(bestPossibleRank, worstPossibleRank),
    worstPossibleRank: Math.max(bestPossibleRank, worstPossibleRank),
  };
}

/**
 * Simulates a league standings table given real played matches + user-picked outcomes
 * for open matches, applying official DBB tie-breaker rules, Strength of Schedule,
 * and Best/Worst-Case rank bounds.
 */
export function simulateLeagueStandings(
  input: SimulateLeagueInput
): SimulateLeagueResult {
  const { baseStandings, matches, picks } = input;
  const accumulators = buildAccumulatorsFromBase(baseStandings);
  const sosMap = computeStrengthOfSchedule(baseStandings, matches);

  const allGames: InternalGameResult[] = [];
  const openMatches: Match[] = [];
  const unpickedOpenMatches: Match[] = [];
  let pickedCount = 0;

  for (const match of matches) {
    const homeId = resolveTeamKey(match.homeTeam?.id);
    const guestId = resolveTeamKey(match.guestTeam?.id);

    if (!homeId || !guestId) {
      continue;
    }

    const parsed = parseMatchScore(match.result);

    if (parsed) {
      allGames.push({
        homeTeamId: homeId,
        guestTeamId: guestId,
        winner: parsed.homePts >= parsed.guestPts ? 'home' : 'guest',
        homePts: parsed.homePts,
        guestPts: parsed.guestPts,
      });

      continue;
    }

    openMatches.push(match);
    const pick = picks[match.id];

    if (!pick) {
      unpickedOpenMatches.push(match);
      continue;
    }

    pickedCount += 1;

    let winner = pick.winner;

    if (
      pick.homePts != null &&
      pick.guestPts != null &&
      Number.isFinite(pick.homePts) &&
      Number.isFinite(pick.guestPts) &&
      pick.homePts !== pick.guestPts
    ) {
      winner = pick.homePts > pick.guestPts ? 'home' : 'guest';
    }

    const simGame: InternalGameResult = {
      homeTeamId: homeId,
      guestTeamId: guestId,
      winner,
      homePts: pick.homePts ?? null,
      guestPts: pick.guestPts ?? null,
    };

    allGames.push(simGame);
    applyGameToAccumulators(accumulators, simGame, true);
  }

  const sorted = sortWithDbbTieBreaker([...accumulators.values()], allGames);

  const standings: SimulatedStandingsRow[] = sorted.map((acc, index) => {
    const rank = index + 1;

    const bounds = computeRankBoundsForTeam(
      acc.teamId,
      accumulators,
      allGames,
      unpickedOpenMatches
    );

    const sos = sosMap.get(acc.teamId) ?? {
      teamId: acc.teamId,
      remainingGames: 0,
      remainingHomeGames: 0,
      remainingAwayGames: 0,
      avgOpponentWinPct: 0,
      avgOpponentRank: 0,
      difficulty: 'easy' as const,
    };

    return {
      rank,
      originalRank: acc.originalRank,
      rankDelta: acc.originalRank - rank,
      simulatedGamesAdded: acc.simulatedGamesAdded,
      bestPossibleRank: bounds.bestPossibleRank,
      worstPossibleRank: bounds.worstPossibleRank,
      sos,
      teamId: acc.teamId,
      teamDbbId: acc.teamDbbId,
      teamName: acc.teamName,
      shortName: acc.shortName ?? null,
      clubId: acc.clubId ?? null,
      games: acc.games,
      wins: acc.wins,
      losses: acc.losses,
      points: acc.points,
      pointsFor: acc.pointsFor,
      pointsAgainst: acc.pointsAgainst,
      diff: acc.diff,
      ppg: acc.games > 0 ? Number((acc.pointsFor / acc.games).toFixed(1)) : 0,
      oppg:
        acc.games > 0 ? Number((acc.pointsAgainst / acc.games).toFixed(1)) : 0,
      form: acc.form.slice(-5),
    };
  });

  return {
    standings,
    totalOpenMatches: openMatches.length,
    pickedCount,
  };
}

function toPreviewInfo(row: StandingsRow): MatchTeamPreviewInfo {
  const winRatePct =
    row.games > 0 ? Number(((row.wins / row.games) * 100).toFixed(1)) : 0;

  return {
    teamId: row.teamId ?? row.teamDbbId,
    teamName: row.teamName,
    shortName: row.shortName ?? row.teamName.slice(0, 6),
    rank: row.rank,
    games: row.games,
    wins: row.wins,
    losses: row.losses,
    winRatePct,
    diff: row.diff,
    ppg: row.ppg,
    oppg: row.oppg,
    form: row.form,
  };
}

/**
 * Generates deterministic 1-click picks for all open matches using computeMatchPrediction.
 */
export function generatePredictionPicks(params: {
  overallStandings: StandingsRow[];
  homeStandings: StandingsRow[];
  awayStandings: StandingsRow[];
  matches: Match[];
}) {
  const { overallStandings, homeStandings, awayStandings, matches } = params;

  const overallById = new Map<number, StandingsRow>();
  const homeById = new Map<number, StandingsRow>();
  const awayById = new Map<number, StandingsRow>();

  for (const row of overallStandings) {
    overallById.set(row.teamId ?? row.teamDbbId, row);
  }

  for (const row of homeStandings) {
    homeById.set(row.teamId ?? row.teamDbbId, row);
  }

  for (const row of awayStandings) {
    awayById.set(row.teamId ?? row.teamDbbId, row);
  }

  const picks: SimulationPicksMap = {};

  for (const match of matches) {
    if (!isMatchOpenForSimulation(match)) {
      continue;
    }

    const homeId = resolveTeamKey(match.homeTeam?.id);
    const guestId = resolveTeamKey(match.guestTeam?.id);

    if (!homeId || !guestId) {
      continue;
    }

    const homeRow = overallById.get(homeId);
    const guestRow = overallById.get(guestId);

    if (!homeRow || !guestRow) {
      picks[match.id] = { winner: 'home' };
      continue;
    }

    const h2hMeetings: MatchH2HMeetingSummary[] = [];

    for (const prev of matches) {
      const prevHome = resolveTeamKey(prev.homeTeam?.id);
      const prevGuest = resolveTeamKey(prev.guestTeam?.id);
      const score = parseMatchScore(prev.result);

      if (!score || !prevHome || !prevGuest) {
        continue;
      }

      if (
        (prevHome === homeId && prevGuest === guestId) ||
        (prevHome === guestId && prevGuest === homeId)
      ) {
        const winnerTeamId =
          score.homePts > score.guestPts
            ? prevHome
            : score.guestPts > score.homePts
              ? prevGuest
              : null;

        h2hMeetings.push({
          matchId: prev.id,
          matchDay: prev.matchDay ?? 0,
          kickoffDate: prev.kickoffDate ?? null,
          homeTeamId: prevHome,
          homeTeamName: prev.homeTeam?.name ?? '',
          homeTeamShortName:
            prev.homeTeam?.shortName ?? prev.homeTeam?.name?.slice(0, 6) ?? '',
          guestTeamId: prevGuest,
          guestTeamName: prev.guestTeam?.name ?? '',
          guestTeamShortName:
            prev.guestTeam?.shortName ?? prev.guestTeam?.name?.slice(0, 6) ?? '',
          result: prev.result ?? '',
          winnerTeamId,
        });
      }
    }

    const homeSplitRow = homeById.get(homeId);
    const guestAwayRow = awayById.get(guestId);

    const prediction = computeMatchPrediction({
      home: toPreviewInfo(homeRow),
      guest: toPreviewInfo(guestRow),
      homeSplit: homeSplitRow
        ? {
            games: homeSplitRow.games,
            wins: homeSplitRow.wins,
            losses: homeSplitRow.losses,
          }
        : null,
      guestAwaySplit: guestAwayRow
        ? {
            games: guestAwayRow.games,
            wins: guestAwayRow.wins,
            losses: guestAwayRow.losses,
          }
        : null,
      h2hMeetings,
    });

    picks[match.id] = {
      winner: prediction.homeWinPct >= 50 ? 'home' : 'guest',
    };
  }

  return picks;
}

/**
 * Compact URL-safe serialization for `?sim=...`:
 * e.g. "2894587h,2894590g72-81"
 */
export function encodeSimulationPicks(picks: SimulationPicksMap): string {
  const entries = Object.entries(picks)
    .map(([idStr, pick]) => ({ id: Number.parseInt(idStr, 10), pick }))
    .filter(({ id }) => Number.isFinite(id) && id > 0)
    .sort((a, b) => a.id - b.id);

  if (entries.length === 0) {
    return '';
  }

  return entries
    .map(({ id, pick }) => {
      const side = pick.winner === 'guest' ? 'g' : 'h';

      if (
        pick.homePts != null &&
        pick.guestPts != null &&
        Number.isFinite(pick.homePts) &&
        Number.isFinite(pick.guestPts) &&
        pick.homePts >= 0 &&
        pick.guestPts >= 0
      ) {
        return `${id}${side}${Math.round(pick.homePts)}-${Math.round(pick.guestPts)}`;
      }

      return `${id}${side}`;
    })
    .join(',');
}

/**
 * Decodes a `?sim=...` query param string back into a SimulationPicksMap.
 * Invalid tokens are safely ignored.
 */
export function decodeSimulationPicks(
  raw?: string | null,
  allowedMatchIds?: Set<number>
) {
  const picks: SimulationPicksMap = {};

  if (!raw) {
    return picks;
  }

  const tokens = raw.split(',').slice(0, 200);

  for (const token of tokens) {
    const match = token.trim().match(/^(\d+)([hg])(?:(\d{1,3})-(\d{1,3}))?$/);

    if (!match) {
      continue;
    }

    const matchId = Number.parseInt(match[1], 10);

    if (!Number.isFinite(matchId) || matchId <= 0) {
      continue;
    }

    if (allowedMatchIds && !allowedMatchIds.has(matchId)) {
      continue;
    }

    let winner: SimulatedWinnerSide = match[2] === 'g' ? 'guest' : 'home';
    let homePts: number | null = null;
    let guestPts: number | null = null;

    if (match[3] !== undefined && match[4] !== undefined) {
      homePts = Number.parseInt(match[3], 10);
      guestPts = Number.parseInt(match[4], 10);

      if (homePts > guestPts) {
        winner = 'home';
      } else if (guestPts > homePts) {
        winner = 'guest';
      }
    }

    picks[matchId] =
      homePts !== null && guestPts !== null
        ? { winner, homePts, guestPts }
        : { winner };
  }

  return picks;
}
