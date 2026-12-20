import type { League, Match } from './basketball.types';

export type FormResult = 'W' | 'L';

export interface LeaguesQuery {
  q?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
}

export interface LeagueSummary extends League {
  nearestDistanceKm?: number | null;
  matchCount?: number;
}

export interface StandingsRow {
  rank: number;
  teamId: number | null;
  teamDbbId: number;
  teamName: string;
  shortName?: string | null;
  clubId?: number | null;
  games: number;
  wins: number;
  losses: number;
  points: number;
  pointsFor: number;
  pointsAgainst: number;
  diff: number;
  ppg: number;
  oppg: number;
  form: FormResult[];
}

export interface RankHistoryPoint {
  matchDay: number;
  rank: number;
}

export interface RankHistoryEntry {
  teamId: number;
  teamDbbId: number;
  teamName: string;
  shortName: string;
  ranks: RankHistoryPoint[];
}

export interface TeamShootingStats {
  teamId: number | null;
  teamDbbId: number;
  teamName: string;
  shortName: string;
  games: number;
  pts: number;
  twoMade: number;
  threeMade: number;
  ftMade: number;
  ftAtt: number;
  ftPct: number;
  fouls: number;
  foulsPg: number;
  eff: number;
  effPg: number;
  hasFullScouting: boolean;
  rpg?: number;
  apg?: number;
  spg?: number;
  bpg?: number;
  tpg?: number;
}

export interface CrossTableCell {
  matchId: number;
  result: string | null;
  confirmed: boolean;
  kickoffDate: string | null;
  homePts: number | null;
  guestPts: number | null;
}

export interface LeagueAverages {
  ppg: number;
  oppg: number;
  ftPct: number;
  threePg: number;
  foulsPg: number;
  rpg?: number;
  apg?: number;
  spg?: number;
}

export interface LeagueDashboardResponse {
  league: League;
  dbbStandingsUrl: string;
  totalMatchDays: number;
  currentMatchDay: number;
  standings: {
    overall: StandingsRow[];
    home: StandingsRow[];
    away: StandingsRow[];
  };
  averages: LeagueAverages;
  rankHistory: RankHistoryEntry[];
  teamStats: TeamShootingStats[];
  hasFullScouting: boolean;
  matches: Match[];
  crossTable: Record<string, Record<string, CrossTableCell[]>>;
}

export interface TeamGameMargin {
  matchId: number;
  matchDay: number;
  kickoffDate: string | null;
  opponentTeamId: number;
  opponentName: string;
  opponentShortName: string;
  isHome: boolean;
  ptsFor: number;
  ptsAgainst: number;
  margin: number;
  result: FormResult;
}

export interface TeamDetailResponse {
  league: League;
  team: {
    id: number;
    dbbId: number;
    name: string;
    shortName?: string | null;
    clubId?: number | null;
  };
  standing: StandingsRow | null;
  homeStanding: StandingsRow | null;
  awayStanding: StandingsRow | null;
  shootingStats: TeamShootingStats | null;
  leagueAverages: LeagueAverages;
  hasFullScouting: boolean;
  margins: TeamGameMargin[];
  matches: Match[];
}
