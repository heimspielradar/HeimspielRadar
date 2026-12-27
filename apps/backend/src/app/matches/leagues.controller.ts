import {
  Controller,
  Get,
  Optional,
  Param,
  ParseIntPipe,
  Post,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  LeagueBoxscoreStatusResponse,
  LeagueDashboardResponse,
  LeaguePlayersResponse,
  LeagueSummary,
  PlayerDetailResponse,
  PlayerSortMetric,
  TeamDetailResponse,
  TeamRosterResponse,
} from '@heimspielradar/shared-types';
import { BoxscoreSyncService } from '../scraper/boxscore-sync.service';
import { LeagueStatsService } from './league-stats.service';
import { PlayerStatsService } from './player-stats.service';

function parseSortMetric(value?: string): PlayerSortMetric | undefined {
  switch (value) {
    case 'ppg':
    case 'pts':
    case 'effPg':
    case 'threePg':
    case 'threeMade':
    case 'ftPct':
    case 'foulsPg':
    case 'rpg':
    case 'apg':
    case 'spg':
      return value;
    default:
      return undefined;
  }
}

@Controller('leagues')
export class LeaguesController {
  constructor(
    private readonly leagueStatsService: LeagueStatsService,
    @Optional() private readonly boxscoreSyncService?: BoxscoreSyncService,
    @Optional() private readonly playerStatsService?: PlayerStatsService
  ) {}

  @Get()
  async getLeagues(
    @Query('q') q?: string,
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
    @Query('radiusKm') radiusKm?: string
  ): Promise<LeagueSummary[]> {
    const parsedLat =
      lat !== undefined && lat !== '' ? parseFloat(lat) : undefined;

    const parsedLng =
      lng !== undefined && lng !== '' ? parseFloat(lng) : undefined;

    const parsedRadiusKm =
      radiusKm !== undefined && radiusKm !== ''
        ? parseFloat(radiusKm)
        : undefined;

    return this.leagueStatsService.findLeagues({
      q,
      lat:
        parsedLat !== undefined && !Number.isNaN(parsedLat)
          ? parsedLat
          : undefined,
      lng:
        parsedLng !== undefined && !Number.isNaN(parsedLng)
          ? parsedLng
          : undefined,
      radiusKm:
        parsedRadiusKm !== undefined && !Number.isNaN(parsedRadiusKm)
          ? parsedRadiusKm
          : undefined,
    });
  }

  @Get(':id/dashboard')
  async getLeagueDashboard(
    @Param('id', ParseIntPipe) id: number
  ): Promise<LeagueDashboardResponse> {
    return this.leagueStatsService.getLeagueDashboard(id);
  }

  @Get(':id/boxscores/status')
  async getLeagueBoxscoreStatus(
    @Param('id', ParseIntPipe) id: number
  ): Promise<LeagueBoxscoreStatusResponse> {
    if (!this.boxscoreSyncService) {
      throw new ServiceUnavailableException(
        'BoxscoreSyncService is not available'
      );
    }

    return this.boxscoreSyncService.getLeagueBoxscoreStatus(id);
  }

  @Post(':id/boxscores/sync')
  async syncLeagueBoxscores(
    @Param('id', ParseIntPipe) id: number
  ): Promise<LeagueBoxscoreStatusResponse> {
    if (!this.boxscoreSyncService) {
      throw new ServiceUnavailableException(
        'BoxscoreSyncService is not available'
      );
    }

    return this.boxscoreSyncService.enqueueLeagueBoxscoreSync(id);
  }

  @Get(':id/players')
  async getLeaguePlayers(
    @Param('id', ParseIntPipe) id: number,
    @Query('q') q?: string,
    @Query('teamId') teamId?: string,
    @Query('minGames') minGames?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortDir') sortDir?: string
  ): Promise<LeaguePlayersResponse> {
    if (!this.playerStatsService) {
      throw new ServiceUnavailableException(
        'PlayerStatsService is not available'
      );
    }

    const parsedTeamId =
      teamId !== undefined && teamId !== '' ? parseInt(teamId, 10) : undefined;

    const parsedMinGames =
      minGames !== undefined && minGames !== ''
        ? parseInt(minGames, 10)
        : undefined;

    const resolvedSortBy = parseSortMetric(sortBy);

    const resolvedSortDir =
      sortDir === 'asc' || sortDir === 'desc' ? sortDir : undefined;

    return this.playerStatsService.getLeaguePlayers(id, {
      q,
      teamId:
        parsedTeamId !== undefined && !Number.isNaN(parsedTeamId)
          ? parsedTeamId
          : undefined,
      minGames:
        parsedMinGames !== undefined && !Number.isNaN(parsedMinGames)
          ? parsedMinGames
          : undefined,
      sortBy: resolvedSortBy,
      sortDir: resolvedSortDir,
    });
  }

  @Get(':id/players/:personId')
  async getPlayerDetail(
    @Param('id', ParseIntPipe) id: number,
    @Param('personId', ParseIntPipe) personId: number
  ): Promise<PlayerDetailResponse> {
    if (!this.playerStatsService) {
      throw new ServiceUnavailableException(
        'PlayerStatsService is not available'
      );
    }

    return this.playerStatsService.getPlayerDetail(id, personId);
  }

  @Get(':id/teams/:teamId/roster')
  async getTeamRoster(
    @Param('id', ParseIntPipe) id: number,
    @Param('teamId', ParseIntPipe) teamId: number
  ): Promise<TeamRosterResponse> {
    if (!this.playerStatsService) {
      throw new ServiceUnavailableException(
        'PlayerStatsService is not available'
      );
    }

    return this.playerStatsService.getTeamRoster(id, teamId);
  }

  @Get(':id/teams/:teamId')
  async getTeamDetail(
    @Param('id', ParseIntPipe) id: number,
    @Param('teamId', ParseIntPipe) teamId: number
  ): Promise<TeamDetailResponse> {
    return this.leagueStatsService.getTeamDetail(id, teamId);
  }
}
