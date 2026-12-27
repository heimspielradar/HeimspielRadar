import {
  Controller,
  Get,
  NotFoundException,
  Optional,
  Param,
  ParseIntPipe,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { MatchStatsResponse } from '@heimspielradar/shared-types';
import { MatchesService } from './matches.service';
import { PlayerStatsService } from './player-stats.service';

function parseStringArrayParam(value?: string | string[]): string[] | undefined {
  if (!value) {
    return undefined;
  }

  const rawItems = Array.isArray(value) ? value : [value];

  const parsed = rawItems
    .flatMap((item) => item.split(','))
    .map((item) => item.trim())
    .filter(Boolean);

  return parsed.length > 0 ? parsed : undefined;
}

function parseNumberArrayParam(value?: string | string[]): number[] | undefined {
  const strings = parseStringArrayParam(value);

  if (!strings) {
    return undefined;
  }

  const numbers = strings
    .map((item) => parseInt(item, 10))
    .filter((num) => !Number.isNaN(num));

  return numbers.length > 0 ? numbers : undefined;
}

@Controller('matches')
export class MatchesController {
  constructor(
    private readonly matchesService: MatchesService,
    @Optional() private readonly playerStatsService?: PlayerStatsService
  ) {}

  @Get()
  async getMatches(
    @Query('date') date?: string,
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
    @Query('radiusKm') radiusKm?: string,
    @Query('leagueId') leagueId?: string,
    @Query('leagueIds') leagueIds?: string | string[],
    @Query('genders') genders?: string | string[],
    @Query('ageClasses') ageClasses?: string | string[],
    @Query('skillLevels') skillLevels?: string | string[],
    @Query('onlyUpcoming') onlyUpcoming?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('teamQuery') teamQuery?: string,
    @Query('teamIds') teamIds?: string | string[]
  ) {
    return this.matchesService.findMatches({
      date,
      dateFrom,
      dateTo,
      teamQuery,
      teamIds: parseNumberArrayParam(teamIds),
      lat: lat ? parseFloat(lat) : undefined,
      lng: lng ? parseFloat(lng) : undefined,
      radiusKm: radiusKm ? parseFloat(radiusKm) : undefined,
      leagueId: leagueId ? parseInt(leagueId, 10) : undefined,
      leagueIds: parseNumberArrayParam(leagueIds),
      genders: parseStringArrayParam(genders),
      ageClasses: parseStringArrayParam(ageClasses),
      skillLevels: parseStringArrayParam(skillLevels),
      onlyUpcoming:
        onlyUpcoming === 'true' || onlyUpcoming === '1' ? true : undefined,
    });
  }

  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @Get('teams')
  async getTeams(@Query('q') query?: string) {
    return this.matchesService.findTeamSuggestions(query ?? '');
  }

  @Get(':id/stats')
  async getMatchStats(
    @Param('id', ParseIntPipe) id: number
  ): Promise<MatchStatsResponse> {
    if (!this.playerStatsService) {
      throw new ServiceUnavailableException(
        'PlayerStatsService is not available'
      );
    }

    return this.playerStatsService.getMatchStats(id);
  }

  @Get(':id')
  async getMatchById(@Param('id', ParseIntPipe) id: number) {
    const match = await this.matchesService.findById(id);

    if (!match) {
      throw new NotFoundException(`Match with ID ${id} not found`);
    }

    return match;
  }
}

