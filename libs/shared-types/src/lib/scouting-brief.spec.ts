import type {
  PlayerSeasonStatsRow,
  TeamDetailResponse,
} from './league-stats.types';
import {
  buildOpponentScoutingBrief,
  formatScoutingBriefWhatsAppText,
} from './scouting-brief';

function makeTeamDetail(): TeamDetailResponse {
  return {
    league: {
      id: 224,
      dbbId: 55489,
      name: 'BBW4 Kreisliga Mitte',
      seasonId: 2026,
      seasonName: '2026/2027',
    },
    team: {
      id: 1269,
      dbbId: 461190,
      name: 'VfL Sindelfingen 3',
      shortName: 'Sifi3',
      clubId: 100,
    },
    standing: {
      rank: 3,
      teamId: 1269,
      teamDbbId: 461190,
      teamName: 'VfL Sindelfingen 3',
      shortName: 'Sifi3',
      games: 8,
      wins: 5,
      losses: 3,
      points: 10,
      pointsFor: 584,
      pointsAgainst: 544,
      diff: 40,
      ppg: 73.0,
      oppg: 68.0,
      form: ['W', 'W', 'W', 'L', 'W'],
    },
    homeStanding: {
      rank: 2,
      teamId: 1269,
      teamDbbId: 461190,
      teamName: 'VfL Sindelfingen 3',
      games: 4,
      wins: 4,
      losses: 0,
      points: 8,
      pointsFor: 310,
      pointsAgainst: 250,
      diff: 60,
      ppg: 77.5,
      oppg: 62.5,
      form: ['W', 'W', 'W', 'W'],
    },
    awayStanding: {
      rank: 6,
      teamId: 1269,
      teamDbbId: 461190,
      teamName: 'VfL Sindelfingen 3',
      games: 4,
      wins: 1,
      losses: 3,
      points: 2,
      pointsFor: 274,
      pointsAgainst: 294,
      diff: -20,
      ppg: 68.5,
      oppg: 73.5,
      form: ['L', 'W', 'L', 'L'],
    },
    shootingStats: {
      teamId: 1269,
      teamDbbId: 461190,
      teamName: 'VfL Sindelfingen 3',
      shortName: 'Sifi3',
      games: 8,
      pts: 584,
      twoMade: 140,
      threeMade: 72, // 9.0/g -> 37% of points
      ftMade: 88,
      ftAtt: 160, // 55% FT
      ftPct: 55.0,
      fouls: 164, // 20.5/g
      foulsPg: 20.5,
      eff: 520,
      effPg: 65.0,
      hasFullScouting: false,
    },
    leagueAverages: {
      ppg: 68.0,
      oppg: 68.0,
      ftPct: 64.0,
      threePg: 5.5,
      foulsPg: 17.0,
    },
    hasFullScouting: false,
    margins: [],
    matches: [],
    competitions: [],
    rankHistory: [],
    quarterStats: {
      sampleSize: 6,
      quarters: [
        { label: 'Q1', ptsFor: 21.5, ptsAgainst: 16.0, diff: 5.5 },
        { label: 'Q2', ptsFor: 18.0, ptsAgainst: 17.5, diff: 0.5 },
        { label: 'Q3', ptsFor: 14.5, ptsAgainst: 19.0, diff: -4.5 },
        { label: 'Q4', ptsFor: 19.0, ptsAgainst: 15.5, diff: 3.5 },
      ],
      firstHalfDiff: 6.0,
      secondHalfDiff: -1.0,
    },
    records: {
      currentStreak: { type: 'W', count: 3 },
      longestWinStreak: 3,
      longestLossStreak: 2,
      biggestWin: null,
      closestLoss: null,
      crunchTimeWins: 1,
      crunchTimeLosses: 1,
      avgMargin: 5.0,
    },
    allCompetitionMatches: [],
  };
}

function makeRoster(): PlayerSeasonStatsRow[] {
  return [
    {
      personId: 101,
      name: 'Max Mustermann',
      jerseyNo: '7',
      teamId: 1269,
      teamName: 'VfL Sindelfingen 3',
      teamShortName: 'Sifi3',
      games: 8,
      pts: 176,
      ppg: 22.0,
      twoMade: 44,
      threeMade: 24,
      threePg: 3.0,
      ftMade: 16,
      ftAtt: 24,
      ftPct: 66.7,
      fouls: 18,
      foulsPg: 2.3,
      eff: 150,
      effPg: 18.8,
    },
    {
      personId: 102,
      name: 'Lukas Beispiel',
      jerseyNo: '14',
      teamId: 1269,
      teamName: 'VfL Sindelfingen 3',
      teamShortName: 'Sifi3',
      games: 7,
      pts: 98,
      ppg: 14.0,
      twoMade: 38,
      threeMade: 2,
      threePg: 0.3,
      ftMade: 16,
      ftAtt: 30,
      ftPct: 53.3,
      fouls: 26,
      foulsPg: 3.7,
      eff: 84,
      effPg: 12.0,
    },
  ];
}

describe('scouting-brief', () => {
  it('derives top threat players, quarter tendencies, and coach gameplan hints', () => {
    const brief = buildOpponentScoutingBrief({
      teamDetail: makeTeamDetail(),
      rosterPlayers: makeRoster(),
      opponentName: 'SV Pfrondorf',
      kickoffLabel: 'So, 30.01. · 16:00 Uhr',
      isTeamHome: false,
    });

    expect(brief.topScorers).toHaveLength(2);
    expect(brief.topScorers[0].name).toBe('Max Mustermann');
    expect(brief.topShooter?.name).toBe('Max Mustermann');
    expect(brief.foulPronePlayer?.name).toBe('Lukas Beispiel');
    expect(brief.quarterTendency.strongest?.label).toBe('Q1');
    expect(brief.quarterTendency.weakest?.label).toBe('Q3');

    const hintIds = brief.gameplanHints.map((h) => h.id);
    expect(hintIds).toContain('three-point-threat');
    expect(hintIds).toContain('go-to-scorer');
    expect(hintIds).toContain('weak-quarter');
  });

  it('formats a clean WhatsApp briefing message with deep link', () => {
    const brief = buildOpponentScoutingBrief({
      teamDetail: makeTeamDetail(),
      rosterPlayers: makeRoster(),
      opponentName: 'SV Pfrondorf',
      kickoffLabel: 'So, 30.01. · 16:00 Uhr',
      isTeamHome: false,
    });

    const msg = formatScoutingBriefWhatsAppText(
      brief,
      'https://heimspielradar.app/matches/2894587#scouting'
    );

    expect(msg).toContain('SCOUTING-REPORT: VfL Sindelfingen 3');
    expect(msg).toContain('#7 Max Mustermann – 22.0 PPG');
    expect(msg).toContain('Q1 (+5.5)');
    expect(msg).toContain('Q3 (-4.5)');
    expect(msg).toContain('https://heimspielradar.app/matches/2894587#scouting');
  });
});
