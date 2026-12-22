import type { Route } from './types';

function parsePositiveIntParam(search: string, key: string): number | null {
  if (!search) {
    return null;
  }

  const normalized = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(normalized);
  const raw = params.get(key);

  if (!raw) {
    return null;
  }

  const id = parseInt(raw, 10);

  return Number.isFinite(id) && id > 0 ? id : null;
}

export function parseMatchIdFromSearch(search: string): number | null {
  return parsePositiveIntParam(search, 'matchId');
}

export function parseLeagueIdFromSearch(search: string): number | null {
  return parsePositiveIntParam(search, 'leagueId');
}

export function parseRoute(pathname: string, search = ''): Route {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';

  if (cleanPath === '/') {
    const matchId = parseMatchIdFromSearch(search);

    return {
      name: 'main',
      path: '/',
      matchId,
    };
  }

  if (cleanPath === '/players') {
    return {
      name: 'players-hub',
      path: '/players',
    };
  }

  if (cleanPath === '/players/compare') {
    return {
      name: 'player-compare',
      path: '/players/compare',
    };
  }

  const canonicalPlayerMatch = cleanPath.match(/^\/players\/(\d+)$/);

  if (canonicalPlayerMatch) {
    const personId = parseInt(canonicalPlayerMatch[1], 10);

    if (Number.isFinite(personId) && personId > 0) {
      return {
        name: 'player-profile',
        path: cleanPath,
        personId,
        leagueId: parseLeagueIdFromSearch(search),
      };
    }
  }

  if (cleanPath === '/teams') {
    return {
      name: 'teams-hub',
      path: '/teams',
    };
  }

  const canonicalTeamMatch = cleanPath.match(/^\/teams\/(\d+)$/);

  if (canonicalTeamMatch) {
    const teamId = parseInt(canonicalTeamMatch[1], 10);

    if (Number.isFinite(teamId) && teamId > 0) {
      return {
        name: 'team-detail',
        path: cleanPath,
        teamId,
        leagueId: parseLeagueIdFromSearch(search),
      };
    }
  }

  if (cleanPath === '/leagues') {
    return {
      name: 'leagues-hub',
      path: '/leagues',
    };
  }

  const teamDetailMatch = cleanPath.match(/^\/leagues\/(\d+)\/teams\/(\d+)$/);

  if (teamDetailMatch) {
    const leagueId = parseInt(teamDetailMatch[1], 10);
    const teamId = parseInt(teamDetailMatch[2], 10);

    if (Number.isFinite(leagueId) && leagueId > 0 && Number.isFinite(teamId) && teamId > 0) {
      return {
        name: 'team-detail',
        path: cleanPath,
        leagueId,
        teamId,
      };
    }
  }

  const leagueDashboardMatch = cleanPath.match(/^\/leagues\/(\d+)$/);

  if (leagueDashboardMatch) {
    const leagueId = parseInt(leagueDashboardMatch[1], 10);

    if (Number.isFinite(leagueId) && leagueId > 0) {
      return {
        name: 'league-dashboard',
        path: cleanPath,
        leagueId,
      };
    }
  }

  if (
    cleanPath === '/settings' ||
    cleanPath === '/settings/notifications' ||
    cleanPath === '/settings/storage' ||
    cleanPath === '/settings/system'
  ) {
    return {
      name: 'settings',
      path: cleanPath,
    };
  }

  const matchDetailMatch = cleanPath.match(/^\/matches\/(\d+)$/);

  if (matchDetailMatch) {
    const matchId = parseInt(matchDetailMatch[1], 10);

    if (Number.isFinite(matchId) && matchId > 0) {
      return {
        name: 'match-detail',
        path: cleanPath,
        matchId,
      };
    }
  }

  const storyMatchMatch = cleanPath.match(/^\/story\/(\d+)$/);

  if (storyMatchMatch) {
    const matchId = parseInt(storyMatchMatch[1], 10);

    if (Number.isFinite(matchId) && matchId > 0) {
      return {
        name: 'story-match',
        path: cleanPath,
        matchId,
      };
    }
  }

  if (cleanPath === '/story') {
    return {
      name: 'story-hub',
      path: '/story',
    };
  }

  if (cleanPath === '/creator') {
    return {
      name: 'story-hub',
      path: '/creator',
    };
  }

  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
    return {
      name: 'admin',
      path: '/admin',
    };
  }

  return {
    name: 'not-found',
    path: cleanPath,
  };
}
