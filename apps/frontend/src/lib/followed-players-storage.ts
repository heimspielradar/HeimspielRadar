import * as React from 'react';

export interface FollowedPlayerEntry {
  personId: number;
  name: string;
  teamName?: string;
  leagueName?: string;
  followedAt: string;
}

const STORAGE_KEY = 'heimspielradar:followed-players:v1';
const CHANGE_EVENT = 'heimspielradar:followed-players-change';

function readStoredPlayers(): FollowedPlayerEntry[] {
  if (typeof globalThis === 'undefined' || !globalThis.localStorage) {
    return [];
  }

  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return [];
    }

    // SAFETY: localStorage stores serialized FollowedPlayerEntry[] written by writeStoredPlayers
    const parsed = JSON.parse(raw) as unknown;

    if (!Array.isArray(parsed)) {
      return [];
    }

    const valid: FollowedPlayerEntry[] = [];

    for (const rawItem of parsed) {
      // SAFETY: Validating each persisted FollowedPlayerEntry field before returning
      const item = rawItem as Partial<FollowedPlayerEntry> | null;
      const pid = item?.personId;
      const name = item?.name;

      if (pid != null && Number.isFinite(pid) && pid > 0 && name) {
        valid.push({
          personId: pid,
          name,
          teamName: item?.teamName,
          leagueName: item?.leagueName,
          followedAt: item?.followedAt ?? new Date().toISOString(),
        });
      }
    }

    return valid;
  } catch {
    return [];
  }
}

function writeStoredPlayers(entries: FollowedPlayerEntry[]): void {
  if (typeof globalThis === 'undefined' || !globalThis.localStorage) {
    return;
  }

  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function useFollowedPlayers() {
  const [followedPlayers, setFollowedPlayers] = React.useState<
    FollowedPlayerEntry[]
  >(() => readStoredPlayers());

  React.useEffect(() => {
    const handleSync = () => {
      setFollowedPlayers(readStoredPlayers());
    };

    window.addEventListener(CHANGE_EVENT, handleSync);
    window.addEventListener('storage', handleSync);

    return () => {
      window.removeEventListener(CHANGE_EVENT, handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const followedIdSet = React.useMemo(
    () => new Set(followedPlayers.map((p) => p.personId)),
    [followedPlayers]
  );

  const isFollowingPlayer = React.useCallback(
    (personId: number) => followedIdSet.has(personId),
    [followedIdSet]
  );

  const toggleFollowPlayer = React.useCallback(
    (entry: Omit<FollowedPlayerEntry, 'followedAt'>) => {
      const current = readStoredPlayers();
      const exists = current.some((p) => p.personId === entry.personId);

      const next = exists
        ? current.filter((p) => p.personId !== entry.personId)
        : [
            {
              ...entry,
              followedAt: new Date().toISOString(),
            },
            ...current,
          ];

      writeStoredPlayers(next);
      setFollowedPlayers(next);

      return !exists;
    },
    []
  );

  return {
    followedPlayers,
    followedPlayerIds: React.useMemo(
      () => followedPlayers.map((p) => p.personId),
      [followedPlayers]
    ),
    isFollowingPlayer,
    toggleFollowPlayer,
  };
}
