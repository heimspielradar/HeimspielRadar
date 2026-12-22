import type { Match } from './basketball.types';
import {
  computeStrengthOfSchedule,
  decodeSimulationPicks,
  encodeSimulationPicks,
  generatePredictionPicks,
  simulateLeagueStandings,
  type SimulationPicksMap,
} from './league-simulator';
import type { StandingsRow } from './league-stats.types';

function makeStanding(
  overrides: Partial<StandingsRow> & {
    rank: number;
    teamId: number;
    teamName: string;
  }
): StandingsRow {
  const wins = overrides.wins ?? 0;
  const losses = overrides.losses ?? 0;
  const games = overrides.games ?? wins + losses;
  const pointsFor = overrides.pointsFor ?? games * 70;
  const pointsAgainst = overrides.pointsAgainst ?? games * 68;

  return {
    rank: overrides.rank,
    teamId: overrides.teamId,
    teamDbbId: overrides.teamDbbId ?? overrides.teamId * 10,
    teamName: overrides.teamName,
    shortName: overrides.shortName ?? overrides.teamName.slice(0, 4),
    clubId: overrides.clubId ?? 1,
    games,
    wins,
    losses,
    points: overrides.points ?? wins * 2,
    pointsFor,
    pointsAgainst,
    diff: overrides.diff ?? pointsFor - pointsAgainst,
    ppg: games > 0 ? Number((pointsFor / games).toFixed(1)) : 0,
    oppg: games > 0 ? Number((pointsAgainst / games).toFixed(1)) : 0,
    form: overrides.form ?? [],
  };
}

function makeMatch(params: {
  id: number;
  homeId: number;
  homeName: string;
  guestId: number;
  guestName: string;
  result?: string | null;
  matchDay?: number;
}): Match {
  return {
    id: params.id,
    leagueId: 224,
    matchDay: params.matchDay ?? 1,
    kickoffDate: '2027-01-30',
    kickoffTime: '16:00',
    result: params.result ?? null,
    confirmed: Boolean(params.result),
    homeTeam: {
      id: params.homeId,
      dbbId: params.homeId * 10,
      name: params.homeName,
      shortName: params.homeName.slice(0, 4),
    },
    guestTeam: {
      id: params.guestId,
      dbbId: params.guestId * 10,
      name: params.guestName,
      shortName: params.guestName.slice(0, 4),
    },
    venue: null,
  };
}

describe('league-simulator', () => {
  const baseStandings: StandingsRow[] = [
    makeStanding({
      rank: 1,
      teamId: 1,
      teamName: 'Team Alpha',
      wins: 6,
      losses: 2,
      pointsFor: 620,
      pointsAgainst: 560,
      diff: 60,
      form: ['W', 'W', 'L', 'W', 'W'],
    }),
    makeStanding({
      rank: 2,
      teamId: 2,
      teamName: 'Team Beta',
      wins: 5,
      losses: 3,
      pointsFor: 580,
      pointsAgainst: 550,
      diff: 30,
      form: ['W', 'L', 'W', 'W', 'L'],
    }),
    makeStanding({
      rank: 3,
      teamId: 3,
      teamName: 'Team Gamma',
      wins: 3,
      losses: 5,
      pointsFor: 520,
      pointsAgainst: 570,
      diff: -50,
      form: ['L', 'L', 'W', 'L', 'L'],
    }),
  ];

  it('applies DBB head-to-head tie-breaker ahead of overall point differential', () => {
    const matches: Match[] = [
      // Beta beat Alpha in the first meeting (80:70)
      makeMatch({
        id: 100,
        homeId: 2,
        homeName: 'Team Beta',
        guestId: 1,
        guestName: 'Team Alpha',
        result: '80:70',
      }),
      // Open match: Beta beats Gamma -> Beta ties Alpha at 6-3 (12 pts)
      makeMatch({
        id: 101,
        homeId: 2,
        homeName: 'Team Beta',
        guestId: 3,
        guestName: 'Team Gamma',
        result: null,
      }),
    ];

    const sim = simulateLeagueStandings({
      baseStandings,
      matches,
      picks: { 101: { winner: 'home' } },
    });

    // Alpha has better overall diff (+60 vs +30), BUT Beta won H2H 80:70 -> Beta takes #1!
    expect(sim.standings[0].teamId).toBe(2);
    expect(sim.standings[0].rank).toBe(1);
    expect(sim.standings[0].rankDelta).toBe(1);
    expect(sim.standings[1].teamId).toBe(1);
    expect(sim.standings[1].rankDelta).toBe(-1);
  });

  it('computes Strength of Schedule for remaining open games', () => {
    const matches: Match[] = [
      makeMatch({
        id: 201,
        homeId: 3,
        homeName: 'Team Gamma',
        guestId: 1,
        guestName: 'Team Alpha',
        result: null,
      }),
      makeMatch({
        id: 202,
        homeId: 2,
        homeName: 'Team Beta',
        guestId: 3,
        guestName: 'Team Gamma',
        result: null,
      }),
    ];

    const sos = computeStrengthOfSchedule(baseStandings, matches);
    const gammaSos = sos.get(3);
    const alphaSos = sos.get(1);

    expect(gammaSos?.remainingGames).toBe(2);
    expect(gammaSos?.remainingHomeGames).toBe(1);
    expect(gammaSos?.remainingAwayGames).toBe(1);
    expect(gammaSos?.difficulty).toBe('hard'); // faces #1 (75%) and #2 (62.5%)

    expect(alphaSos?.remainingGames).toBe(1);
    expect(alphaSos?.remainingAwayGames).toBe(1);
    expect(alphaSos?.difficulty).toBe('easy'); // faces #3 (37.5%)
  });

  it('calculates best-case and worst-case rank bounds', () => {
    const matches: Match[] = [
      makeMatch({
        id: 301,
        homeId: 1,
        homeName: 'Team Alpha',
        guestId: 2,
        guestName: 'Team Beta',
        result: null,
      }),
      makeMatch({
        id: 302,
        homeId: 2,
        homeName: 'Team Beta',
        guestId: 3,
        guestName: 'Team Gamma',
        result: null,
      }),
    ];

    const sim = simulateLeagueStandings({
      baseStandings,
      matches,
      picks: {},
    });

    const alpha = sim.standings.find((s) => s.teamId === 1);
    const gamma = sim.standings.find((s) => s.teamId === 3);

    expect(alpha?.bestPossibleRank).toBe(1);
    expect(alpha?.worstPossibleRank).toBe(2);
    // Gamma has 3 wins + max 1 open game = 4 wins max -> locked at #3
    expect(gamma?.bestPossibleRank).toBe(3);
    expect(gamma?.worstPossibleRank).toBe(3);
  });

  it('generates prediction auto-fill picks for all open matches', () => {
    const matches: Match[] = [
      makeMatch({
        id: 401,
        homeId: 1,
        homeName: 'Team Alpha',
        guestId: 3,
        guestName: 'Team Gamma',
        result: null,
      }),
      makeMatch({
        id: 402,
        homeId: 3,
        homeName: 'Team Gamma',
        guestId: 1,
        guestName: 'Team Alpha',
        result: '60:80',
      }),
    ];

    const picks = generatePredictionPicks({
      overallStandings: baseStandings,
      homeStandings: baseStandings,
      awayStandings: baseStandings,
      matches,
    });

    expect(Object.keys(picks)).toEqual(['401']);
    expect(picks[401].winner).toBe('home');
  });

  it('round-trips compact URL serialization and ignores malformed tokens', () => {
    const picks: SimulationPicksMap = {
      2894587: { winner: 'home' },
      2894590: { winner: 'guest', homePts: 68, guestPts: 74 },
    };

    const encoded = encodeSimulationPicks(picks);
    expect(encoded).toBe('2894587h,2894590g68-74');

    const decoded = decodeSimulationPicks(`${encoded},invalid,9999999h`, new Set([2894587, 2894590]));
    expect(decoded).toEqual(picks);
  });
});
