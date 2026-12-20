import { computeMatchPrediction } from './match-prediction';
import type { MatchTeamPreviewInfo } from './league-stats.types';

function makeTeam(
  overrides: Partial<MatchTeamPreviewInfo> = {}
): MatchTeamPreviewInfo {
  return {
    teamId: 1,
    teamName: 'Team A',
    shortName: 'TMA',
    rank: 3,
    games: 10,
    wins: 6,
    losses: 4,
    winRatePct: 60,
    ppg: 75,
    oppg: 70,
    diff: 50,
    form: ['W', 'L', 'W', 'W', 'L'],
    ...overrides,
  };
}

describe('computeMatchPrediction', () => {
  it('returns 50/50 even prediction with sample_size reason when a team has 0 games', () => {
    const result = computeMatchPrediction({
      home: makeTeam({ teamId: 1, games: 0, wins: 0, losses: 0, winRatePct: 0 }),
      guest: makeTeam({ teamId: 2, games: 4 }),
    });

    expect(result).toEqual({
      homeWinPct: 50,
      guestWinPct: 50,
      favorite: 'even',
      reasons: [
        {
          key: 'sample_size',
          label: 'Noch zu wenig Saisonspiele für eine Prognose',
          favors: 'even',
        },
      ],
    });
  });

  it('identifies a strong home favorite and sums probabilities to 100%', () => {
    const result = computeMatchPrediction({
      home: makeTeam({
        teamId: 1,
        rank: 1,
        games: 10,
        wins: 9,
        losses: 1,
        winRatePct: 90,
        ppg: 84,
        oppg: 66,
        diff: 180,
        form: ['W', 'W', 'W', 'W', 'W'],
      }),
      guest: makeTeam({
        teamId: 2,
        rank: 8,
        games: 10,
        wins: 3,
        losses: 7,
        winRatePct: 30,
        ppg: 65,
        oppg: 77,
        diff: -120,
        form: ['L', 'L', 'W', 'L', 'L'],
      }),
      homeSplit: { games: 5, wins: 5, losses: 0 },
      guestAwaySplit: { games: 5, wins: 1, losses: 4 },
    });

    expect(result.favorite).toBe('home');
    expect(result.homeWinPct + result.guestWinPct).toBe(100);
    expect(result.homeWinPct).toBeGreaterThanOrEqual(80);
    expect(result.reasons.length).toBeGreaterThan(0);
    expect(result.reasons.length).toBeLessThanOrEqual(3);
    expect(result.reasons.every((r) => r.favors === 'home')).toBe(true);
  });

  it('identifies a strong guest favorite including away strength and H2H', () => {
    const result = computeMatchPrediction({
      home: makeTeam({
        teamId: 1,
        rank: 9,
        games: 10,
        wins: 2,
        losses: 8,
        winRatePct: 20,
        ppg: 62,
        oppg: 76,
        diff: -140,
        form: ['L', 'L', 'L', 'W', 'L'],
      }),
      guest: makeTeam({
        teamId: 2,
        rank: 2,
        games: 10,
        wins: 8,
        losses: 2,
        winRatePct: 80,
        ppg: 80,
        oppg: 67,
        diff: 130,
        form: ['W', 'W', 'W', 'W', 'L'],
      }),
      homeSplit: { games: 5, wins: 1, losses: 4 },
      guestAwaySplit: { games: 5, wins: 4, losses: 1 },
      h2hMeetings: [
        {
          matchId: 99,
          matchDay: 4,
          kickoffDate: '2026-10-20',
          homeTeamId: 2,
          homeTeamName: 'Team B',
          homeTeamShortName: 'TMB',
          guestTeamId: 1,
          guestTeamName: 'Team A',
          guestTeamShortName: 'TMA',
          result: '82:60',
          winnerTeamId: 2,
        },
      ],
    });

    expect(result.favorite).toBe('guest');
    expect(result.homeWinPct + result.guestWinPct).toBe(100);
    expect(result.guestWinPct).toBeGreaterThan(75);
    expect(result.reasons.every((r) => r.favors === 'guest')).toBe(true);
  });

  it('clamps probabilities between 5% and 95%', () => {
    const result = computeMatchPrediction({
      home: makeTeam({
        teamId: 1,
        rank: 1,
        games: 12,
        wins: 12,
        losses: 0,
        winRatePct: 100,
        ppg: 105,
        oppg: 55,
        diff: 600,
        form: ['W', 'W', 'W', 'W', 'W'],
      }),
      guest: makeTeam({
        teamId: 2,
        rank: 12,
        games: 12,
        wins: 0,
        losses: 12,
        winRatePct: 0,
        ppg: 50,
        oppg: 98,
        diff: -576,
        form: ['L', 'L', 'L', 'L', 'L'],
      }),
    });

    expect(result.homeWinPct).toBe(95);
    expect(result.guestWinPct).toBe(5);
  });
});
