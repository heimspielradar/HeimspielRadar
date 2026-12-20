import * as React from 'react';
import {
  calculateDistanceKm,
  type CrossTableCell,
  type FormResult,
  type LeagueAverages,
  type LeagueDashboardResponse,
  type LeaguesQuery,
  type LeagueSummary,
  type Match,
  type RankHistoryEntry,
  type StandingsRow,
  type TeamDetailResponse,
  type TeamGameMargin,
  type TeamShootingStats,
} from '@sundayleague/shared-types';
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

function buildSampleTeamDetail(
  leagueId: number,
  teamId: number,
): TeamDetailResponse {
  const dashboard = buildSampleDashboard(leagueId);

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
    const ptsFor = Math.round((standing?.ppg ?? 74) + (isHome ? 5 : -3) + (i % 3) * 2);
    const ptsAgainst = Math.round((standing?.oppg ?? 70) + (isHome ? -4 : 4));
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

export interface UseTeamDetailResult {
  detail: TeamDetailResponse | null;
  isLoading: boolean;
  error: string | null;
  isFallback: boolean;
}

export function useTeamDetail(
  leagueId: number,
  teamId: number,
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
        const res = await fetch(
          `/api/leagues/${leagueId}/teams/${teamId}`,
          {
            signal: abortController.signal,
          },
        );

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        // SAFETY: /api/leagues/:leagueId/teams/:teamId returns TeamDetailResponse per NestJS contract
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

        setDetail(buildSampleTeamDetail(leagueId, teamId));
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
  }, [leagueId, teamId]);

  return {
    detail,
    isLoading,
    error,
    isFallback,
  };
}
