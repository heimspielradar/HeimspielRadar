import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { TeamDetailResponse, TeamSummary } from '@heimspielradar/shared-types';
import { LeagueStatsService } from './league-stats.service';

const MAX_SUMMARY_TEAM_IDS = 50;

function parseOptionalFloat(value?: string): number | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }

  const parsed = parseFloat(value);

  return Number.isNaN(parsed) ? undefined : parsed;
}

function parseOptionalPositiveInt(value?: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  const trimmed = value.trim();

  if (!/^\d+$/.test(trimmed)) {
    return undefined;
  }

  const parsed = parseInt(trimmed, 10);

  return parsed > 0 ? parsed : undefined;
}

export function parseSummaryTeamIds(ids?: string | string[]): number[] {
  const rawList = Array.isArray(ids) ? ids : ids ? [ids] : [];
  const seen = new Set<number>();
  const parsed: number[] = [];

  for (const entry of rawList) {
    const parts = entry.split(',');

    for (const part of parts) {
      const id = parseOptionalPositiveInt(part);

      if (id !== undefined && !seen.has(id)) {
        seen.add(id);
        parsed.push(id);

        if (parsed.length >= MAX_SUMMARY_TEAM_IDS) {
          return parsed;
        }
      }
    }
  }

  return parsed;
}

@Controller('teams')
export class TeamsController {
  constructor(private readonly leagueStatsService: LeagueStatsService) {}

  @Get()
  async getTeams(
    @Query('q') q?: string,
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
    @Query('radiusKm') radiusKm?: string,
    @Query('verband') verband?: string,
    @Query('gender') gender?: string,
    @Query('ageClass') ageClass?: string,
    @Query('skillLevel') skillLevel?: string,
    @Query('limit') limit?: string
  ): Promise<TeamSummary[]> {
    const parsedLat = parseOptionalFloat(lat);
    const parsedLng = parseOptionalFloat(lng);
    const parsedRadiusKm = parseOptionalFloat(radiusKm);
    const parsedLimit = parseOptionalPositiveInt(limit);

    return this.leagueStatsService.findTeams({
      q,
      lat: parsedLat,
      lng: parsedLng,
      radiusKm: parsedRadiusKm,
      verband,
      gender,
      ageClass,
      skillLevel,
      limit: parsedLimit,
    });
  }

  @Get('summary')
  async getTeamSummaries(
    @Query('ids') ids?: string | string[]
  ): Promise<TeamSummary[]> {
    const parsedIds = parseSummaryTeamIds(ids);

    return this.leagueStatsService.findTeamSummariesByIds(parsedIds);
  }

  @Get(':teamId')
  async getCanonicalTeamDetail(
    @Param('teamId', ParseIntPipe) teamId: number,
    @Query('leagueId') leagueId?: string
  ): Promise<TeamDetailResponse> {
    const parsedLeagueId = parseOptionalPositiveInt(leagueId);

    return this.leagueStatsService.getCanonicalTeamDetail(
      teamId,
      parsedLeagueId
    );
  }
}
