export type RouteName =
  | 'main'
  | 'leagues-hub'
  | 'league-dashboard'
  | 'teams-hub'
  | 'team-detail'
  | 'players-hub'
  | 'player-compare'
  | 'player-profile'
  | 'settings'
  | 'match-detail'
  | 'story-hub'
  | 'story-match'
  | 'admin'
  | 'not-found';

export interface MainRoute {
  name: 'main';
  path: '/';
  matchId?: number | null;
}

export interface LeaguesHubRoute {
  name: 'leagues-hub';
  path: '/leagues';
}

export interface LeagueDashboardRoute {
  name: 'league-dashboard';
  path: string;
  leagueId: number;
}

export interface TeamsHubRoute {
  name: 'teams-hub';
  path: '/teams';
}

export interface TeamDetailRoute {
  name: 'team-detail';
  path: string;
  teamId: number;
  leagueId?: number | null;
}

export interface PlayersHubRoute {
  name: 'players-hub';
  path: '/players';
}

export interface PlayerCompareRoute {
  name: 'player-compare';
  path: '/players/compare';
}

export interface PlayerProfileRoute {
  name: 'player-profile';
  path: string;
  personId: number;
  leagueId?: number | null;
}

export type SettingsRoutePath =
  | '/settings'
  | '/settings/notifications'
  | '/settings/storage'
  | '/settings/system';

export interface SettingsRoute {
  name: 'settings';
  path: SettingsRoutePath;
}

export interface MatchDetailRoute {
  name: 'match-detail';
  path: string;
  matchId: number;
}

export interface StoryHubRoute {
  name: 'story-hub';
  path: '/story' | '/creator';
}

export interface StoryMatchRoute {
  name: 'story-match';
  path: string;
  matchId: number;
}

export interface AdminRoute {
  name: 'admin';
  path: '/admin';
}

export interface NotFoundRoute {
  name: 'not-found';
  path: string;
}

export type Route =
  | MainRoute
  | LeaguesHubRoute
  | LeagueDashboardRoute
  | TeamsHubRoute
  | TeamDetailRoute
  | PlayersHubRoute
  | PlayerCompareRoute
  | PlayerProfileRoute
  | SettingsRoute
  | MatchDetailRoute
  | StoryHubRoute
  | StoryMatchRoute
  | AdminRoute
  | NotFoundRoute;

export type OverlayType =
  | 'venue'
  | 'filter-drawer'
  | 'nav-drawer'
  | 'kiosk-modal'
  | 'top-match-modal'
  | 'reminder-modal';

export interface RouterHistoryOverlayState {
  __overlay?: string;
  __type?: OverlayType;
}

export type RouterHistoryState = RouterHistoryOverlayState | null;

export interface OverlayRegistration {
  id: string;
  type: OverlayType;
  onClose: () => void;
  url?: string;
}

export interface NavigationOptions {
  replace?: boolean;
  viewMode?: 'map' | 'list';
}

export interface AppRouterContextValue {
  route: Route;
  currentPath: string;
  navigate: (path: string, options?: NavigationOptions) => void;
  back: () => void;
  openOverlay: (registration: OverlayRegistration) => () => void;
  closeOverlay: (id: string) => void;
  hasActiveOverlay: () => boolean;
}
