import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import {
  LeagueDashboardResponse,
  LeagueSummary,
  TeamDetailResponse,
} from '@sundayleague/shared-types';
import { LeagueStatsService } from './league-stats.service';

@Controller('leagues')
export class LeaguesController {
  constructor(private readonly leagueStatsService: LeagueStatsService) {}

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

  @Get(':id/teams/:teamId')
  async getTeamDetail(
    @Param('id', ParseIntPipe) id: number,
    @Param('teamId', ParseIntPipe) teamId: number
  ): Promise<TeamDetailResponse> {
    return this.leagueStatsService.getTeamDetail(id, teamId);
  }
}
