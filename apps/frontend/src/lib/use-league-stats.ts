import * as React from 'react';
import {
  calculateDistanceKm,
  computeMatchPrediction,
  type BoxscoreSyncQueueStatus,
  type CrossTableCell,
  type FormResult,
  type LeagueAverages,
  type LeagueBoxscoreStatusResponse,
  type LeagueDashboardResponse,
  type LeaguePlayersQuery,
  type LeaguePlayersResponse,
  type LeaguesQuery,
  type LeagueSummary,
  type Match,
  type MatchBoxscorePlayerRow,
  type MatchH2HMeetingSummary,
  type MatchPreGamePreview,
  type MatchQuarterBreakdownPoint,
  type MatchStatsResponse,
  type MatchTeamComparisonRow,
  type MatchTeamPreviewInfo,
  type PlayerDetailResponse,
  type PlayerGameLogEntry,
  type PlayerPercentiles,
  type PlayerSeasonStatsRow,
  type PlayerSortMetric,
  type RankHistoryEntry,
  type RankHistoryPoint,
  type StandingsRow,
  type TeamCompetitionInfo,
  type TeamDetailResponse,
  type TeamGameMargin,
  type TeamMatchSnippet,
  type TeamQuarterAverage,
  type TeamQuarterStats,
  type TeamRecordHighlight,
  type TeamRecordsAndStreaks,
  type TeamRosterResponse,
  type TeamShootingStats,
  type TeamsQuery,
  type TeamSummary,
  type TeamSummaryStanding,
} from '@heimspielradar/shared-types';
import { getSampleLeagues, getSampleMatches } from './sample-matches';

function parseScore(result?: string | null): [number, number] | null {
  if (!result) {
    return null;
  }

  const parts = result.split(':');

  if (parts.length !== 2) {
    return null;
  }

  const home = Number.parseInt(parts[0].trim(), 10);
  const guest = Number.parseInt(parts[1].trim(), 10);

  if (!Number.isFinite(home) || !Number.isFinite(guest)) {
    return null;
  }

  return [home, guest];
}

function buildSampleDirectory(options?: LeaguesQuery): LeagueSummary[] {
  const leagues = getSampleLeagues();
  const matches = getSampleMatches();
  const queryText = options?.q?.trim().toLowerCase() ?? '';

  const hasGeo =
    options?.lat != null &&
    options?.lng != null &&
    Number.isFinite(options.lat) &&
    Number.isFinite(options.lng);

  const results: LeagueSummary[] = [];

  for (const league of leagues) {
    const leagueMatches = matches.filter((m) => m.leagueId === league.id);
    let nearestDistanceKm: number | null = null;

    if (hasGeo && options?.lat != null && options?.lng != null) {
      for (const match of leagueMatches) {
        if (
          match.venue?.latitude != null &&
          match.venue?.longitude != null
        ) {
          const dist = calculateDistanceKm(
            options.lat,
            options.lng,
            match.venue.latitude,
            match.venue.longitude,
          );

          if (nearestDistanceKm === null || dist < nearestDistanceKm) {
            nearestDistanceKm = Number(dist.toFixed(1));
          }
        }
      }
    }

    if (queryText.length > 0) {
      const teamNames: string[] = [];

      for (const match of leagueMatches) {
        teamNames.push(match.homeTeam.name, match.guestTeam.name);
      }

      const haystack = [
        league.name,
        league.verbandName,
        league.akName,
        league.skName,
        league.geschlecht,
        ...teamNames,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(queryText)) {
        continue;
      }
    }

    if (
      hasGeo &&
      options?.radiusKm != null &&
      nearestDistanceKm !== null &&
      nearestDistanceKm > options.radiusKm
    ) {
      continue;
    }

    results.push({
      ...league,
      nearestDistanceKm,
      matchCount: leagueMatches.length,
    });
  }

  return results;
}

interface SampleTeamSeed {
  id: number;
  dbbId: number;
  name: string;
  shortName: string;
  wins: number;
  losses: number;
  ppg: number;
  oppg: number;
  form: FormResult[];
}

function buildSampleDashboard(leagueId: number): LeagueDashboardResponse {
  const sampleLeagues = getSampleLeagues();
  const sampleMatches = getSampleMatches();

  const foundLeague =
    sampleLeagues.find((l) => l.id === leagueId) ?? sampleLeagues[0];

  const league = {
    ...foundLeague,
    id: leagueId,
  };

  const leagueMatches = sampleMatches.filter((m) => m.leagueId === foundLeague.id);
  const teamMap = new Map<number, { id: number; dbbId: number; name: string; shortName: string }>();

  for (const match of leagueMatches) {
    teamMap.set(match.homeTeam.id, {
      id: match.homeTeam.id,
      dbbId: match.homeTeam.dbbId,
      name: match.homeTeam.name,
      shortName: match.homeTeam.shortName ?? match.homeTeam.name.slice(0, 6),
    });
    teamMap.set(match.guestTeam.id, {
      id: match.guestTeam.id,
      dbbId: match.guestTeam.dbbId,
      name: match.guestTeam.name,
      shortName: match.guestTeam.shortName ?? match.guestTeam.name.slice(0, 6),
    });
  }

  const baseTeams = Array.from(teamMap.values());

  if (baseTeams.length < 4) {
    const fallbackTeams = [
      { id: 11, dbbId: 4011, name: 'MTV Stuttgart 1843 1', shortName: 'MTV 1' },
      { id: 12, dbbId: 4012, name: 'BBC Stuttgart 1', shortName: 'BBC 1' },
      { id: 13, dbbId: 4013, name: 'SV Möhringen 1', shortName: 'SVM 1' },
      { id: 14, dbbId: 4014, name: 'TSG Schwäbisch Hall 1', shortName: 'SHA 1' },
      { id: 17, dbbId: 4017, name: 'VfL Waiblingen 1', shortName: 'WAI 1' },
      { id: 18, dbbId: 4018, name: 'TSV Künzelsau', shortName: 'KÜN' },
    ];

    for (const ft of fallbackTeams) {
      if (!teamMap.has(ft.id)) {
        baseTeams.push(ft);
      }
    }
  }

  const seedTemplates: Array<{
    wins: number;
    losses: number;
    ppg: number;
    oppg: number;
    form: FormResult[];
  }> = [
    { wins: 9, losses: 1, ppg: 83.4, oppg: 66.2, form: ['W', 'W', 'W', 'L', 'W'] },
    { wins: 8, losses: 2, ppg: 79.8, oppg: 69.1, form: ['W', 'L', 'W', 'W', 'W'] },
    { wins: 7, losses: 3, ppg: 76.5, oppg: 71.0, form: ['W', 'W', 'L', 'W', 'L'] },
    { wins: 5, losses: 5, ppg: 72.1, oppg: 73.4, form: ['L', 'W', 'W', 'L', 'L'] },
    { wins: 4, losses: 6, ppg: 68.7, oppg: 74.8, form: ['L', 'L', 'W', 'L', 'W'] },
    { wins: 3, losses: 7, ppg: 65.2, oppg: 77.5, form: ['L', 'W', 'L', 'L', 'L'] },
    { wins: 2, losses: 8, ppg: 62.4, oppg: 80.2, form: ['L', 'L', 'L', 'W', 'L'] },
    { wins: 2, losses: 8, ppg: 60.1, oppg: 82.9, form: ['L', 'L', 'L', 'L', 'W'] },
  ];

  const seeds: SampleTeamSeed[] = baseTeams.map((team, idx) => {
    const tpl = seedTemplates[idx % seedTemplates.length];

    return {
      ...team,
      ...tpl,
    };
  });

  const overall: StandingsRow[] = [];
  const home: StandingsRow[] = [];
  const away: StandingsRow[] = [];
  const teamStats: TeamShootingStats[] = [];
  const rankHistory: RankHistoryEntry[] = [];

  for (let i = 0; i < seeds.length; i++) {
    const t = seeds[i];
    const games = t.wins + t.losses;
    const pointsFor = Math.round(t.ppg * games);
    const pointsAgainst = Math.round(t.oppg * games);

    overall.push({
      rank: i + 1,
      teamId: t.id,
      teamDbbId: t.dbbId,
      teamName: t.name,
      shortName: t.shortName,
      games,
      wins: t.wins,
      losses: t.losses,
      points: t.wins * 2,
      pointsFor,
      pointsAgainst,
      diff: pointsFor - pointsAgainst,
      ppg: t.ppg,
      oppg: t.oppg,
      form: t.form,
    });

    const homeGames = Math.ceil(games / 2);
    const homeWins = Math.min(homeGames, Math.ceil(t.wins * 0.6));
    const homeLosses = homeGames - homeWins;
    const homePf = Math.round((t.ppg + 3.5) * homeGames);
    const homePa = Math.round((t.oppg - 2.5) * homeGames);

    home.push({
      rank: i + 1,
      teamId: t.id,
      teamDbbId: t.dbbId,
      teamName: t.name,
      shortName: t.shortName,
      games: homeGames,
      wins: homeWins,
      losses: homeLosses,
      points: homeWins * 2,
      pointsFor: homePf,
      pointsAgainst: homePa,
      diff: homePf - homePa,
      ppg: Number((homePf / homeGames).toFixed(1)),
      oppg: Number((homePa / homeGames).toFixed(1)),
      form: t.form.slice(0, 3),
    });

    const awayGames = Math.max(1, games - homeGames);
    const awayWins = Math.max(0, t.wins - homeWins);
    const awayLosses = Math.max(0, awayGames - awayWins);
    const awayPf = Math.max(10, pointsFor - homePf);
    const awayPa = Math.max(10, pointsAgainst - homePa);

    away.push({
      rank: i + 1,
      teamId: t.id,
      teamDbbId: t.dbbId,
      teamName: t.name,
      shortName: t.shortName,
      games: awayGames,
      wins: awayWins,
      losses: awayLosses,
      points: awayWins * 2,
      pointsFor: awayPf,
      pointsAgainst: awayPa,
      diff: awayPf - awayPa,
      ppg: Number((awayPf / awayGames).toFixed(1)),
      oppg: Number((awayPa / awayGames).toFixed(1)),
      form: t.form.slice(-3),
    });

    const threeMade = Math.round((5.2 + (seeds.length - i) * 0.45) * games);
    const ftMade = Math.round((12.5 + (i % 3) * 1.4) * games);
    const ftAtt = Math.round(ftMade / (0.64 + (seeds.length - i) * 0.015));
    const twoPts = Math.max(20, pointsFor - threeMade * 3 - ftMade);
    const twoMade = Math.round(twoPts / 2);
    const fouls = Math.round((16.5 + (i % 4) * 1.3) * games);
    const effPg = Number((t.ppg - t.oppg + 72).toFixed(1));

    teamStats.push({
      teamId: t.id,
      teamDbbId: t.dbbId,
      teamName: t.name,
      shortName: t.shortName,
      games,
      pts: pointsFor,
      twoMade,
      threeMade,
      ftMade,
      ftAtt,
      ftPct: Number(((ftMade / Math.max(1, ftAtt)) * 100).toFixed(1)),
      fouls,
      foulsPg: Number((fouls / games).toFixed(1)),
      eff: Math.round(effPg * games),
      effPg,
      hasFullScouting: false,
    });

    const ranks = [1, 2, 3, 4, 5, 6].map((md) => {
      const jitter = ((md + i) % 3) - 1;
      const computed = Math.max(1, Math.min(seeds.length, i + 1 + (md === 6 ? 0 : jitter)));

      return { matchDay: md, rank: computed };
    });

    rankHistory.push({
      teamId: t.id,
      teamDbbId: t.dbbId,
      teamName: t.name,
      shortName: t.shortName,
      ranks,
    });
  }

  home.sort((a, b) => (b.points !== a.points ? b.points - a.points : b.diff - a.diff));
  away.sort((a, b) => (b.points !== a.points ? b.points - a.points : b.diff - a.diff));

  for (let idx = 0; idx < home.length; idx++) {
    home[idx].rank = idx + 1;
  }

  for (let idx = 0; idx < away.length; idx++) {
    away[idx].rank = idx + 1;
  }

  const crossTable: Record<string, Record<string, CrossTableCell[]>> = {};

  for (const m of leagueMatches) {
    const homeKey = String(m.homeTeam.id);
    const guestKey = String(m.guestTeam.id);
    const parsed = parseScore(m.result);

    if (!crossTable[homeKey]) {
      crossTable[homeKey] = {};
    }

    if (!crossTable[homeKey][guestKey]) {
      crossTable[homeKey][guestKey] = [];
    }

    crossTable[homeKey][guestKey].push({
      matchId: m.id,
      result: m.result ?? null,
      confirmed: m.confirmed,
      kickoffDate: m.kickoffDate,
      homePts: parsed ? parsed[0] : null,
      guestPts: parsed ? parsed[1] : null,
    });
  }

  const avgPpg =
    overall.reduce((sum, r) => sum + r.ppg, 0) / Math.max(1, overall.length);

  const avgOppg =
    overall.reduce((sum, r) => sum + r.oppg, 0) / Math.max(1, overall.length);

  const avgFtPct =
    teamStats.reduce((sum, r) => sum + r.ftPct, 0) / Math.max(1, teamStats.length);

  const avgThreePg =
    teamStats.reduce((sum, r) => sum + r.threeMade / Math.max(1, r.games), 0) /
    Math.max(1, teamStats.length);

  const avgFoulsPg =
    teamStats.reduce((sum, r) => sum + r.foulsPg, 0) /
    Math.max(1, teamStats.length);

  const averages: LeagueAverages = {
    ppg: Number(avgPpg.toFixed(1)),
    oppg: Number(avgOppg.toFixed(1)),
    ftPct: Number(avgFtPct.toFixed(1)),
    threePg: Number(avgThreePg.toFixed(1)),
    foulsPg: Number(avgFoulsPg.toFixed(1)),
  };

  return {
    league,
    dbbStandingsUrl: `https://www.basketball-bund.net/index.jsp?Action=102&liga_id=${league.dbbId}`,
    totalMatchDays: 14,
    currentMatchDay: 6,
    standings: {
      overall,
      home,
      away,
    },
    averages,
    rankHistory,
    teamStats,
    hasFullScouting: false,
    matches: leagueMatches,
    crossTable,
  };
}

function computeSampleRecords(margins: TeamGameMargin[]): TeamRecordsAndStreaks {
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

  let longestWinStreak = 0;
  let longestLossStreak = 0;
  let activeWin = 0;
  let activeLoss = 0;
  let crunchTimeWins = 0;
  let crunchTimeLosses = 0;
  let marginSum = 0;
  let biggestWin: TeamRecordHighlight | null = null;
  let closestLoss: TeamRecordHighlight | null = null;

  for (const g of margins) {
    marginSum += g.margin;

    if (g.result === 'W') {
      activeWin += 1;
      activeLoss = 0;

      if (activeWin > longestWinStreak) {
        longestWinStreak = activeWin;
      }

      if (Math.abs(g.margin) <= 5) {
        crunchTimeWins += 1;
      }

      if (!biggestWin || g.margin > biggestWin.margin) {
        biggestWin = {
          matchId: g.matchId,
          matchDay: g.matchDay,
          kickoffDate: g.kickoffDate,
          opponentTeamId: g.opponentTeamId,
          opponentName: g.opponentName,
          opponentShortName: g.opponentShortName,
          isHome: g.isHome,
          ptsFor: g.ptsFor,
          ptsAgainst: g.ptsAgainst,
          margin: g.margin,
        };
      }
    } else {
      activeLoss += 1;
      activeWin = 0;

      if (activeLoss > longestLossStreak) {
        longestLossStreak = activeLoss;
      }

      if (Math.abs(g.margin) <= 5) {
        crunchTimeLosses += 1;
      }

      if (!closestLoss || g.margin > closestLoss.margin) {
        closestLoss = {
          matchId: g.matchId,
          matchDay: g.matchDay,
          kickoffDate: g.kickoffDate,
          opponentTeamId: g.opponentTeamId,
          opponentName: g.opponentName,
          opponentShortName: g.opponentShortName,
          isHome: g.isHome,
          ptsFor: g.ptsFor,
          ptsAgainst: g.ptsAgainst,
          margin: g.margin,
        };
      }
    }
  }

  const last = margins[margins.length - 1];

  const currentStreak = {
    type: last.result,
    count: last.result === 'W' ? activeWin : activeLoss,
  };

  return {
    currentStreak,
    longestWinStreak,
    longestLossStreak,
    biggestWin,
    closestLoss,
    crunchTimeWins,
    crunchTimeLosses,
    avgMargin: Number((marginSum / margins.length).toFixed(1)),
  };
}

function buildSampleQuarterStats(
  ppg: number,
  oppg: number,
  sampleSize: number,
): TeamQuarterStats {
  const qForRatios = [0.24, 0.25, 0.26, 0.25];
  const qAgainstRatios = [0.26, 0.24, 0.24, 0.26];
  const labels: Array<'Q1' | 'Q2' | 'Q3' | 'Q4'> = ['Q1', 'Q2', 'Q3', 'Q4'];

  const quarters: TeamQuarterAverage[] = labels.map((label, idx) => {
    const ptsFor = Number((ppg * qForRatios[idx]).toFixed(1));
    const ptsAgainst = Number((oppg * qAgainstRatios[idx]).toFixed(1));

    return {
      label,
      ptsFor,
      ptsAgainst,
      diff: Number((ptsFor - ptsAgainst).toFixed(1)),
    };
  });

  const firstHalfDiff = Number((quarters[0].diff + quarters[1].diff).toFixed(1));
  const secondHalfDiff = Number((quarters[2].diff + quarters[3].diff).toFixed(1));

  return {
    sampleSize,
    quarters,
    firstHalfDiff,
    secondHalfDiff,
  };
}

function buildSampleTeamsDirectory(options?: TeamsQuery): TeamSummary[] {
  const sampleLeagues = getSampleLeagues();
  const sampleMatches = getSampleMatches();
  const queryText = options?.q?.trim().toLowerCase() ?? '';

  const hasGeo =
    options?.lat != null &&
    options?.lng != null &&
    Number.isFinite(options.lat) &&
    Number.isFinite(options.lng);

  const dashboardCache = new Map<number, LeagueDashboardResponse>();

  const getDashboard = (leagueId: number): LeagueDashboardResponse => {
    const cached = dashboardCache.get(leagueId);

    if (cached) {
      return cached;
    }

    const built = buildSampleDashboard(leagueId);
    dashboardCache.set(leagueId, built);

    return built;
  };

  interface SampleTeamAccumulator {
    teamId: number;
    dbbId: number;
    name: string;
    shortName: string | null;
    clubId: number | null;
    primaryLeagueId: number;
    matches: Match[];
  }

  const teamMap = new Map<number, SampleTeamAccumulator>();

  for (const match of sampleMatches) {
    const pairs = [match.homeTeam, match.guestTeam];

    for (const team of pairs) {
      const existing = teamMap.get(team.id);

      if (existing) {
        existing.matches.push(match);
      } else {
        teamMap.set(team.id, {
          teamId: team.id,
          dbbId: team.dbbId,
          name: team.name,
          shortName: team.shortName ?? null,
          clubId: team.clubId ?? null,
          primaryLeagueId: match.leagueId,
          matches: [match],
        });
      }
    }
  }

  const results: TeamSummary[] = [];

  for (const acc of teamMap.values()) {
    const primaryLeague =
      sampleLeagues.find((l) => l.id === acc.primaryLeagueId) ??
      sampleLeagues[0];

    if (options?.verband && primaryLeague.verbandName !== options.verband) {
      continue;
    }

    if (options?.gender && primaryLeague.geschlecht !== options.gender) {
      continue;
    }

    if (options?.ageClass && primaryLeague.akName !== options.ageClass) {
      continue;
    }

    if (options?.skillLevel && primaryLeague.skName !== options.skillLevel) {
      continue;
    }

    let nearestDistanceKm: number | null = null;

    if (hasGeo && options?.lat != null && options?.lng != null) {
      for (const m of acc.matches) {
        if (m.venue?.latitude != null && m.venue?.longitude != null) {
          const dist = calculateDistanceKm(
            options.lat,
            options.lng,
            m.venue.latitude,
            m.venue.longitude,
          );

          if (nearestDistanceKm === null || dist < nearestDistanceKm) {
            nearestDistanceKm = Number(dist.toFixed(1));
          }
        }
      }
    }

    if (
      hasGeo &&
      options?.radiusKm != null &&
      nearestDistanceKm !== null &&
      nearestDistanceKm > options.radiusKm
    ) {
      continue;
    }

    if (queryText.length > 0) {
      const haystack = [
        acc.name,
        acc.shortName,
        primaryLeague.name,
        primaryLeague.verbandName,
        primaryLeague.skName,
        primaryLeague.akName,
        ...acc.matches.map((m) => m.venue?.city),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(queryText)) {
        continue;
      }
    }

    const dashboard = getDashboard(primaryLeague.id);

    const standingRow =
      dashboard.standings.overall.find((r) => r.teamId === acc.teamId) ?? null;

    const standing: TeamSummaryStanding | null = standingRow
      ? {
          rank: standingRow.rank,
          games: standingRow.games,
          wins: standingRow.wins,
          losses: standingRow.losses,
          ppg: standingRow.ppg,
          oppg: standingRow.oppg,
          diff: standingRow.diff,
          form: standingRow.form,
        }
      : null;

    const competitions: TeamCompetitionInfo[] = [
      {
        leagueId: primaryLeague.id,
        dbbId: primaryLeague.dbbId,
        name: primaryLeague.name,
        seasonName: primaryLeague.seasonName ?? null,
        verbandName: primaryLeague.verbandName ?? null,
        skName: primaryLeague.skName ?? null,
        akName: primaryLeague.akName ?? null,
        geschlecht: primaryLeague.geschlecht ?? null,
        isCup: false,
        matchCount: acc.matches.length,
      },
    ];

    if (acc.teamId === 11) {
      competitions.push({
        leagueId: 99,
        dbbId: 4099,
        name: 'BBW Bezirkspokal 26/27',
        seasonName: primaryLeague.seasonName ?? '2026/27',
        verbandName: primaryLeague.verbandName ?? null,
        skName: 'Pokal',
        akName: primaryLeague.akName ?? null,
        geschlecht: primaryLeague.geschlecht ?? null,
        isCup: true,
        matchCount: 2,
      });
    }

    const toSnippet = (m: Match): TeamMatchSnippet => {
      const isHome = m.homeTeam.id === acc.teamId;
      const opponent = isHome ? m.guestTeam : m.homeTeam;
      const parsed = parseScore(m.result);
      let teamOutcome: FormResult | null = null;

      if (parsed) {
        const myPts = isHome ? parsed[0] : parsed[1];
        const oppPts = isHome ? parsed[1] : parsed[0];
        teamOutcome = myPts >= oppPts ? 'W' : 'L';
      }

      return {
        matchId: m.id,
        leagueId: m.leagueId,
        leagueName: m.league?.name ?? primaryLeague.name,
        matchDay: m.matchDay,
        kickoffDate: m.kickoffDate,
        kickoffTime: m.kickoffTime,
        isHome,
        opponentTeamId: opponent.id,
        opponentName: opponent.name,
        opponentShortName: opponent.shortName ?? opponent.name.slice(0, 6),
        result: m.result ?? null,
        teamOutcome,
        venueName: m.venue?.name ?? null,
        venueCity: m.venue?.city ?? null,
      };
    };

    const played = acc.matches.filter((m) =>
      Boolean(m.result && m.result.trim().length > 0),
    );

    const upcoming = acc.matches.filter(
      (m) => !(m.result && m.result.trim().length > 0),
    );

    results.push({
      teamId: acc.teamId,
      dbbId: acc.dbbId,
      name: acc.name,
      shortName: acc.shortName,
      clubId: acc.clubId,
      primaryLeague,
      competitions,
      standing,
      nextMatch: upcoming[0] ? toSnippet(upcoming[0]) : null,
      lastMatch: played[played.length - 1]
        ? toSnippet(played[played.length - 1])
        : null,
      nearestDistanceKm,
    });
  }

  results.sort((a, b) => {
    if (hasGeo) {
      const da = a.nearestDistanceKm ?? Number.POSITIVE_INFINITY;
      const db = b.nearestDistanceKm ?? Number.POSITIVE_INFINITY;

      if (da !== db) {
        return da - db;
      }
    }

    return a.name.localeCompare(b.name, 'de');
  });

  if (options?.limit != null && options.limit > 0) {
    return results.slice(0, options.limit);
  }

  return results;
}

function buildSampleTeamDetail(
  teamId: number,
  leagueId?: number | null,
): TeamDetailResponse {
  const sampleMatches = getSampleMatches();
  const sampleLeagues = getSampleLeagues();

  const teamMatchInSample = sampleMatches.find(
    (m) => m.homeTeam.id === teamId || m.guestTeam.id === teamId,
  );

  const effectiveLeagueId =
    leagueId != null && leagueId > 0
      ? leagueId
      : (teamMatchInSample?.leagueId ?? sampleLeagues[0]?.id ?? 1);

  const dashboard = buildSampleDashboard(effectiveLeagueId);

  const standing =
    dashboard.standings.overall.find((r) => r.teamId === teamId) ??
    dashboard.standings.overall[0] ??
    null;

  const targetTeamId = standing?.teamId ?? teamId;

  const homeStanding =
    dashboard.standings.home.find((r) => r.teamId === targetTeamId) ?? null;

  const awayStanding =
    dashboard.standings.away.find((r) => r.teamId === targetTeamId) ?? null;

  const shootingStats =
    dashboard.teamStats.find((s) => s.teamId === targetTeamId) ?? null;

  const teamMatches: Match[] = [];

  for (const m of dashboard.matches) {
    if (m.homeTeam.id === targetTeamId || m.guestTeam.id === targetTeamId) {
      teamMatches.push(m);
    }
  }

  const margins: TeamGameMargin[] = [];

  for (let i = 0; i < dashboard.standings.overall.length; i++) {
    const opp = dashboard.standings.overall[i];

    if (opp.teamId === targetTeamId || opp.teamId === null) {
      continue;
    }

    const isHome = i % 2 === 0;
    const swing = i === 2 ? -2 : i === 4 ? -7 : (i % 3) * 4 + 2;
    const baseFor = Math.round((standing?.ppg ?? 74) + (isHome ? 3 : -2));
    const ptsFor = Math.max(45, baseFor + (swing > 0 ? Math.ceil(swing / 2) : 0));
    const ptsAgainst = Math.max(42, ptsFor - swing);
    const margin = ptsFor - ptsAgainst;

    margins.push({
      matchId: 900 + i,
      matchDay: margins.length + 1,
      kickoffDate: null,
      opponentTeamId: opp.teamId,
      opponentName: opp.teamName,
      opponentShortName: opp.shortName ?? opp.teamName.slice(0, 6),
      isHome,
      ptsFor,
      ptsAgainst,
      margin,
      result: margin >= 0 ? 'W' : 'L',
    });
  }

  const teamRankEntry = dashboard.rankHistory.find(
    (entry) => entry.teamId === targetTeamId,
  );

  const rankHistory: RankHistoryPoint[] = teamRankEntry?.ranks ?? [
    { matchDay: 1, rank: 3 },
    { matchDay: 2, rank: 2 },
    { matchDay: 3, rank: standing?.rank ?? 2 },
  ];

  const primaryCompetition: TeamCompetitionInfo = {
    leagueId: dashboard.league.id,
    dbbId: dashboard.league.dbbId,
    name: dashboard.league.name,
    seasonName: dashboard.league.seasonName ?? null,
    verbandName: dashboard.league.verbandName ?? null,
    skName: dashboard.league.skName ?? null,
    akName: dashboard.league.akName ?? null,
    geschlecht: dashboard.league.geschlecht ?? null,
    isCup: dashboard.league.name.toLowerCase().includes('pokal'),
    matchCount: Math.max(teamMatches.length, margins.length),
  };

  const competitions: TeamCompetitionInfo[] = [primaryCompetition];
  const allCompetitionMatches: Match[] = [...teamMatches];

  if (targetTeamId === 11 && dashboard.league.id !== 99) {
    competitions.push({
      leagueId: 99,
      dbbId: 4099,
      name: 'BBW Bezirkspokal 26/27',
      seasonName: dashboard.league.seasonName ?? '2026/27',
      verbandName: dashboard.league.verbandName ?? null,
      skName: 'Pokal',
      akName: dashboard.league.akName ?? null,
      geschlecht: dashboard.league.geschlecht ?? null,
      isCup: true,
      matchCount: 1,
    });

    if (teamMatches[0]) {
      allCompetitionMatches.push({
        ...teamMatches[0],
        id: 9901,
        leagueId: 99,
        league: {
          ...dashboard.league,
          id: 99,
          dbbId: 4099,
          name: 'BBW Bezirkspokal 26/27',
          skName: 'Pokal',
        },
        matchDay: 1,
        result: '81:69',
      });
    }
  }

  const quarterStats = buildSampleQuarterStats(
    standing?.ppg ?? 74,
    standing?.oppg ?? 69,
    Math.max(1, margins.length),
  );

  const records = computeSampleRecords(margins);

  return {
    league: dashboard.league,
    team: {
      id: targetTeamId,
      dbbId: standing?.teamDbbId ?? targetTeamId,
      name: standing?.teamName ?? `Team #${targetTeamId}`,
      shortName: standing?.shortName ?? null,
      clubId: standing?.clubId ?? null,
    },
    standing,
    homeStanding,
    awayStanding,
    shootingStats,
    leagueAverages: dashboard.averages,
    hasFullScouting: dashboard.hasFullScouting,
    margins,
    matches: teamMatches,
    competitions,
    rankHistory,
    quarterStats,
    records,
    allCompetitionMatches,
  };
}

export interface UseLeaguesDirectoryResult {
  leagues: LeagueSummary[];
  isLoading: boolean;
  error: string | null;
  isFallback: boolean;
}

export function useLeaguesDirectory(
  options?: LeaguesQuery,
): UseLeaguesDirectoryResult {
  const [leagues, setLeagues] = React.useState<LeagueSummary[]>([]);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isFallback, setIsFallback] = React.useState<boolean>(false);

  const q = options?.q;
  const lat = options?.lat;
  const lng = options?.lng;
  const radiusKm = options?.radiusKm;

  React.useEffect(() => {
    const abortController = new AbortController();
    setIsLoading(true);
    setError(null);

    const fetchDirectory = async () => {
      try {
        const params = new URLSearchParams();

        if (q && q.trim().length > 0) {
          params.set('q', q.trim());
        }

        if (lat != null && Number.isFinite(lat)) {
          params.set('lat', String(lat));
        }

        if (lng != null && Number.isFinite(lng)) {
          params.set('lng', String(lng));
        }

        if (radiusKm != null && Number.isFinite(radiusKm)) {
          params.set('radiusKm', String(radiusKm));
        }

        const qs = params.toString();
        const url = qs ? `/api/leagues?${qs}` : '/api/leagues';

        const res = await fetch(url, { signal: abortController.signal });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        // SAFETY: /api/leagues returns LeagueSummary[] per NestJS LeaguesController contract
        const data = (await res.json()) as LeagueSummary[];

        if (!abortController.signal.aborted) {
          if (Array.isArray(data) && data.length > 0) {
            setLeagues(data);
            setIsFallback(false);
          } else {
            const fallback = buildSampleDirectory({ q, lat, lng, radiusKm });
            setLeagues(data.length === 0 && (q || radiusKm) ? [] : fallback);
            setIsFallback(data.length === 0 && !q && !radiusKm);
          }

          setIsLoading(false);
        }
      } catch (err) {
        if (abortController.signal.aborted) {
          return;
        }

        setLeagues(buildSampleDirectory({ q, lat, lng, radiusKm }));
        setIsFallback(true);
        setIsLoading(false);

        if (err instanceof Error) {
          setError(err.message);
        }
      }
    };

    void fetchDirectory();

    return () => {
      abortController.abort();
    };
  }, [q, lat, lng, radiusKm]);

  return {
    leagues,
    isLoading,
    error,
    isFallback,
  };
}

export interface UseLeagueDashboardResult {
  dashboard: LeagueDashboardResponse | null;
  isLoading: boolean;
  error: string | null;
  isFallback: boolean;
}

export function useLeagueDashboard(leagueId: number): UseLeagueDashboardResult {
  const [dashboard, setDashboard] = React.useState<LeagueDashboardResponse | null>(
    null,
  );

  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isFallback, setIsFallback] = React.useState<boolean>(false);

  React.useEffect(() => {
    const abortController = new AbortController();
    setIsLoading(true);
    setError(null);

    const fetchDashboard = async () => {
      try {
        const res = await fetch(`/api/leagues/${leagueId}/dashboard`, {
          signal: abortController.signal,
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        // SAFETY: /api/leagues/:id/dashboard returns LeagueDashboardResponse per NestJS contract
        const data = (await res.json()) as LeagueDashboardResponse;

        if (!abortController.signal.aborted) {
          setDashboard(data);
          setIsFallback(false);
          setIsLoading(false);
        }
      } catch (err) {
        if (abortController.signal.aborted) {
          return;
        }

        setDashboard(buildSampleDashboard(leagueId));
        setIsFallback(true);
        setIsLoading(false);

        if (err instanceof Error) {
          setError(err.message);
        }
      }
    };

    void fetchDashboard();

    return () => {
      abortController.abort();
    };
  }, [leagueId]);

  return {
    dashboard,
    isLoading,
    error,
    isFallback,
  };
}

export interface UseTeamsDirectoryResult {
  teams: TeamSummary[];
  isLoading: boolean;
  error: string | null;
  isFallback: boolean;
}

export function useTeamsDirectory(
  options?: TeamsQuery,
): UseTeamsDirectoryResult {
  const [teams, setTeams] = React.useState<TeamSummary[]>([]);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isFallback, setIsFallback] = React.useState<boolean>(false);

  const q = options?.q;
  const lat = options?.lat;
  const lng = options?.lng;
  const radiusKm = options?.radiusKm;
  const verband = options?.verband;
  const gender = options?.gender;
  const ageClass = options?.ageClass;
  const skillLevel = options?.skillLevel;
  const limit = options?.limit;

  React.useEffect(() => {
    const abortController = new AbortController();
    setIsLoading(true);
    setError(null);

    const fetchDirectory = async () => {
      try {
        const params = new URLSearchParams();

        if (q && q.trim().length > 0) {
          params.set('q', q.trim());
        }

        if (lat != null && Number.isFinite(lat)) {
          params.set('lat', String(lat));
        }

        if (lng != null && Number.isFinite(lng)) {
          params.set('lng', String(lng));
        }

        if (radiusKm != null && Number.isFinite(radiusKm)) {
          params.set('radiusKm', String(radiusKm));
        }

        if (verband && verband.trim().length > 0) {
          params.set('verband', verband.trim());
        }

        if (gender && gender.trim().length > 0) {
          params.set('gender', gender.trim());
        }

        if (ageClass && ageClass.trim().length > 0) {
          params.set('ageClass', ageClass.trim());
        }

        if (skillLevel && skillLevel.trim().length > 0) {
          params.set('skillLevel', skillLevel.trim());
        }

        if (limit != null && Number.isFinite(limit) && limit > 0) {
          params.set('limit', String(limit));
        }

        const qs = params.toString();
        const url = qs ? `/api/teams?${qs}` : '/api/teams';
        const res = await fetch(url, { signal: abortController.signal });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        // SAFETY: /api/teams returns TeamSummary[] per NestJS TeamsController contract
        const data = (await res.json()) as TeamSummary[];

        if (!abortController.signal.aborted) {
          const hasFilter = Boolean(
            q || radiusKm || verband || gender || ageClass || skillLevel,
          );

          if (Array.isArray(data) && data.length > 0) {
            setTeams(data);
            setIsFallback(false);
          } else if (hasFilter) {
            setTeams([]);
            setIsFallback(false);
          } else {
            setTeams(
              buildSampleTeamsDirectory({
                q,
                lat,
                lng,
                radiusKm,
                verband,
                gender,
                ageClass,
                skillLevel,
                limit,
              }),
            );
            setIsFallback(true);
          }

          setIsLoading(false);
        }
      } catch (err) {
        if (abortController.signal.aborted) {
          return;
        }

        setTeams(
          buildSampleTeamsDirectory({
            q,
            lat,
            lng,
            radiusKm,
            verband,
            gender,
            ageClass,
            skillLevel,
            limit,
          }),
        );
        setIsFallback(true);
        setIsLoading(false);

        if (err instanceof Error) {
          setError(err.message);
        }
      }
    };

    void fetchDirectory();

    return () => {
      abortController.abort();
    };
  }, [q, lat, lng, radiusKm, verband, gender, ageClass, skillLevel, limit]);

  return {
    teams,
    isLoading,
    error,
    isFallback,
  };
}

export interface UseTeamSummariesResult {
  teams: TeamSummary[];
  isLoading: boolean;
  error: string | null;
  isFallback: boolean;
}

export function useTeamSummaries(ids: number[]): UseTeamSummariesResult {
  const [teams, setTeams] = React.useState<TeamSummary[]>([]);
  const [isLoading, setIsLoading] = React.useState<boolean>(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isFallback, setIsFallback] = React.useState<boolean>(false);

  const idsKey = React.useMemo(() => {
    const unique = Array.from(
      new Set(ids.filter((id) => Number.isFinite(id) && id > 0)),
    );

    return unique.join(',');
  }, [ids]);

  React.useEffect(() => {
    if (!idsKey) {
      setTeams([]);
      setIsLoading(false);
      setError(null);
      setIsFallback(false);

      return;
    }

    const abortController = new AbortController();
    setIsLoading(true);
    setError(null);

    const parsedIds = idsKey.split(',').map((s) => Number.parseInt(s, 10));

    const fetchSummaries = async () => {
      try {
        const res = await fetch(
          `/api/teams/summary?ids=${encodeURIComponent(idsKey)}`,
          { signal: abortController.signal },
        );

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        // SAFETY: /api/teams/summary returns TeamSummary[] per NestJS TeamsController contract
        const data = (await res.json()) as TeamSummary[];

        if (!abortController.signal.aborted) {
          setTeams(Array.isArray(data) ? data : []);
          setIsFallback(false);
          setIsLoading(false);
        }
      } catch (err) {
        if (abortController.signal.aborted) {
          return;
        }

        const idSet = new Set(parsedIds);

        const fallback = buildSampleTeamsDirectory().filter((t) =>
          idSet.has(t.teamId),
        );

        setTeams(fallback);
        setIsFallback(true);
        setIsLoading(false);

        if (err instanceof Error) {
          setError(err.message);
        }
      }
    };

    void fetchSummaries();

    return () => {
      abortController.abort();
    };
  }, [idsKey]);

  return {
    teams,
    isLoading,
    error,
    isFallback,
  };
}

export interface UseTeamDetailResult {
  detail: TeamDetailResponse | null;
  isLoading: boolean;
  error: string | null;
  isFallback: boolean;
}

export function useTeamDetail(
  teamId: number,
  leagueId?: number | null,
): UseTeamDetailResult {
  const [detail, setDetail] = React.useState<TeamDetailResponse | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isFallback, setIsFallback] = React.useState<boolean>(false);

  React.useEffect(() => {
    const abortController = new AbortController();
    setIsLoading(true);
    setError(null);

    const fetchDetail = async () => {
      try {
        const qs =
          leagueId != null && Number.isFinite(leagueId) && leagueId > 0
            ? `?leagueId=${leagueId}`
            : '';

        const res = await fetch(`/api/teams/${teamId}${qs}`, {
          signal: abortController.signal,
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        // SAFETY: /api/teams/:teamId returns TeamDetailResponse per NestJS TeamsController contract
        const data = (await res.json()) as TeamDetailResponse;

        if (!abortController.signal.aborted) {
          setDetail(data);
          setIsFallback(false);
          setIsLoading(false);
        }
      } catch (err) {
        if (abortController.signal.aborted) {
          return;
        }

        setDetail(buildSampleTeamDetail(teamId, leagueId));
        setIsFallback(true);
        setIsLoading(false);

        if (err instanceof Error) {
          setError(err.message);
        }
      }
    };

    void fetchDetail();

    return () => {
      abortController.abort();
    };
  }, [teamId, leagueId]);

  return {
    detail,
    isLoading,
    error,
    isFallback,
  };
}

interface SamplePlayerBlueprint {
  personId: number;
  name: string;
  jerseyNo: string;
  teamSlot: number;
  games: number;
  pts: number;
  threeMade: number;
  ftMade: number;
  ftAtt: number;
  foulsPg: number;
  effPg: number;
}

const SAMPLE_PLAYER_BLUEPRINTS: readonly SamplePlayerBlueprint[] = [
  {
    personId: 90101,
    name: 'Lukas Schneider',
    jerseyNo: '7',
    teamSlot: 0,
    games: 10,
    pts: 184,
    threeMade: 24,
    ftMade: 32,
    ftAtt: 40,
    foulsPg: 1.9,
    effPg: 21.4,
  },
  {
    personId: 90102,
    name: 'Jonas Weber',
    jerseyNo: '11',
    teamSlot: 0,
    games: 10,
    pts: 142,
    threeMade: 16,
    ftMade: 22,
    ftAtt: 30,
    foulsPg: 2.3,
    effPg: 16.8,
  },
  {
    personId: 90103,
    name: 'Tim Becker',
    jerseyNo: '14',
    teamSlot: 0,
    games: 9,
    pts: 104,
    threeMade: 6,
    ftMade: 18,
    ftAtt: 26,
    foulsPg: 2.6,
    effPg: 13.5,
  },
  {
    personId: 90104,
    name: 'Niklas Hofmann',
    jerseyNo: '4',
    teamSlot: 0,
    games: 6,
    pts: 38,
    threeMade: 5,
    ftMade: 7,
    ftAtt: 10,
    foulsPg: 1.5,
    effPg: 7.2,
  },
  {
    personId: 90105,
    name: 'Moritz Klein',
    jerseyNo: '21',
    teamSlot: 0,
    games: 3,
    pts: 0,
    threeMade: 0,
    ftMade: 0,
    ftAtt: 0,
    foulsPg: 1.3,
    effPg: -0.7,
  },
  {
    personId: 90201,
    name: 'Maximilian Koch',
    jerseyNo: '9',
    teamSlot: 1,
    games: 10,
    pts: 171,
    threeMade: 21,
    ftMade: 28,
    ftAtt: 35,
    foulsPg: 2.1,
    effPg: 19.6,
  },
  {
    personId: 90202,
    name: 'Felix Richter',
    jerseyNo: '13',
    teamSlot: 1,
    games: 9,
    pts: 136,
    threeMade: 14,
    ftMade: 20,
    ftAtt: 27,
    foulsPg: 1.8,
    effPg: 17.2,
  },
  {
    personId: 90203,
    name: 'David Bauer',
    jerseyNo: '22',
    teamSlot: 1,
    games: 8,
    pts: 88,
    threeMade: 4,
    ftMade: 16,
    ftAtt: 24,
    foulsPg: 2.8,
    effPg: 11.4,
  },
  {
    personId: 90301,
    name: 'Philipp Wagner',
    jerseyNo: '5',
    teamSlot: 2,
    games: 10,
    pts: 165,
    threeMade: 27,
    ftMade: 24,
    ftAtt: 29,
    foulsPg: 1.6,
    effPg: 18.9,
  },
  {
    personId: 90302,
    name: 'Jan-Luca Wolf',
    jerseyNo: '15',
    teamSlot: 2,
    games: 9,
    pts: 121,
    threeMade: 9,
    ftMade: 22,
    ftAtt: 32,
    foulsPg: 2.4,
    effPg: 14.9,
  },
  {
    personId: 90401,
    name: 'Tobias Schröder',
    jerseyNo: '8',
    teamSlot: 3,
    games: 10,
    pts: 158,
    threeMade: 18,
    ftMade: 30,
    ftAtt: 38,
    foulsPg: 2.0,
    effPg: 17.8,
  },
  {
    personId: 90402,
    name: 'Fabian Neumann',
    jerseyNo: '10',
    teamSlot: 3,
    games: 8,
    pts: 106,
    threeMade: 12,
    ftMade: 14,
    ftAtt: 20,
    foulsPg: 2.2,
    effPg: 14.1,
  },
  {
    personId: 90501,
    name: 'Sebastian Braun',
    jerseyNo: '6',
    teamSlot: 4,
    games: 9,
    pts: 139,
    threeMade: 15,
    ftMade: 26,
    ftAtt: 34,
    foulsPg: 2.5,
    effPg: 15.8,
  },
  {
    personId: 90601,
    name: 'Julian Zimmermann',
    jerseyNo: '12',
    teamSlot: 5,
    games: 10,
    pts: 147,
    threeMade: 19,
    ftMade: 20,
    ftAtt: 26,
    foulsPg: 1.7,
    effPg: 16.5,
  },
  {
    personId: 90602,
    name: 'Leon Hartmann',
    jerseyNo: '3',
    teamSlot: 5,
    games: 4,
    pts: 62,
    threeMade: 8,
    ftMade: 10,
    ftAtt: 12,
    foulsPg: 1.8,
    effPg: 17.4,
  },
];

function getMetricSortValue(
  row: PlayerSeasonStatsRow,
  metric: PlayerSortMetric,
): number {
  switch (metric) {
    case 'pts':
      return row.pts;
    case 'effPg':
      return row.effPg;
    case 'threePg':
      return row.threePg;
    case 'threeMade':
      return row.threeMade;
    case 'ftPct':
      return row.ftPct;
    case 'foulsPg':
      return row.foulsPg;
    case 'rpg':
      return row.rpg ?? 0;
    case 'apg':
      return row.apg ?? 0;
    case 'spg':
      return row.spg ?? 0;
    case 'ppg':
    default:
      return row.ppg;
  }
}

function buildSampleBoxscoreStatus(
  leagueId: number,
  dbbLeagueId: number,
): LeagueBoxscoreStatusResponse {
  return {
    leagueId,
    dbbLeagueId,
    totalPlayedMatches: 24,
    cachedBoxscores: 24,
    missingBoxscores: 0,
    queueStatus: 'complete',
    activeRunId: null,
    lastSyncedAt: new Date().toISOString(),
  };
}

function buildAllSamplePlayerRows(
  dashboard: LeagueDashboardResponse,
): PlayerSeasonStatsRow[] {
  const teams = dashboard.standings.overall;

  if (teams.length === 0) {
    return [];
  }

  return SAMPLE_PLAYER_BLUEPRINTS.map((bp) => {
    const team = teams[bp.teamSlot % teams.length];
    const teamId = team.teamId ?? team.teamDbbId;
    const games = Math.max(1, bp.games);
    const twoPts = Math.max(0, bp.pts - bp.threeMade * 3 - bp.ftMade);
    const twoMade = Math.round(twoPts / 2);
    const fouls = Math.round(bp.foulsPg * games);
    const eff = Math.round(bp.effPg * games);

    const ftPct =
      bp.ftAtt > 0 ? Number(((bp.ftMade / bp.ftAtt) * 100).toFixed(1)) : 0;

    return {
      personId: bp.personId,
      name: bp.name,
      jerseyNo: bp.jerseyNo,
      teamId,
      teamName: team.teamName,
      teamShortName: team.shortName ?? team.teamName.slice(0, 6),
      games,
      pts: bp.pts,
      ppg: Number((bp.pts / games).toFixed(1)),
      twoMade,
      threeMade: bp.threeMade,
      threePg: Number((bp.threeMade / games).toFixed(1)),
      ftMade: bp.ftMade,
      ftAtt: bp.ftAtt,
      ftPct,
      fouls,
      foulsPg: bp.foulsPg,
      eff,
      effPg: bp.effPg,
    };
  });
}

function buildSampleLeaguePlayers(
  leagueId: number,
  query?: LeaguePlayersQuery,
): LeaguePlayersResponse {
  const dashboard = buildSampleDashboard(leagueId);
  let rows = buildAllSamplePlayerRows(dashboard);
  const q = query?.q?.trim().toLowerCase() ?? '';

  if (q.length > 0) {
    rows = rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.teamName.toLowerCase().includes(q) ||
        r.teamShortName.toLowerCase().includes(q),
    );
  }

  if (query?.teamId != null && Number.isFinite(query.teamId)) {
    rows = rows.filter((r) => r.teamId === query.teamId);
  }

  if (query?.minGames != null && query.minGames > 1) {
    const minG = query.minGames;
    rows = rows.filter((r) => r.games >= minG);
  }

  const sortBy: PlayerSortMetric = query?.sortBy ?? 'ppg';
  const sortDir = query?.sortDir ?? 'desc';

  rows.sort((a, b) => {
    const diff = getMetricSortValue(a, sortBy) - getMetricSortValue(b, sortBy);

    if (diff !== 0) {
      return sortDir === 'asc' ? diff : -diff;
    }

    return b.pts - a.pts;
  });

  return {
    leagueId,
    hasFullScouting: false,
    boxscoreStatus: buildSampleBoxscoreStatus(leagueId, dashboard.league.dbbId),
    players: rows,
    anonymousCount: 3,
  };
}

function buildSampleTeamRoster(
  leagueId: number,
  teamId: number,
): TeamRosterResponse {
  const dashboard = buildSampleDashboard(leagueId);
  const allRows = buildAllSamplePlayerRows(dashboard);

  const teamStanding =
    dashboard.standings.overall.find((r) => r.teamId === teamId) ??
    dashboard.standings.overall[0];

  const resolvedTeamId = teamStanding?.teamId ?? teamId;
  const resolvedTeamName = teamStanding?.teamName ?? `Team #${teamId}`;

  const resolvedShortName =
    teamStanding?.shortName ?? resolvedTeamName.slice(0, 6);

  let rosterPlayers = allRows.filter((r) => r.teamId === resolvedTeamId);

  if (rosterPlayers.length < 4) {
    const extraTemplates: Array<{
      idOffset: number;
      name: string;
      jerseyNo: string;
      games: number;
      pts: number;
      threeMade: number;
      ftMade: number;
      ftAtt: number;
      foulsPg: number;
      effPg: number;
    }> = [
      {
        idOffset: 1,
        name: 'Lukas Schneider',
        jerseyNo: '7',
        games: 10,
        pts: 168,
        threeMade: 20,
        ftMade: 28,
        ftAtt: 35,
        foulsPg: 1.9,
        effPg: 19.2,
      },
      {
        idOffset: 2,
        name: 'Jonas Weber',
        jerseyNo: '11',
        games: 10,
        pts: 124,
        threeMade: 12,
        ftMade: 20,
        ftAtt: 28,
        foulsPg: 2.2,
        effPg: 14.5,
      },
      {
        idOffset: 3,
        name: 'Tim Becker',
        jerseyNo: '14',
        games: 9,
        pts: 86,
        threeMade: 5,
        ftMade: 15,
        ftAtt: 22,
        foulsPg: 2.5,
        effPg: 11.1,
      },
      {
        idOffset: 4,
        name: 'Niklas Hofmann',
        jerseyNo: '4',
        games: 7,
        pts: 44,
        threeMade: 6,
        ftMade: 8,
        ftAtt: 12,
        foulsPg: 1.6,
        effPg: 6.9,
      },
    ];

    const existingIds = new Set(rosterPlayers.map((p) => p.personId));

    for (const tpl of extraTemplates) {
      const pid = resolvedTeamId * 100 + tpl.idOffset;

      if (existingIds.has(pid)) {
        continue;
      }

      const twoPts = Math.max(0, tpl.pts - tpl.threeMade * 3 - tpl.ftMade);
      const twoMade = Math.round(twoPts / 2);
      const fouls = Math.round(tpl.foulsPg * tpl.games);

      rosterPlayers.push({
        personId: pid,
        name: tpl.name,
        jerseyNo: tpl.jerseyNo,
        teamId: resolvedTeamId,
        teamName: resolvedTeamName,
        teamShortName: resolvedShortName,
        games: tpl.games,
        pts: tpl.pts,
        ppg: Number((tpl.pts / tpl.games).toFixed(1)),
        twoMade,
        threeMade: tpl.threeMade,
        threePg: Number((tpl.threeMade / tpl.games).toFixed(1)),
        ftMade: tpl.ftMade,
        ftAtt: tpl.ftAtt,
        ftPct:
          tpl.ftAtt > 0
            ? Number(((tpl.ftMade / tpl.ftAtt) * 100).toFixed(1))
            : 0,
        fouls,
        foulsPg: tpl.foulsPg,
        eff: Math.round(tpl.effPg * tpl.games),
        effPg: tpl.effPg,
      });
    }
  }

  const hasZeroPointPlayer = rosterPlayers.some((p) => p.pts === 0);

  if (!hasZeroPointPlayer) {
    rosterPlayers = [
      ...rosterPlayers,
      {
        personId: resolvedTeamId * 100 + 99,
        name: 'Moritz Klein',
        jerseyNo: '21',
        teamId: resolvedTeamId,
        teamName: resolvedTeamName,
        teamShortName: resolvedShortName,
        games: 3,
        pts: 0,
        ppg: 0,
        twoMade: 0,
        threeMade: 0,
        threePg: 0,
        ftMade: 0,
        ftAtt: 0,
        ftPct: 0,
        fouls: 4,
        foulsPg: 1.3,
        eff: -2,
        effPg: -0.7,
      },
    ];
  }

  rosterPlayers.sort((a, b) => b.pts - a.pts);

  const anonymousSummary: PlayerSeasonStatsRow = {
    personId: -1,
    name: 'Anonyme Spieler (DSGVO)',
    jerseyNo: null,
    teamId: resolvedTeamId,
    teamName: resolvedTeamName,
    teamShortName: resolvedShortName,
    isAnonymous: true,
    games: 6,
    pts: 28,
    ppg: 4.7,
    twoMade: 9,
    threeMade: 2,
    threePg: 0.3,
    ftMade: 4,
    ftAtt: 6,
    ftPct: 66.7,
    fouls: 11,
    foulsPg: 1.8,
    eff: 22,
    effPg: 3.7,
  };

  return {
    leagueId,
    teamId: resolvedTeamId,
    teamName: resolvedTeamName,
    hasFullScouting: false,
    boxscoreStatus: buildSampleBoxscoreStatus(leagueId, dashboard.league.dbbId),
    players: rosterPlayers,
    anonymousSummary,
  };
}

function computePercentileRank(values: number[], target: number): number {
  if (values.length <= 1) {
    return 50;
  }

  const belowOrEqual = values.filter((v) => v <= target).length;

  return Math.max(
    1,
    Math.min(99, Math.round((belowOrEqual / values.length) * 100)),
  );
}

function buildSamplePlayerDetail(
  leagueId: number,
  personId: number,
): PlayerDetailResponse {
  const dashboard = buildSampleDashboard(leagueId);
  const allPlayers = buildAllSamplePlayerRows(dashboard);

  const player =
    allPlayers.find((p) => p.personId === personId) ??
    allPlayers[0] ?? {
      personId,
      name: `Spieler #${personId}`,
      jerseyNo: '10',
      teamId: dashboard.standings.overall[0]?.teamId ?? 11,
      teamName: dashboard.standings.overall[0]?.teamName ?? 'MTV Stuttgart 1',
      teamShortName: dashboard.standings.overall[0]?.shortName ?? 'MTV 1',
      games: 8,
      pts: 112,
      ppg: 14.0,
      twoMade: 32,
      threeMade: 10,
      threePg: 1.3,
      ftMade: 18,
      ftAtt: 24,
      ftPct: 75.0,
      fouls: 16,
      foulsPg: 2.0,
      eff: 120,
      effPg: 15.0,
    };

  const opponents = dashboard.standings.overall.filter(
    (t) => t.teamId !== player.teamId,
  );

  const gameLog: PlayerGameLogEntry[] = [];
  const totalGames = Math.max(1, player.games);
  const avgPts = player.ppg;
  const variationPattern = [-4, 3, 6, -2, 1, 8, -3, 2, 5, -1];

  for (let i = 0; i < totalGames; i++) {
    const opp = opponents[i % Math.max(1, opponents.length)];
    const delta = variationPattern[i % variationPattern.length];
    const gamePts = player.pts === 0 ? 0 : Math.max(2, Math.round(avgPts + delta));

    const threeMade =
      gamePts === 0
        ? 0
        : Math.min(
            Math.floor(gamePts / 3),
            Math.max(0, Math.round(player.threePg + (i % 3 === 0 ? 1 : 0))),
          );

    const ftMade =
      gamePts === 0
        ? 0
        : Math.min(gamePts - threeMade * 3, Math.round(player.ftMade / totalGames));

    const ftAtt = ftMade + (i % 2);
    const twoMade = Math.max(0, Math.floor((gamePts - threeMade * 3 - ftMade) / 2));
    const exactPts = twoMade * 2 + threeMade * 3 + ftMade;
    const fouls = Math.min(5, Math.max(0, Math.round(player.foulsPg + ((i % 3) - 1))));
    const eff = exactPts + (i % 4) - (ftAtt - ftMade) - Math.floor(fouls / 2);
    const isHome = i % 2 === 0;
    const teamScore = 72 + (i % 5) * 4;
    const oppScore = 66 + ((i + 2) % 5) * 3;

    gameLog.push({
      matchId: dashboard.matches[i % Math.max(1, dashboard.matches.length)]?.id ?? 1001 + i,
      matchDay: i + 1,
      kickoffDate: null,
      opponentTeamId: opp?.teamId ?? 99,
      opponentName: opp?.teamName ?? `Gegner #${i + 1}`,
      opponentShortName: opp?.shortName ?? `G${i + 1}`,
      isHome,
      teamScore,
      oppScore,
      pts: exactPts,
      twoMade,
      threeMade,
      ftMade,
      ftAtt,
      fouls,
      eff,
    });
  }

  const seasonHighPts = gameLog.reduce((max, g) => Math.max(max, g.pts), 0);
  const doubleDigitGames = gameLog.filter((g) => g.pts >= 10).length;

  const percentiles: PlayerPercentiles = {
    ppg: computePercentileRank(
      allPlayers.map((p) => p.ppg),
      player.ppg,
    ),
    threePg: computePercentileRank(
      allPlayers.map((p) => p.threePg),
      player.threePg,
    ),
    ftPct: computePercentileRank(
      allPlayers.map((p) => p.ftPct),
      player.ftPct,
    ),
    effPg: computePercentileRank(
      allPlayers.map((p) => p.effPg),
      player.effPg,
    ),
    foulDiscipline: computePercentileRank(
      allPlayers.map((p) => -p.foulsPg),
      -player.foulsPg,
    ),
  };

  return {
    leagueId,
    leagueName: dashboard.league.name,
    hasFullScouting: false,
    player,
    percentiles,
    seasonHighPts,
    doubleDigitGames,
    gameLog,
  };
}

function isBoxscoreSyncActive(status?: BoxscoreSyncQueueStatus | null): boolean {
  return status === 'queued' || status === 'running';
}

export interface UseLeaguePlayersResult {
  data: LeaguePlayersResponse | null;
  isLoading: boolean;
  error: string | null;
  isFallback: boolean;
  refetch: () => void;
}

export function useLeaguePlayers(
  leagueId: number,
  query?: LeaguePlayersQuery,
): UseLeaguePlayersResult {
  const [data, setData] = React.useState<LeaguePlayersResponse | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isFallback, setIsFallback] = React.useState<boolean>(false);
  const [refreshTick, setRefreshTick] = React.useState<number>(0);

  const q = query?.q;
  const teamId = query?.teamId;
  const minGames = query?.minGames;
  const sortBy = query?.sortBy;
  const sortDir = query?.sortDir;

  const isSilentRefreshRef = React.useRef<boolean>(false);
  const lastCachedRef = React.useRef<number>(0);

  const refetch = React.useCallback(() => {
    isSilentRefreshRef.current = true;
    setRefreshTick((prev) => prev + 1);
  }, []);

  React.useEffect(() => {
    const abortController = new AbortController();

    if (!isSilentRefreshRef.current) {
      setIsLoading(true);
    }

    isSilentRefreshRef.current = false;
    setError(null);

    const fetchPlayers = async () => {
      try {
        const params = new URLSearchParams();

        if (q && q.trim().length > 0) {
          params.set('q', q.trim());
        }

        if (teamId != null && Number.isFinite(teamId)) {
          params.set('teamId', String(teamId));
        }

        if (minGames != null && Number.isFinite(minGames) && minGames > 0) {
          params.set('minGames', String(minGames));
        }

        if (sortBy) {
          params.set('sortBy', sortBy);
        }

        if (sortDir) {
          params.set('sortDir', sortDir);
        }

        const qs = params.toString();

        const url = qs
          ? `/api/leagues/${leagueId}/players?${qs}`
          : `/api/leagues/${leagueId}/players`;

        const res = await fetch(url, { signal: abortController.signal });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        // SAFETY: /api/leagues/:leagueId/players returns LeaguePlayersResponse per NestJS contract
        const json = (await res.json()) as LeaguePlayersResponse;

        if (!abortController.signal.aborted) {
          lastCachedRef.current = json.boxscoreStatus.cachedBoxscores;
          setData(json);
          setIsFallback(false);
          setIsLoading(false);
        }
      } catch (err) {
        if (abortController.signal.aborted) {
          return;
        }

        const sample = buildSampleLeaguePlayers(leagueId, {
          q,
          teamId,
          minGames,
          sortBy,
          sortDir,
        });

        lastCachedRef.current = sample.boxscoreStatus.cachedBoxscores;
        setData(sample);
        setIsFallback(true);
        setIsLoading(false);

        if (err instanceof Error) {
          setError(err.message);
        }
      }
    };

    void fetchPlayers();

    return () => {
      abortController.abort();
    };
  }, [leagueId, q, teamId, minGames, sortBy, sortDir, refreshTick]);

  const queueStatus = data?.boxscoreStatus.queueStatus;

  React.useEffect(() => {
    if (isFallback || !isBoxscoreSyncActive(queueStatus)) {
      return;
    }

    let cancelled = false;

    const pollStatus = async () => {
      try {
        const res = await fetch(`/api/leagues/${leagueId}/boxscores/status`);

        if (!res.ok || cancelled) {
          return;
        }

        // SAFETY: /api/leagues/:leagueId/boxscores/status returns LeagueBoxscoreStatusResponse
        const nextStatus = (await res.json()) as LeagueBoxscoreStatusResponse;

        if (cancelled) {
          return;
        }

        setData((prev) =>
          prev ? { ...prev, boxscoreStatus: nextStatus } : prev,
        );

        const cachedIncreased =
          nextStatus.cachedBoxscores > lastCachedRef.current;

        const finished = !isBoxscoreSyncActive(nextStatus.queueStatus);

        if (cachedIncreased || finished) {
          lastCachedRef.current = nextStatus.cachedBoxscores;
          isSilentRefreshRef.current = true;
          setRefreshTick((prev) => prev + 1);
        }
      } catch {
        // Ignore transient poll errors; next interval retries cleanly
      }
    };

    const timer = setInterval(() => {
      void pollStatus();
    }, 2500);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [leagueId, isFallback, queueStatus]);

  return {
    data,
    isLoading,
    error,
    isFallback,
    refetch,
  };
}

export interface UseTeamRosterResult {
  roster: TeamRosterResponse | null;
  isLoading: boolean;
  error: string | null;
  isFallback: boolean;
  refetch: () => void;
}

export function useTeamRoster(
  leagueId: number,
  teamId: number,
): UseTeamRosterResult {
  const [roster, setRoster] = React.useState<TeamRosterResponse | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isFallback, setIsFallback] = React.useState<boolean>(false);
  const [refreshTick, setRefreshTick] = React.useState<number>(0);

  const isSilentRefreshRef = React.useRef<boolean>(false);
  const lastCachedRef = React.useRef<number>(0);

  const refetch = React.useCallback(() => {
    isSilentRefreshRef.current = true;
    setRefreshTick((prev) => prev + 1);
  }, []);

  React.useEffect(() => {
    if (leagueId <= 0 || teamId <= 0) {
      setRoster(null);
      setIsLoading(false);

      return;
    }

    const abortController = new AbortController();

    if (!isSilentRefreshRef.current) {
      setIsLoading(true);
    }

    isSilentRefreshRef.current = false;
    setError(null);

    const fetchRoster = async () => {
      try {
        const res = await fetch(
          `/api/leagues/${leagueId}/teams/${teamId}/roster`,
          {
            signal: abortController.signal,
          },
        );

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        // SAFETY: /api/leagues/:leagueId/teams/:teamId/roster returns TeamRosterResponse
        const json = (await res.json()) as TeamRosterResponse;

        if (!abortController.signal.aborted) {
          lastCachedRef.current = json.boxscoreStatus.cachedBoxscores;
          setRoster(json);
          setIsFallback(false);
          setIsLoading(false);
        }
      } catch (err) {
        if (abortController.signal.aborted) {
          return;
        }

        const sample = buildSampleTeamRoster(leagueId, teamId);
        lastCachedRef.current = sample.boxscoreStatus.cachedBoxscores;
        setRoster(sample);
        setIsFallback(true);
        setIsLoading(false);

        if (err instanceof Error) {
          setError(err.message);
        }
      }
    };

    void fetchRoster();

    return () => {
      abortController.abort();
    };
  }, [leagueId, teamId, refreshTick]);

  const queueStatus = roster?.boxscoreStatus.queueStatus;

  React.useEffect(() => {
    if (isFallback || !isBoxscoreSyncActive(queueStatus)) {
      return;
    }

    let cancelled = false;

    const pollStatus = async () => {
      try {
        const res = await fetch(`/api/leagues/${leagueId}/boxscores/status`);

        if (!res.ok || cancelled) {
          return;
        }

        // SAFETY: /api/leagues/:leagueId/boxscores/status returns LeagueBoxscoreStatusResponse
        const nextStatus = (await res.json()) as LeagueBoxscoreStatusResponse;

        if (cancelled) {
          return;
        }

        setRoster((prev) =>
          prev ? { ...prev, boxscoreStatus: nextStatus } : prev,
        );

        const cachedIncreased =
          nextStatus.cachedBoxscores > lastCachedRef.current;

        const finished = !isBoxscoreSyncActive(nextStatus.queueStatus);

        if (cachedIncreased || finished) {
          lastCachedRef.current = nextStatus.cachedBoxscores;
          isSilentRefreshRef.current = true;
          setRefreshTick((prev) => prev + 1);
        }
      } catch {
        // Ignore transient poll errors; next interval retries cleanly
      }
    };

    const timer = setInterval(() => {
      void pollStatus();
    }, 2500);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [leagueId, isFallback, queueStatus]);

  return {
    roster,
    isLoading,
    error,
    isFallback,
    refetch,
  };
}

export interface UsePlayerDetailResult {
  detail: PlayerDetailResponse | null;
  isLoading: boolean;
  error: string | null;
  isFallback: boolean;
}

export function usePlayerDetail(
  leagueId: number,
  personId: number | null,
): UsePlayerDetailResult {
  const [detail, setDetail] = React.useState<PlayerDetailResponse | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isFallback, setIsFallback] = React.useState<boolean>(false);

  React.useEffect(() => {
    if (personId == null || personId <= 0) {
      setDetail(null);
      setIsLoading(false);
      setError(null);
      setIsFallback(false);

      return;
    }

    const abortController = new AbortController();
    setIsLoading(true);
    setError(null);

    const fetchPlayer = async () => {
      try {
        const res = await fetch(
          `/api/leagues/${leagueId}/players/${personId}`,
          {
            signal: abortController.signal,
          },
        );

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        // SAFETY: /api/leagues/:leagueId/players/:personId returns PlayerDetailResponse
        const json = (await res.json()) as PlayerDetailResponse;

        if (!abortController.signal.aborted) {
          setDetail(json);
          setIsFallback(false);
          setIsLoading(false);
        }
      } catch (err) {
        if (abortController.signal.aborted) {
          return;
        }

        setDetail(buildSamplePlayerDetail(leagueId, personId));
        setIsFallback(true);
        setIsLoading(false);

        if (err instanceof Error) {
          setError(err.message);
        }
      }
    };

    void fetchPlayer();

    return () => {
      abortController.abort();
    };
  }, [leagueId, personId]);

  return {
    detail,
    isLoading,
    error,
    isFallback,
  };
}

function buildSampleQuarters(
  parsedScore: [number, number] | null,
): MatchQuarterBreakdownPoint[] {
  let rawQuarters: Array<{ label: string; homePts: number; guestPts: number }>;

  if (parsedScore && parsedScore[0] >= 40 && parsedScore[1] >= 40) {
    const [homeTotal, guestTotal] = parsedScore;

    if (homeTotal === 56 && guestTotal === 55) {
      rawQuarters = [
        { label: 'Q1', homePts: 14, guestPts: 19 },
        { label: 'Q2', homePts: 9, guestPts: 11 },
        { label: 'Q3', homePts: 18, guestPts: 8 },
        { label: 'Q4', homePts: 15, guestPts: 17 },
      ];
    } else {
      const h1 = Math.round(homeTotal * 0.24);
      const h2 = Math.round(homeTotal * 0.2);
      const h3 = Math.round(homeTotal * 0.31);
      const h4 = Math.max(4, homeTotal - h1 - h2 - h3);

      const g1 = Math.round(guestTotal * 0.31);
      const g2 = Math.round(guestTotal * 0.24);
      const g3 = Math.round(guestTotal * 0.17);
      const g4 = Math.max(4, guestTotal - g1 - g2 - g3);

      rawQuarters = [
        { label: 'Q1', homePts: h1, guestPts: g1 },
        { label: 'Q2', homePts: h2, guestPts: g2 },
        { label: 'Q3', homePts: h3, guestPts: g3 },
        { label: 'Q4', homePts: h4, guestPts: g4 },
      ];
    }
  } else {
    rawQuarters = [
      { label: 'Q1', homePts: 14, guestPts: 19 },
      { label: 'Q2', homePts: 9, guestPts: 11 },
      { label: 'Q3', homePts: 18, guestPts: 8 },
      { label: 'Q4', homePts: 15, guestPts: 17 },
    ];
  }

  let homeCum = 0;
  let guestCum = 0;
  const points: MatchQuarterBreakdownPoint[] = [];

  for (const q of rawQuarters) {
    homeCum += q.homePts;
    guestCum += q.guestPts;

    points.push({
      label: q.label,
      homePts: q.homePts,
      guestPts: q.guestPts,
      homeCum,
      guestCum,
      leadDiff: homeCum - guestCum,
    });
  }

  return points;
}

function buildSampleBoxscoreTeam(
  teamId: number,
  isHome: boolean,
  targetTotal: number,
): MatchBoxscorePlayerRow[] {
  const seeds = isHome
    ? [
        {
          personId: 90101,
          name: 'Lukas Schneider',
          jerseyNo: '7',
          isAnonymous: false,
          twoMade: 5,
          threeMade: 3,
          ftMade: 4,
          ftAtt: 5,
          fouls: 2,
          eff: 22,
        },
        {
          personId: 90102,
          name: 'Jonas Weber',
          jerseyNo: '11',
          isAnonymous: false,
          twoMade: 4,
          threeMade: 2,
          ftMade: 3,
          ftAtt: 4,
          fouls: 3,
          eff: 17,
        },
        {
          personId: 90103,
          name: 'Tim Becker',
          jerseyNo: '14',
          isAnonymous: false,
          twoMade: 5,
          threeMade: 0,
          ftMade: 2,
          ftAtt: 4,
          fouls: 3,
          eff: 13,
        },
        {
          personId: 90104,
          name: 'Niklas Hofmann',
          jerseyNo: '4',
          isAnonymous: false,
          twoMade: 2,
          threeMade: 1,
          ftMade: 1,
          ftAtt: 2,
          fouls: 2,
          eff: 8,
        },
        {
          personId: -1,
          name: 'Anonymer Spieler',
          jerseyNo: '19',
          isAnonymous: true,
          twoMade: 2,
          threeMade: 0,
          ftMade: 2,
          ftAtt: 2,
          fouls: 1,
          eff: 6,
        },
      ]
    : [
        {
          personId: 90201,
          name: 'Maximilian Koch',
          jerseyNo: '9',
          isAnonymous: false,
          twoMade: 5,
          threeMade: 2,
          ftMade: 3,
          ftAtt: 4,
          fouls: 2,
          eff: 20,
        },
        {
          personId: 90202,
          name: 'Felix Richter',
          jerseyNo: '13',
          isAnonymous: false,
          twoMade: 4,
          threeMade: 2,
          ftMade: 2,
          ftAtt: 3,
          fouls: 3,
          eff: 15,
        },
        {
          personId: 90203,
          name: 'David Bauer',
          jerseyNo: '22',
          isAnonymous: false,
          twoMade: 4,
          threeMade: 0,
          ftMade: 3,
          ftAtt: 5,
          fouls: 4,
          eff: 11,
        },
        {
          personId: 90301,
          name: 'Philipp Wagner',
          jerseyNo: '5',
          isAnonymous: false,
          twoMade: 2,
          threeMade: 1,
          ftMade: 1,
          ftAtt: 2,
          fouls: 2,
          eff: 7,
        },
        {
          personId: -2,
          name: 'Anonymer Spieler',
          jerseyNo: '18',
          isAnonymous: true,
          twoMade: 2,
          threeMade: 0,
          ftMade: 0,
          ftAtt: 2,
          fouls: 3,
          eff: 3,
        },
      ];

  const rows: MatchBoxscorePlayerRow[] = seeds.map((s) => {
    const pts = s.twoMade * 2 + s.threeMade * 3 + s.ftMade;
    const ftPct = s.ftAtt > 0 ? Number(((s.ftMade / s.ftAtt) * 100).toFixed(1)) : 0;

    return {
      personId: s.personId,
      name: s.name,
      jerseyNo: s.jerseyNo,
      teamId,
      isHome,
      isAnonymous: s.isAnonymous,
      pts,
      twoMade: s.twoMade,
      threeMade: s.threeMade,
      ftMade: s.ftMade,
      ftAtt: s.ftAtt,
      ftPct,
      fouls: s.fouls,
      eff: s.eff,
    };
  });

  const currentTotal = rows.reduce((sum, r) => sum + r.pts, 0);
  const delta = targetTotal - currentTotal;

  if (delta > 0 && rows.length > 0) {
    const extraTwos = Math.floor(delta / 2);
    const extraFt = delta % 2;
    const lead = rows[0];

    lead.twoMade += extraTwos;
    lead.ftMade += extraFt;
    lead.ftAtt += extraFt;
    lead.pts += delta;
    lead.eff += delta;
    lead.ftPct =
      lead.ftAtt > 0 ? Number(((lead.ftMade / lead.ftAtt) * 100).toFixed(1)) : 0;
  }

  rows.sort((a, b) => (b.pts !== a.pts ? b.pts - a.pts : b.eff - a.eff));

  return rows;
}

function buildTeamPreviewInfo(
  team: { id: number; name: string; shortName?: string | null },
  standing: StandingsRow | undefined,
  fallbackRank: number,
  fallbackWins: number,
  fallbackLosses: number,
): MatchTeamPreviewInfo {
  const games = standing ? standing.games : fallbackWins + fallbackLosses;
  const wins = standing ? standing.wins : fallbackWins;
  const losses = standing ? standing.losses : fallbackLosses;
  const winRatePct = games > 0 ? Number(((wins / games) * 100).toFixed(1)) : 0;

  return {
    teamId: team.id,
    teamName: team.name,
    shortName: team.shortName ?? standing?.shortName ?? team.name.slice(0, 8),
    rank: standing?.rank ?? fallbackRank,
    games,
    wins,
    losses,
    winRatePct,
    ppg: standing?.ppg ?? (fallbackRank === 1 ? 81.4 : 74.2),
    oppg: standing?.oppg ?? (fallbackRank === 1 ? 68.1 : 71.9),
    diff: standing?.diff ?? (fallbackRank === 1 ? 133 : 23),
    form:
      standing?.form ??
      (fallbackRank === 1
        ? ['W', 'W', 'W', 'L', 'W']
        : ['W', 'L', 'W', 'W', 'L']),
  };
}

function buildSampleMatchStats(
  matchId: number,
  match?: Match | null,
): MatchStatsResponse {
  const resolvedMatch =
    match ?? getSampleMatches().find((m) => m.id === matchId) ?? null;

  const leagueId = resolvedMatch?.leagueId ?? 1;

  const isFinished = Boolean(
    resolvedMatch?.result && resolvedMatch.result.trim().length > 0,
  );

  const homeTeam = resolvedMatch?.homeTeam ?? {
    id: 11,
    name: 'MTV Stuttgart 1843 1',
    shortName: 'MTV 1',
  };

  const guestTeam = resolvedMatch?.guestTeam ?? {
    id: 12,
    name: 'BBC Stuttgart 1',
    shortName: 'BBC 1',
  };

  if (isFinished) {
    const parsedScore = parseScore(resolvedMatch?.result);
    const quarters = buildSampleQuarters(parsedScore);
    const finalPoint = quarters[quarters.length - 1];
    const homeTarget = finalPoint?.homeCum ?? 56;
    const guestTarget = finalPoint?.guestCum ?? 55;

    const homeBoxscore = buildSampleBoxscoreTeam(homeTeam.id, true, homeTarget);
    const guestBoxscore = buildSampleBoxscoreTeam(guestTeam.id, false, guestTarget);

    const sumTeam = (rows: MatchBoxscorePlayerRow[]) => {
      const twoMade = rows.reduce((s, r) => s + r.twoMade, 0);
      const threeMade = rows.reduce((s, r) => s + r.threeMade, 0);
      const ftMade = rows.reduce((s, r) => s + r.ftMade, 0);
      const ftAtt = rows.reduce((s, r) => s + r.ftAtt, 0);
      const fouls = rows.reduce((s, r) => s + r.fouls, 0);
      const eff = rows.reduce((s, r) => s + r.eff, 0);

      return {
        twoMade,
        threeMade,
        ftMade,
        ftPct: ftAtt > 0 ? Number(((ftMade / ftAtt) * 100).toFixed(1)) : 0,
        fouls,
        eff,
      };
    };

    const hTot = sumTeam(homeBoxscore);
    const gTot = sumTeam(guestBoxscore);

    const teamComparison: MatchTeamComparisonRow[] = [
      { key: 'twoMade', label: '2er', home: hTot.twoMade, guest: gTot.twoMade },
      {
        key: 'threeMade',
        label: '3er',
        home: hTot.threeMade,
        guest: gTot.threeMade,
      },
      { key: 'ftMade', label: 'FW', home: hTot.ftMade, guest: gTot.ftMade },
      {
        key: 'ftPct',
        label: 'FW%',
        home: hTot.ftPct,
        guest: gTot.ftPct,
        unit: '%',
      },
      {
        key: 'fouls',
        label: 'Fouls',
        home: hTot.fouls,
        guest: gTot.fouls,
        lowerIsBetter: true,
      },
      { key: 'eff', label: 'EFF', home: hTot.eff, guest: gTot.eff },
    ];

    const topPerformers = [...homeBoxscore, ...guestBoxscore]
      .sort((a, b) => (b.pts !== a.pts ? b.pts - a.pts : b.eff - a.eff))
      .slice(0, 6);

    return {
      matchId,
      leagueId,
      isFinished: true,
      hasBoxscore: true,
      hasFullScouting: false,
      quarters,
      teamComparison,
      homeBoxscore,
      guestBoxscore,
      topPerformers,
      preGamePreview: null,
    };
  }

  const dashboard = buildSampleDashboard(leagueId);

  const homeStanding = dashboard.standings.overall.find(
    (row) => row.teamId === homeTeam.id,
  );

  const guestStanding = dashboard.standings.overall.find(
    (row) => row.teamId === guestTeam.id,
  );

  const homeInfo = buildTeamPreviewInfo(homeTeam, homeStanding, 1, 9, 1);
  const guestInfo = buildTeamPreviewInfo(guestTeam, guestStanding, 3, 7, 3);

  const h2hMeetings: MatchH2HMeetingSummary[] = [
    {
      matchId: Math.max(1, matchId - 10),
      matchDay: Math.max(1, (resolvedMatch?.matchDay ?? 5) - 3),
      kickoffDate: '2026-01-18',
      homeTeamId: guestInfo.teamId,
      homeTeamName: guestInfo.teamName,
      homeTeamShortName: guestInfo.shortName,
      guestTeamId: homeInfo.teamId,
      guestTeamName: homeInfo.teamName,
      guestTeamShortName: homeInfo.shortName,
      result: '71:76',
      winnerTeamId: homeInfo.teamId,
    },
  ];

  const homeSplitStanding = dashboard.standings.home.find(
    (row) => row.teamId === homeTeam.id,
  );

  const guestAwaySplitStanding = dashboard.standings.away.find(
    (row) => row.teamId === guestTeam.id,
  );

  const prediction = computeMatchPrediction({
    home: homeInfo,
    guest: guestInfo,
    homeSplit: homeSplitStanding
      ? {
          games: homeSplitStanding.games,
          wins: homeSplitStanding.wins,
          losses: homeSplitStanding.losses,
        }
      : null,
    guestAwaySplit: guestAwaySplitStanding
      ? {
          games: guestAwaySplitStanding.games,
          wins: guestAwaySplitStanding.wins,
          losses: guestAwaySplitStanding.losses,
        }
      : null,
    h2hMeetings,
  });

  const preGamePreview: MatchPreGamePreview = {
    home: homeInfo,
    guest: guestInfo,
    h2hMeetings,
    prediction,
  };

  return {
    matchId,
    leagueId,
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

export interface UseMatchStatsResult {
  stats: MatchStatsResponse | null;
  isLoading: boolean;
  error: string | null;
  isFallback: boolean;
}

export function useMatchStats(
  matchId: number,
  match?: Match | null,
): UseMatchStatsResult {
  const [apiStats, setApiStats] = React.useState<MatchStatsResponse | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isFallback, setIsFallback] = React.useState<boolean>(false);

  React.useEffect(() => {
    const abortController = new AbortController();
    setIsLoading(true);
    setError(null);
    setApiStats(null);
    setIsFallback(false);

    const fetchMatchStats = async () => {
      try {
        const res = await fetch(`/api/matches/${matchId}/stats`, {
          signal: abortController.signal,
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        // SAFETY: /api/matches/:matchId/stats returns MatchStatsResponse per NestJS contract
        const json = (await res.json()) as MatchStatsResponse;

        if (!abortController.signal.aborted) {
          setApiStats(json);
          setIsFallback(false);
          setIsLoading(false);
        }
      } catch (err) {
        if (abortController.signal.aborted) {
          return;
        }

        setApiStats(null);
        setIsFallback(true);
        setIsLoading(false);

        if (err instanceof Error) {
          setError(err.message);
        }
      }
    };

    void fetchMatchStats();

    return () => {
      abortController.abort();
    };
  }, [matchId]);

  const fallbackStats = React.useMemo(() => {
    if (!isFallback) {
      return null;
    }

    return buildSampleMatchStats(matchId, match);
  }, [isFallback, matchId, match]);

  return {
    stats: isFallback ? fallbackStats : apiStats,
    isLoading,
    error,
    isFallback,
  };
}
