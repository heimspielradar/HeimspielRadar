import {
  FOLLOWED_TEAMS_STORAGE_KEY,
  loadFollowedTeams,
  saveFollowedTeams,
} from './followed-teams-storage';

describe('followed-teams-storage', () => {
  const store = new Map<string, string>();
  const originalLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    store.clear();

    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
        clear: () => {
          store.clear();
        },
      },
      configurable: true,
      writable: true,
    });
  });

  afterAll(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalLocalStorage,
      configurable: true,
      writable: true,
    });
  });

  it('returns empty array when storage is empty or malformed', () => {
    expect(loadFollowedTeams()).toEqual([]);

    store.set(FOLLOWED_TEAMS_STORAGE_KEY, '{invalid-json');
    expect(loadFollowedTeams()).toEqual([]);
  });

  it('persists, deduplicates, and normalizes followed team records', () => {
    saveFollowedTeams([
      {
        teamId: 306,
        name: 'SV Pfrondorf',
        leagueId: 224,
        leagueName: 'BBW4 Kreisliga Mitte',
        followedAt: '2026-12-20T12:00:00.000Z',
      },
      {
        teamId: 306,
        name: 'SV Pfrondorf Duplicate',
        leagueId: 33,
        leagueName: 'Bezirkspokal',
        followedAt: '2026-12-20T12:01:00.000Z',
      },
      {
        teamId: 102,
        name: 'MTV Stuttgart 2',
        followedAt: '2026-12-20T12:02:00.000Z',
      },
    ]);

    const loaded = loadFollowedTeams();

    expect(loaded).toHaveLength(2);
    expect(loaded[0]).toMatchObject({
      teamId: 306,
      name: 'SV Pfrondorf',
      leagueId: 224,
      leagueName: 'BBW4 Kreisliga Mitte',
    });
    expect(loaded[1]).toMatchObject({
      teamId: 102,
      name: 'MTV Stuttgart 2',
      leagueId: null,
      leagueName: null,
    });
  });

  it('filters out invalid teamId or empty name entries', () => {
    store.set(
      FOLLOWED_TEAMS_STORAGE_KEY,
      JSON.stringify([
        { teamId: -1, name: 'Invalid' },
        { teamId: 10, name: '   ' },
        { teamId: 42, name: 'TSV Valid' },
      ]),
    );

    const loaded = loadFollowedTeams();

    expect(loaded).toHaveLength(1);
    expect(loaded[0].teamId).toBe(42);
    expect(loaded[0].name).toBe('TSV Valid');
  });
});
