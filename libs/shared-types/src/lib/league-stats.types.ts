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
  isWithdrawn?: boolean;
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

export interface TeamsQuery {
  q?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  verband?: string;
  gender?: string;
  ageClass?: string;
  skillLevel?: string;
  limit?: number;
}

export interface TeamCompetitionInfo {
  leagueId: number;
  dbbId: number;
  name: string;
  seasonName?: string | null;
  verbandName?: string | null;
  skName?: string | null;
  akName?: string | null;
  geschlecht?: string | null;
  isCup: boolean;
  matchCount: number;
}

export interface TeamMatchSnippet {
  matchId: number;
  leagueId: number;
  leagueName: string;
  matchDay: number;
  kickoffDate: string | null;
  kickoffTime: string | null;
  isHome: boolean;
  opponentTeamId: number;
  opponentName: string;
  opponentShortName: string;
  result: string | null;
  teamOutcome?: FormResult | null;
  venueName?: string | null;
  venueCity?: string | null;
}

export interface TeamSummaryStanding {
  rank: number | null;
  games: number;
  wins: number;
  losses: number;
  ppg: number;
  oppg: number;
  diff: number;
  form: FormResult[];
}

export interface TeamSummary {
  teamId: number;
  dbbId: number;
  name: string;
  shortName?: string | null;
  clubId?: number | null;
  primaryLeague: League;
  competitions: TeamCompetitionInfo[];
  standing: TeamSummaryStanding | null;
  nextMatch: TeamMatchSnippet | null;
  lastMatch: TeamMatchSnippet | null;
  nearestDistanceKm?: number | null;
}

export interface TeamQuarterAverage {
  label: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  ptsFor: number;
  ptsAgainst: number;
  diff: number;
}

export interface TeamQuarterStats {
  sampleSize: number;
  quarters: TeamQuarterAverage[];
  firstHalfDiff: number;
  secondHalfDiff: number;
}

export interface TeamRecordHighlight {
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
}

export interface TeamRecordsAndStreaks {
  currentStreak: { type: FormResult; count: number } | null;
  longestWinStreak: number;
  longestLossStreak: number;
  biggestWin: TeamRecordHighlight | null;
  closestLoss: TeamRecordHighlight | null;
  crunchTimeWins: number;
  crunchTimeLosses: number;
  avgMargin: number;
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
  competitions: TeamCompetitionInfo[];
  rankHistory: RankHistoryPoint[];
  quarterStats: TeamQuarterStats;
  records: TeamRecordsAndStreaks;
  allCompetitionMatches: Match[];
}

export interface MatchQuarterScores {
  homeQ1: number | null;
  guestQ1: number | null;
  homeQ2: number | null;
  guestQ2: number | null;
  homeQ3: number | null;
  guestQ3: number | null;
  homeQ4: number | null;
  guestQ4: number | null;
  homeOt1?: number | null;
  guestOt1?: number | null;
  homeOt2?: number | null;
  guestOt2?: number | null;
}

export type BoxscoreSyncQueueStatus =
  | 'idle'
  | 'queued'
  | 'running'
  | 'complete'
  | 'partial'
  | 'error';

export interface LeagueBoxscoreStatusResponse {
  leagueId: number;
  dbbLeagueId: number;
  totalPlayedMatches: number;
  cachedBoxscores: number;
  missingBoxscores: number;
  queueStatus: BoxscoreSyncQueueStatus;
  activeRunId?: number | null;
  lastSyncedAt?: string | null;
}

export type PlayerSortMetric =
  | 'ppg'
  | 'pts'
  | 'effPg'
  | 'threePg'
  | 'threeMade'
  | 'ftPct'
  | 'foulsPg'
  | 'rpg'
  | 'apg'
  | 'spg';

export interface LeaguePlayersQuery {
  q?: string;
  teamId?: number;
  minGames?: number;
  sortBy?: PlayerSortMetric;
  sortDir?: 'asc' | 'desc';
}

export interface PlayerSeasonStatsRow {
  personId: number;
  name: string;
  jerseyNo?: string | null;
  teamId: number;
  teamName: string;
  teamShortName: string;
  isAnonymous?: boolean;
  games: number;
  pts: number;
  ppg: number;
  twoMade: number;
  threeMade: number;
  threePg: number;
  ftMade: number;
  ftAtt: number;
  ftPct: number;
  fouls: number;
  foulsPg: number;
  eff: number;
  effPg: number;
  mpg?: number;
  rpg?: number;
  apg?: number;
  spg?: number;
  bpg?: number;
  tpg?: number;
}

export interface LeaguePlayersResponse {
  leagueId: number;
  hasFullScouting: boolean;
  boxscoreStatus: LeagueBoxscoreStatusResponse;
  players: PlayerSeasonStatsRow[];
  anonymousCount: number;
}

export interface TeamRosterResponse {
  leagueId: number;
  teamId: number;
  teamName: string;
  hasFullScouting: boolean;
  boxscoreStatus: LeagueBoxscoreStatusResponse;
  players: PlayerSeasonStatsRow[];
  anonymousSummary: PlayerSeasonStatsRow | null;
}

export interface PlayerPercentiles {
  ppg: number;
  threePg: number;
  ftPct: number;
  effPg: number;
  foulDiscipline: number;
  rpg?: number;
  apg?: number;
  spg?: number;
}

export interface PlayerGameLogEntry {
  matchId: number;
  matchDay: number;
  kickoffDate: string | null;
  opponentTeamId: number;
  opponentName: string;
  opponentShortName: string;
  isHome: boolean;
  teamScore: number | null;
  oppScore: number | null;
  pts: number;
  twoMade: number;
  threeMade: number;
  ftMade: number;
  ftAtt: number;
  fouls: number;
  eff: number;
  reb?: number;
  ast?: number;
  stl?: number;
  blk?: number;
  to?: number;
  min?: number;
}

export interface PlayerDetailResponse {
  leagueId: number;
  leagueName: string;
  hasFullScouting: boolean;
  player: PlayerSeasonStatsRow;
  percentiles: PlayerPercentiles;
  seasonHighPts: number;
  doubleDigitGames: number;
  gameLog: PlayerGameLogEntry[];
}

export interface MatchQuarterBreakdownPoint {
  label: string;
  homePts: number;
  guestPts: number;
  homeCum: number;
  guestCum: number;
  leadDiff: number;
}

export interface MatchTeamComparisonRow {
  key: string;
  label: string;
  home: number;
  guest: number;
  unit?: string;
  fullScoutingOnly?: boolean;
  lowerIsBetter?: boolean;
}

export interface MatchBoxscorePlayerRow {
  personId: number;
  name: string;
  jerseyNo?: string | null;
  teamId: number;
  isHome: boolean;
  isAnonymous: boolean;
  pts: number;
  twoMade: number;
  threeMade: number;
  ftMade: number;
  ftAtt: number;
  ftPct: number;
  fouls: number;
  eff: number;
  minutes?: number;
  rebOff?: number;
  rebDef?: number;
  rebTotal?: number;
  assists?: number;
  steals?: number;
  blocks?: number;
  turnovers?: number;
}

export interface MatchH2HMeetingSummary {
  matchId: number;
  matchDay: number;
  kickoffDate: string | null;
  homeTeamId: number;
  homeTeamName: string;
  homeTeamShortName: string;
  guestTeamId: number;
  guestTeamName: string;
  guestTeamShortName: string;
  result: string;
  winnerTeamId: number | null;
}

export interface MatchTeamPreviewInfo {
  teamId: number;
  teamName: string;
  shortName: string;
  rank: number | null;
  games: number;
  wins: number;
  losses: number;
  winRatePct: number;
  ppg: number;
  oppg: number;
  diff: number;
  form: FormResult[];
}

export type MatchFavoriteSide = 'home' | 'guest' | 'even';

export type MatchPredictionReasonKey =
  | 'net_rating'
  | 'win_rate'
  | 'form'
  | 'home_away'
  | 'rank'
  | 'h2h'
  | 'sample_size';

export interface MatchPredictionReason {
  key: MatchPredictionReasonKey;
  label: string;
  favors: MatchFavoriteSide;
}

export interface MatchPreGamePrediction {
  homeWinPct: number;
  guestWinPct: number;
  favorite: MatchFavoriteSide;
  reasons: MatchPredictionReason[];
}

export interface MatchPreGamePreview {
  home: MatchTeamPreviewInfo;
  guest: MatchTeamPreviewInfo;
  h2hMeetings: MatchH2HMeetingSummary[];
  prediction: MatchPreGamePrediction;
}

export interface MatchStatsResponse {
  matchId: number;
  leagueId: number;
  isFinished: boolean;
  hasBoxscore: boolean;
  hasFullScouting: boolean;
  quarters: MatchQuarterBreakdownPoint[];
  teamComparison: MatchTeamComparisonRow[];
  homeBoxscore: MatchBoxscorePlayerRow[];
  guestBoxscore: MatchBoxscorePlayerRow[];
  topPerformers: MatchBoxscorePlayerRow[];
  preGamePreview: MatchPreGamePreview | null;
}

export type GlobalPlayerSortMetric = PlayerSortMetric | 'games';

export interface GlobalPlayersQuery {
  q?: string;
  leagueId?: number;
  teamId?: number;
  minGames?: number;
  sortBy?: GlobalPlayerSortMetric;
  sortDir?: 'asc' | 'desc';
  limit?: number;
}

export interface GlobalPlayerSummary {
  personId: number;
  name: string;
  jerseyNo: string | null;
  primaryTeamId: number;
  primaryTeamName: string;
  primaryTeamShortName: string;
  primaryLeagueId: number;
  primaryLeagueName: string;
  competitionsCount: number;
  games: number;
  pts: number;
  ppg: number;
  twoMade: number;
  threeMade: number;
  threePg: number;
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

export interface SyncedLeagueCoverageItem {
  leagueId: number;
  leagueName: string;
  playerCount: number;
}

export interface GlobalPlayersResponse {
  players: GlobalPlayerSummary[];
  totalMatched: number;
  totalCachedPlayers: number;
  totalCachedLeagues: number;
  totalCachedMatches: number;
  syncedLeagues: SyncedLeagueCoverageItem[];
}

export interface GlobalPlayerCompetitionSummary {
  leagueId: number;
  leagueName: string;
  teamId: number;
  teamName: string;
  teamShortName: string;
  isCup: boolean;
  games: number;
  pts: number;
  ppg: number;
  threePg: number;
  ftPct: number;
  effPg: number;
}

export interface GlobalPlayerHighlights {
  highPts: number;
  highPtsMatchId: number | null;
  highPtsOpponent: string | null;
  highThree: number;
  highEff: number;
  doubleDigitGames: number;
  perfectFtGames: number;
}

export interface GlobalPlayerProfileResponse {
  personId: number;
  name: string;
  jerseyNo: string | null;
  selectedLeagueId: number | null;
  primaryTeamId: number;
  primaryTeamName: string;
  primaryLeagueId: number;
  primaryLeagueName: string;
  competitions: GlobalPlayerCompetitionSummary[];
  stats: GlobalPlayerSummary;
  highlights: GlobalPlayerHighlights;
  percentiles: PlayerPercentiles | null;
  gameLog: Array<
    PlayerGameLogEntry & {
      leagueId: number;
      leagueName: string;
      result: string | null;
      teamOutcome: FormResult | null;
    }
  >;
  hasFullScouting: boolean;
}
