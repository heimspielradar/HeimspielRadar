import * as React from 'react';

export const LEAGUE_FAVORITES_STORAGE_KEY = 'heimspielradar:league-favorites:v1';
export const LEAGUE_RECENT_STORAGE_KEY = 'heimspielradar:league-recent:v1';
export const MAX_RECENT_LEAGUES = 6;

const STORAGE_SYNC_EVENT = 'heimspielradar:league-prefs-updated';

function parseStoredIdList(raw: string | null, maxItems?: number): number[] {
  if (!raw) {
    return [];
  }

  try {
    // SAFETY: JSON.parse returns serialized storage data validated below with Array.isArray and Number.isFinite
    const parsed = JSON.parse(raw) as number[] | null;

    if (!Array.isArray(parsed)) {
      return [];
    }

    const result: number[] = [];
    const seen = new Set<number>();

    for (const item of parsed) {
      const id = Number(item);

      if (Number.isFinite(id) && id > 0 && !seen.has(id)) {
        seen.add(id);
        result.push(id);

        if (maxItems != null && result.length >= maxItems) {
          break;
        }
      }
    }

    return result;
  } catch {
    return [];
  }
}

function readStorageItem(key: string): string | null {
  try {
    const storage = globalThis.localStorage;

    if (!storage) {
      return null;
    }

    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorageItem(key: string, value: string): void {
  try {
    const storage = globalThis.localStorage;

    if (storage) {
      storage.setItem(key, value);
    }

    if (globalThis.dispatchEvent) {
      globalThis.dispatchEvent(new Event(STORAGE_SYNC_EVENT));
    }
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function loadFavoriteLeagueIds(): number[] {
  return parseStoredIdList(readStorageItem(LEAGUE_FAVORITES_STORAGE_KEY));
}

export function saveFavoriteLeagueIds(ids: number[]): void {
  const unique: number[] = [];
  const seen = new Set<number>();

  for (const rawId of ids) {
    const id = Number(rawId);

    if (Number.isFinite(id) && id > 0 && !seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }

  writeStorageItem(LEAGUE_FAVORITES_STORAGE_KEY, JSON.stringify(unique));
}

export function loadRecentLeagueIds(): number[] {
  return parseStoredIdList(
    readStorageItem(LEAGUE_RECENT_STORAGE_KEY),
    MAX_RECENT_LEAGUES,
  );
}

export function saveRecentLeagueIds(ids: number[]): void {
  const unique: number[] = [];
  const seen = new Set<number>();

  for (const rawId of ids) {
    const id = Number(rawId);

    if (Number.isFinite(id) && id > 0 && !seen.has(id)) {
      seen.add(id);
      unique.push(id);

      if (unique.length >= MAX_RECENT_LEAGUES) {
        break;
      }
    }
  }

  writeStorageItem(LEAGUE_RECENT_STORAGE_KEY, JSON.stringify(unique));
}

export interface UseLeagueFavoritesResult {
  favoriteIds: number[];
  recentIds: number[];
  isFavorite: (leagueId: number) => boolean;
  toggleFavorite: (leagueId: number) => void;
  recordRecentLeague: (leagueId: number) => void;
}

export function useLeagueFavorites(): UseLeagueFavoritesResult {
  const [favoriteIds, setFavoriteIds] = React.useState<number[]>(() =>
    loadFavoriteLeagueIds(),
  );

  const [recentIds, setRecentIds] = React.useState<number[]>(() =>
    loadRecentLeagueIds(),
  );

  React.useEffect(() => {
    const syncFromStorage = () => {
      setFavoriteIds(loadFavoriteLeagueIds());
      setRecentIds(loadRecentLeagueIds());
    };

    globalThis.addEventListener?.(STORAGE_SYNC_EVENT, syncFromStorage);
    globalThis.addEventListener?.('storage', syncFromStorage);

    return () => {
      globalThis.removeEventListener?.(STORAGE_SYNC_EVENT, syncFromStorage);
      globalThis.removeEventListener?.('storage', syncFromStorage);
    };
  }, []);

  const isFavorite = React.useCallback(
    (leagueId: number) => favoriteIds.includes(leagueId),
    [favoriteIds],
  );

  const toggleFavorite = React.useCallback((leagueId: number) => {
    if (!Number.isFinite(leagueId) || leagueId <= 0) {
      return;
    }

    const current = loadFavoriteLeagueIds();
    const exists = current.includes(leagueId);

    const next = exists
      ? current.filter((id) => id !== leagueId)
      : [leagueId, ...current];

    saveFavoriteLeagueIds(next);
    setFavoriteIds(next);
  }, []);

  const recordRecentLeague = React.useCallback((leagueId: number) => {
    if (!Number.isFinite(leagueId) || leagueId <= 0) {
      return;
    }

    const current = loadRecentLeagueIds();
    const filtered = current.filter((id) => id !== leagueId);
    const next = [leagueId, ...filtered].slice(0, MAX_RECENT_LEAGUES);

    saveRecentLeagueIds(next);
    setRecentIds(next);
  }, []);

  return {
    favoriteIds,
    recentIds,
    isFavorite,
    toggleFavorite,
    recordRecentLeague,
  };
}
