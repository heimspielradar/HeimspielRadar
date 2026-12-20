import { Injectable, Logger } from '@nestjs/common';
import { MatchQuarterScoresRow } from '../database/schema';

export interface DbbTeam {
  seasonTeamId?: number;
  teamCompetitionId?: number;
  teamPermanentId?: number;
  teamname: string;
  teamnameSmall?: string;
  clubId?: number;
  verzicht?: boolean;
}

export interface DbbMatch {
  matchId: number;
  matchDay: number;
  matchNo?: number;
  kickoffDate: string | null; // 'YYYY-MM-DD'
  kickoffTime: string | null; // 'HH:mm'
  homeTeam: DbbTeam | null;
  guestTeam: DbbTeam | null;
  result?: string;
  ergebnisbestaetigt?: boolean;
}

export interface DbbLigaData {
  seasonId?: number;
  seasonName?: string;
  ligaId: number;
  liganame: string | null;
  liganr?: number;
  skName?: string;
  akName?: string;
  geschlecht?: string;
  verbandId?: number;
  verbandName?: string;
  bezirkName?: string;
  kreisname?: string;
}

export interface DbbVenue {
  id: number;
  bezeichnung: string;
  strasse: string;
  plz: string;
  ort: string;
}

export interface DbbMatchInfoResponse {
  data: {
    matchId: number;
    matchInfo?: {
      spielfeld?: DbbVenue;
      topPerformances?: unknown[];
      srList?: unknown[];
    };
    matchResult?: {
      heimEndstand?: number;
      gastEndstand?: number;
      heimHalbzeitstand?: number;
      gastHalbzeitstand?: number;
    };
  };
}

export interface DbbSpielplanResponse {
  data: {
    ligaData: DbbLigaData;
    matches: DbbMatch[];
  };
}

export interface DbbWamLigaResponse {
  data: {
    startAtIndex: number;
    hasMoreData: boolean;
    size: number;
    ligen: DbbLigaData[];
  };
}

export interface DbbActualMatch extends DbbMatch {
  abgesagt?: boolean;
  verzicht?: boolean;
  matchInfo?: {
    spielfeld?: DbbVenue;
    topPerformances?: unknown[];
    srList?: unknown[];
  } | null;
  matchResult?: {
    heimEndstand?: number;
    gastEndstand?: number;
    heimHalbzeitstand?: number;
    gastHalbzeitstand?: number;
  } | null;
}

export interface DbbTabelleEntry {
  rang: number;
  team: DbbTeam;
  anzspiele: number;
  anzGewinnpunkte?: number;
  anzVerlustpunkte?: number;
  s: number;
  n: number;
  koerbe: number;
  gegenKoerbe: number;
  korbdiff: number;
}

export interface DbbKreuztabelleMatch {
  matchId?: number;
  result?: string | null;
  ergebnisbestaetigt?: boolean;
}

export interface DbbKreuztabelle {
  teams?: DbbTeam[];
  results?: Record<string, DbbKreuztabelleMatch>;
}

export interface DbbTeamStatistik {
  team?: DbbTeam;
  stats?: Record<string, number | string | null>;
}

export interface DbbShotStatistic {
  made?: number | null;
  attempted?: number | null;
  quota?: number | null;
}

export interface DbbTeamStatisticEntry {
  pts?: number | null;
  twoPoints?: DbbShotStatistic | null;
  threePoints?: DbbShotStatistic | null;
  onePoints?: DbbShotStatistic | null;
  fouls?: number | null;
  eff?: number | null;
  rt?: number | null;
  as?: number | null;
  st?: number | null;
  bs?: number | null;
  to?: number | null;
  tableTeamEntry: {
    rang?: number | null;
    anzspiele?: number | null;
    team: DbbTeam;
  };
}

export interface DbbTeamStatisticResponse {
  status?: string;
  message?: string;
  data?: {
    ligaData?: DbbLigaData | null;
    teamStatistik?: {
      statisticEntries?: DbbTeamStatisticEntry[] | null;
    } | null;
  } | null;
}

export interface DbbCompetitionActualResponse {
  status?: string;
  message?: string;
  data: {
    prevSpieltag?: number | null;
    selSpieltag?: number | null;
    selSpielDatum?: string | null;
    nextSpieltag?: number | null;
    ligaData: DbbLigaData;
    spieltage?: unknown[] | null;
    matches: DbbActualMatch[];
    tabelle: {
      ligaData?: DbbLigaData | null;
      entries: DbbTabelleEntry[];
      bbl?: boolean;
    };
    kreuztabelle?: DbbKreuztabelle | null;
    teamStatistik?: DbbTeamStatistik | null;
  };
}

export interface DbbBoxscorePlayerPerson {
  id?: number | null;
  vorname?: string | null;
  nachname?: string | null;
  anonym?: boolean | null;
}

export interface DbbBoxscorePlayer {
  playerId?: number | null;
  no?: string | null;
  person?: DbbBoxscorePlayerPerson | null;
  anonym?: boolean | null;
}

export interface DbbBoxscorePlayerStat {
  esz?: number | null;
  pts?: number | null;
  twoPoints?: DbbShotStatistic | null;
  threePoints?: DbbShotStatistic | null;
  wt?: DbbShotStatistic | null;
  onePoints?: DbbShotStatistic | null;
  ro?: number | null;
  rd?: number | null;
  rt?: number | null;
  as?: number | null;
  st?: number | null;
  to?: number | null;
  bs?: number | null;
  fouls?: number | null;
  eff?: number | null;
  player?: DbbBoxscorePlayer | null;
  isf?: boolean | null;
}

export interface DbbBoxscoreMatchResult {
  heimEndstand?: number | null;
  gastEndstand?: number | null;
  heimHalbzeitstand?: number | null;
  gastHalbzeitstand?: number | null;
  heimV1stand?: number | null;
  gastV1stand?: number | null;
  heimV3stand?: number | null;
  gastV3stand?: number | null;
  heimV4stand?: number | null;
  gastV4stand?: number | null;
  heimOt1stand?: number | null;
  gastOt1stand?: number | null;
  heimOt2stand?: number | null;
  gastOt2stand?: number | null;
}

export interface DbbBoxscorePayload {
  homePlayerStats?: DbbBoxscorePlayerStat[] | null;
  guestPlayerStats?: DbbBoxscorePlayerStat[] | null;
  homeTeamStats?: DbbBoxscorePlayerStat | null;
  guestTeamStats?: DbbBoxscorePlayerStat | null;
  homeTotalStats?: DbbBoxscorePlayerStat | null;
  guestTotalStats?: DbbBoxscorePlayerStat | null;
}

export interface DbbBoxscoreResponse {
  status?: string;
  message?: string;
  data?: {
    ligaData?: DbbLigaData | null;
    matchId?: number;
    matchDay?: number;
    result?: string | null;
    ergebnisbestaetigt?: boolean | null;
    statisticType?: number | null;
    matchResult?: DbbBoxscoreMatchResult | null;
    matchBoxscore?: DbbBoxscorePayload | null;
  } | null;
}

/**
 * Extracts per-quarter scores from a DBB boxscore matchResult.
 * NOTE: In the DBB boxscore payload, heimHalbzeitstand / gastHalbzeitstand
 * holds the Q2 quarter score (not cumulative halftime).
 */
export function extractQuarterScores(
  matchResult?: DbbBoxscoreMatchResult | null
): MatchQuarterScoresRow | null {
  if (!matchResult) {
    return null;
  }

  const scores: MatchQuarterScoresRow = {
    homeQ1: matchResult.heimV1stand ?? null,
    guestQ1: matchResult.gastV1stand ?? null,
    homeQ2: matchResult.heimHalbzeitstand ?? null,
    guestQ2: matchResult.gastHalbzeitstand ?? null,
    homeQ3: matchResult.heimV3stand ?? null,
    guestQ3: matchResult.gastV3stand ?? null,
    homeQ4: matchResult.heimV4stand ?? null,
    guestQ4: matchResult.gastV4stand ?? null,
    homeOt1: matchResult.heimOt1stand ?? null,
    guestOt1: matchResult.gastOt1stand ?? null,
    homeOt2: matchResult.heimOt2stand ?? null,
    guestOt2: matchResult.gastOt2stand ?? null,
  };

  const hasAnyScore = Object.values(scores).some((val) => val !== null);

  if (!hasAnyScore) {
    return null;
  }

  return scores;
}

@Injectable()
export class DbbClientService {
  private readonly logger = new Logger(DbbClientService.name);
  private readonly baseUrl = 'https://www.basketball-bund.net';
  private readonly defaultHeaders = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Accept: 'application/json, text/plain, */*',
  };

  /**
   * Helper method to fetch and parse JSON from the DBB REST API with default headers.
   */
  async fetchJson<T>(url: string, errorPrefix = 'Failed to fetch'): Promise<T> {
    this.logger.debug(`Fetching from: ${url}`);

    const res = await fetch(url, { headers: this.defaultHeaders });

    if (!res.ok) {
      throw new Error(`${errorPrefix}: ${res.status} ${res.statusText}`);
    }

    // SAFETY: DBB REST API guarantees payload conforms to requested type T
    return (await res.json()) as T;
  }

  /**
   * Fetches actual matchday fixtures, standings table, and cross-table for a competition.
   */
  async fetchCompetitionActual(
    liganr: number,
    rangeDays = 14
  ): Promise<DbbCompetitionActualResponse> {
    const url = `${this.baseUrl}/rest/competition/actual/id/${liganr}?rangeDays=${rangeDays}`;

    this.logger.debug(`Fetching competition actual from: ${url}`);

    return this.fetchJson<DbbCompetitionActualResponse>(
      url,
      `Failed to fetch competition actual for league ${liganr}`
    );
  }

  /**
   * Fetches aggregated team shooting and scouting statistics for a competition.
   */
  async fetchTeamStatistic(ligaId: number): Promise<DbbTeamStatisticResponse> {
    const url = `${this.baseUrl}/rest/competition/teamstatistic/id/${ligaId}`;
    this.logger.debug(`Fetching team statistic from: ${url}`);

    return this.fetchJson<DbbTeamStatisticResponse>(
      url,
      `Failed to fetch team statistic for league ${ligaId}`
    );
  }

  /**
   * Fetches the full schedule (spielplan) for a given competition/league.
   */
  async fetchSpielplan(ligaId: number): Promise<DbbSpielplanResponse> {
    const url = `${this.baseUrl}/rest/competition/spielplan/id/${ligaId}`;
    this.logger.debug(`Fetching spielplan from: ${url}`);

    return this.fetchJson<DbbSpielplanResponse>(
      url,
      `Failed to fetch spielplan for league ${ligaId}`
    );
  }

  /**
   * Fetches match details including venue (spielfeld), quarter scores, referees.
   */
  async fetchMatchInfo(matchId: number): Promise<DbbMatchInfoResponse> {
    const url = `${this.baseUrl}/rest/match/id/${matchId}/matchInfo`;
    this.logger.debug(`Fetching matchInfo for match: ${matchId}`);

    return this.fetchJson<DbbMatchInfoResponse>(
      url,
      `Failed to fetch matchInfo for match ${matchId}`
    );
  }

  /**
   * Fetches full match boxscore (quarter scores + home/guest player stats) for a played match.
   */
  async fetchMatchBoxscore(matchId: number): Promise<DbbBoxscoreResponse> {
    const url = `${this.baseUrl}/rest/match/id/${matchId}/boxscore`;
    this.logger.debug(`Fetching boxscore for match: ${matchId}`);

    return this.fetchJson<DbbBoxscoreResponse>(
      url,
      `Failed to fetch boxscore for match ${matchId}`
    );
  }

  /**
   * Fetches leagues for Baden-Württemberg (or specified verbandId) using WAM pagination.
   */
  async fetchWamLeagues(
    verbandId = 1,
    startAtIndex = 0
  ): Promise<DbbWamLigaResponse> {
    const url = `${this.baseUrl}/rest/wam/liga/list?startAtIndex=${startAtIndex}`;
    const payload = { token: 0, verbandIds: [verbandId] };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        ...this.defaultHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`Failed to fetch WAM leagues at index ${startAtIndex}: ${res.status} ${res.statusText}`);
    }

    // SAFETY: DBB REST API guarantees DbbWamLigaResponse payload schema
    return (await res.json()) as DbbWamLigaResponse;
  }

  /**
   * Fetches all leagues for Baden-Württemberg (or specified verbandId) by paginating through WAM until complete.
   */
  async fetchAllWamLeagues(verbandId = 1): Promise<DbbLigaData[]> {
    this.logger.log(`Starting pagination to discover all leagues for verbandId: ${verbandId}`);
    let startIndex = 0;
    let hasMore = true;
    const allLeagues: DbbLigaData[] = [];

    while (hasMore) {
      this.logger.debug(`Fetching WAM leagues page starting at index ${startIndex}...`);
      const response = await this.fetchWamLeagues(verbandId, startIndex);
      const ligen = response.data?.ligen || [];

      if (ligen.length === 0) {
        break;
      }

      for (const liga of ligen) {
        allLeagues.push(liga);
      }

      hasMore = Boolean(response.data?.hasMoreData);
      startIndex += ligen.length;
    }

    this.logger.log(`Discovered ${allLeagues.length} total leagues for verbandId ${verbandId}`);

    return allLeagues;
  }

  /**
   * Fetches active leagues for an association (alias for fetchAllWamLeagues).
   */
  async fetchLeagues(verbandId = 1): Promise<DbbLigaData[]> {
    return this.fetchAllWamLeagues(verbandId);
  }
}

