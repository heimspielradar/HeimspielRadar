import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { GlobalPlayerSortMetric } from '@heimspielradar/shared-types';
import { PlayerStatsService } from './player-stats.service';

const VALID_SORT_METRICS: ReadonlyMap<string, GlobalPlayerSortMetric> = new Map([
  ['ppg', 'ppg'],
  ['pts', 'pts'],
  ['effPg', 'effPg'],
  ['threePg', 'threePg'],
  ['threeMade', 'threeMade'],
  ['ftPct', 'ftPct'],
  ['foulsPg', 'foulsPg'],
  ['games', 'games'],
  ['rpg', 'rpg'],
  ['apg', 'apg'],
  ['spg', 'spg'],
]);

@Controller('players')
export class PlayersController {
  constructor(private readonly playerStatsService: PlayerStatsService) {}

  @Get()
  async searchPlayers(
    @Query('q') q?: string,
    @Query('leagueId') leagueId?: string,
    @Query('teamId') teamId?: string,
    @Query('minGames') minGames?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortDir') sortDir?: string,
    @Query('limit') limit?: string
  ) {
    const parsedLeagueId = leagueId ? Number.parseInt(leagueId, 10) : undefined;
    const parsedTeamId = teamId ? Number.parseInt(teamId, 10) : undefined;
    const parsedMinGames = minGames ? Number.parseInt(minGames, 10) : undefined;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : undefined;

    const safeSortBy = sortBy ? VALID_SORT_METRICS.get(sortBy) : undefined;

    return this.playerStatsService.searchGlobalPlayers({
      q,
      leagueId:
        parsedLeagueId && Number.isFinite(parsedLeagueId)
          ? parsedLeagueId
          : undefined,
      teamId:
        parsedTeamId && Number.isFinite(parsedTeamId)
          ? parsedTeamId
          : undefined,
      minGames:
        parsedMinGames && Number.isFinite(parsedMinGames)
          ? parsedMinGames
          : undefined,
      sortBy: safeSortBy,
      sortDir: sortDir === 'asc' ? 'asc' : 'desc',
      limit:
        parsedLimit && Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });
  }

  @Get('summary')
  async getPlayersSummary(@Query('ids') ids?: string) {
    if (!ids?.trim()) {
      return [];
    }

    const parsedIds = ids
      .split(',')
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((id) => Number.isFinite(id) && id > 0);

    return this.playerStatsService.getPlayersSummary(parsedIds);
  }

  @Get(':personId')
  async getPlayerProfile(
    @Param('personId', ParseIntPipe) personId: number,
    @Query('leagueId') leagueId?: string
  ) {
    if (personId <= 0) {
      throw new BadRequestException('Invalid personId');
    }

    const parsedLeagueId = leagueId ? Number.parseInt(leagueId, 10) : null;

    return this.playerStatsService.getGlobalPlayerProfile(
      personId,
      parsedLeagueId && Number.isFinite(parsedLeagueId) ? parsedLeagueId : null
    );
  }

  @Post('sync-league/:leagueId')
  async syncLeagueBoxscores(@Param('leagueId', ParseIntPipe) leagueId: number) {
    if (leagueId <= 0) {
      throw new BadRequestException('Invalid leagueId');
    }

    const status =
      await this.playerStatsService.enqueueLeagueBoxscoresForPlayers(leagueId);

    return {
      success: Boolean(status),
      boxscoreStatus: status,
    };
  }
}
