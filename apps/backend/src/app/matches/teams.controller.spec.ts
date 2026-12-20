import { Test, TestingModule } from '@nestjs/testing';
import { LeagueStatsService } from './league-stats.service';
import { parseSummaryTeamIds, TeamsController } from './teams.controller';

describe('TeamsController', () => {
  let controller: TeamsController;

  const service = {
    findTeams: jest.fn().mockResolvedValue([]),
    findTeamSummariesByIds: jest.fn().mockResolvedValue([]),
    getCanonicalTeamDetail: jest.fn().mockResolvedValue({}),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TeamsController],
      providers: [{ provide: LeagueStatsService, useValue: service }],
    }).compile();

    controller = module.get(TeamsController);
  });

  it('parses query params for GET /teams', async () => {
    await controller.getTeams(
      'alpha',
      '48.5',
      '9.1',
      '25',
      'BW',
      'männlich',
      'Senioren',
      'Bezirksliga',
      '10'
    );

    expect(service.findTeams).toHaveBeenCalledWith({
      q: 'alpha',
      lat: 48.5,
      lng: 9.1,
      radiusKm: 25,
      verband: 'BW',
      gender: 'männlich',
      ageClass: 'Senioren',
      skillLevel: 'Bezirksliga',
      limit: 10,
    });
  });

  it('ignores malformed numeric params', async () => {
    await controller.getTeams(undefined, 'x', '', 'nope', undefined, undefined, undefined, undefined, '-3');

    expect(service.findTeams).toHaveBeenCalledWith(
      expect.objectContaining({
        lat: undefined,
        lng: undefined,
        radiusKm: undefined,
        limit: undefined,
      })
    );
  });

  it('parses summary ids: dedupes, drops invalid, caps at 50', () => {
    expect(parseSummaryTeamIds('306,102,306,abc,0,-4, 7 ')).toEqual([306, 102, 7]);
    expect(parseSummaryTeamIds(['1,2', '3'])).toEqual([1, 2, 3]);
    expect(parseSummaryTeamIds(undefined)).toEqual([]);

    const many = Array.from({ length: 80 }, (_, i) => i + 1).join(',');

    expect(parseSummaryTeamIds(many)).toHaveLength(50);
  });

  it('delegates GET /teams/summary and /teams/:teamId', async () => {
    await controller.getTeamSummaries('306,102');
    expect(service.findTeamSummariesByIds).toHaveBeenCalledWith([306, 102]);

    await controller.getCanonicalTeamDetail(5, '7');
    expect(service.getCanonicalTeamDetail).toHaveBeenCalledWith(5, 7);

    await controller.getCanonicalTeamDetail(5, undefined);
    expect(service.getCanonicalTeamDetail).toHaveBeenLastCalledWith(5, undefined);
  });

  it('declares the summary route before the :teamId route', () => {
    const keys = Object.getOwnPropertyNames(TeamsController.prototype);

    expect(keys.indexOf('getTeamSummaries')).toBeLessThan(
      keys.indexOf('getCanonicalTeamDetail')
    );
  });
});
