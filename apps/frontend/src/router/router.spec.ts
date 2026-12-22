import { parseMatchIdFromSearch, parseRoute } from './router';

describe('router URL parsing', () => {
  it('parses root / path with optional ?matchId=', () => {
    expect(parseRoute('/')).toEqual({
      name: 'main',
      path: '/',
      matchId: null,
    });

    expect(parseRoute('', '?matchId=42')).toEqual({
      name: 'main',
      path: '/',
      matchId: 42,
    });
  });

  it('parses /settings path and sub-routes', () => {
    expect(parseRoute('/settings')).toEqual({
      name: 'settings',
      path: '/settings',
    });
    expect(parseRoute('/settings/')).toEqual({
      name: 'settings',
      path: '/settings',
    });
    expect(parseRoute('/settings/notifications')).toEqual({
      name: 'settings',
      path: '/settings/notifications',
    });
    expect(parseRoute('/settings/storage')).toEqual({
      name: 'settings',
      path: '/settings/storage',
    });
    expect(parseRoute('/settings/system')).toEqual({
      name: 'settings',
      path: '/settings/system',
    });
  });

  it('parses /matches/:id with valid integer id', () => {
    expect(parseRoute('/matches/9001')).toEqual({
      name: 'match-detail',
      path: '/matches/9001',
      matchId: 9001,
    });
  });

  it('parses /story and /creator paths', () => {
    expect(parseRoute('/story')).toEqual({
      name: 'story-hub',
      path: '/story',
    });
    expect(parseRoute('/creator')).toEqual({
      name: 'story-hub',
      path: '/creator',
    });
  });

  it('parses /story/:id with valid integer id', () => {
    expect(parseRoute('/story/42')).toEqual({
      name: 'story-match',
      path: '/story/42',
      matchId: 42,
    });
  });

  it('parses /admin path and subpaths', () => {
    expect(parseRoute('/admin')).toEqual({
      name: 'admin',
      path: '/admin',
    });
    expect(parseRoute('/admin/matches')).toEqual({
      name: 'admin',
      path: '/admin',
    });
  });

  it('parses /leagues, /leagues/:id, and /leagues/:leagueId/teams/:teamId', () => {
    expect(parseRoute('/leagues')).toEqual({
      name: 'leagues-hub',
      path: '/leagues',
    });
    expect(parseRoute('/leagues/')).toEqual({
      name: 'leagues-hub',
      path: '/leagues',
    });
    expect(parseRoute('/leagues/42')).toEqual({
      name: 'league-dashboard',
      path: '/leagues/42',
      leagueId: 42,
    });
    expect(parseRoute('/leagues/42/teams/108')).toEqual({
      name: 'team-detail',
      path: '/leagues/42/teams/108',
      leagueId: 42,
      teamId: 108,
    });
    expect(parseRoute('/leagues/224/teams/306')).toEqual({
      name: 'team-detail',
      path: '/leagues/224/teams/306',
      leagueId: 224,
      teamId: 306,
    });
  });

  it('parses /players, /players/compare, and /players/:personId with optional ?leagueId=', () => {
    expect(parseRoute('/players')).toEqual({
      name: 'players-hub',
      path: '/players',
    });

    expect(parseRoute('/players/compare', '?ids=101,202')).toEqual({
      name: 'player-compare',
      path: '/players/compare',
    });

    expect(parseRoute('/players/12345')).toEqual({
      name: 'player-profile',
      path: '/players/12345',
      personId: 12345,
      leagueId: null,
    });

    expect(parseRoute('/players/12345', '?leagueId=224')).toEqual({
      name: 'player-profile',
      path: '/players/12345',
      personId: 12345,
      leagueId: 224,
    });
  });

  it('parses /teams and canonical /teams/:teamId with optional ?leagueId=', () => {
    expect(parseRoute('/teams')).toEqual({
      name: 'teams-hub',
      path: '/teams',
    });
    expect(parseRoute('/teams/')).toEqual({
      name: 'teams-hub',
      path: '/teams',
    });
    expect(parseRoute('/teams/306')).toEqual({
      name: 'team-detail',
      path: '/teams/306',
      teamId: 306,
      leagueId: null,
    });
    expect(parseRoute('/teams/306', '?leagueId=224')).toEqual({
      name: 'team-detail',
      path: '/teams/306',
      teamId: 306,
      leagueId: 224,
    });
    expect(parseRoute('/teams/306', '?leagueId=invalid')).toEqual({
      name: 'team-detail',
      path: '/teams/306',
      teamId: 306,
      leagueId: null,
    });
  });

  it('returns not-found for unknown paths', () => {
    expect(parseRoute('/unknown-page')).toEqual({
      name: 'not-found',
      path: '/unknown-page',
    });
    expect(parseRoute('/matches/abc')).toEqual({
      name: 'not-found',
      path: '/matches/abc',
    });
    expect(parseRoute('/leagues/abc')).toEqual({
      name: 'not-found',
      path: '/leagues/abc',
    });
    expect(parseRoute('/leagues/0')).toEqual({
      name: 'not-found',
      path: '/leagues/0',
    });
    expect(parseRoute('/leagues/42/teams/xyz')).toEqual({
      name: 'not-found',
      path: '/leagues/42/teams/xyz',
    });
    expect(parseRoute('/teams/0')).toEqual({
      name: 'not-found',
      path: '/teams/0',
    });
    expect(parseRoute('/teams/abc')).toEqual({
      name: 'not-found',
      path: '/teams/abc',
    });
  });

  describe('parseMatchIdFromSearch', () => {
    it('returns matchId number when valid', () => {
      expect(parseMatchIdFromSearch('?matchId=123')).toBe(123);
      expect(parseMatchIdFromSearch('matchId=456&foo=bar')).toBe(456);
    });

    it('returns null when absent or invalid', () => {
      expect(parseMatchIdFromSearch('')).toBeNull();
      expect(parseMatchIdFromSearch('?foo=bar')).toBeNull();
      expect(parseMatchIdFromSearch('?matchId=invalid')).toBeNull();
      expect(parseMatchIdFromSearch('?matchId=-5')).toBeNull();
    });
  });
});
