import * as React from 'react';

export const MAX_COMPARE_PLAYERS = 4;

export interface ComparePlayerEntry {
  personId: number;
  name: string;
  teamName?: string;
}

const STORAGE_KEY = 'heimspielradar:player-compare:v1';
const CHANGE_EVENT = 'heimspielradar:player-compare-change';

function readStoredCompare(): ComparePlayerEntry[] {
  if (typeof globalThis === 'undefined' || !globalThis.localStorage) {
    return [];
  }

  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return [];
    }

    // SAFETY: localStorage stores serialized ComparePlayerEntry[] written by writeStoredCompare
    const parsed = JSON.parse(raw) as unknown;

    if (!Array.isArray(parsed)) {
      return [];
    }

    const valid: ComparePlayerEntry[] = [];

    for (const rawItem of parsed.slice(0, MAX_COMPARE_PLAYERS)) {
      // SAFETY: Validating each persisted ComparePlayerEntry field before returning
      const item = rawItem as Partial<ComparePlayerEntry> | null;
      const pid = item?.personId;
      const name = item?.name;

      if (pid != null && Number.isFinite(pid) && pid > 0 && name) {
        valid.push({
          personId: pid,
          name,
          teamName: item?.teamName,
        });
      }
    }

    return valid;
  } catch {
    return [];
  }
}

function writeStoredCompare(entries: ComparePlayerEntry[]): void {
  if (typeof globalThis === 'undefined' || !globalThis.localStorage) {
    return;
  }

  try {
    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_COMPARE_PLAYERS))
    );

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function usePlayerCompare() {
  const [comparePlayers, setComparePlayers] = React.useState<
    ComparePlayerEntry[]
  >(() => readStoredCompare());

  React.useEffect(() => {
    const handleSync = () => {
      setComparePlayers(readStoredCompare());
    };

    window.addEventListener(CHANGE_EVENT, handleSync);
    window.addEventListener('storage', handleSync);

    return () => {
      window.removeEventListener(CHANGE_EVENT, handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const compareIdSet = React.useMemo(
    () => new Set(comparePlayers.map((p) => p.personId)),
    [comparePlayers]
  );

  const isInCompare = React.useCallback(
    (personId: number) => compareIdSet.has(personId),
    [compareIdSet]
  );

  const toggleComparePlayer = React.useCallback(
    (entry: ComparePlayerEntry): 'added' | 'removed' | 'full' => {
      const current = readStoredCompare();
      const exists = current.some((p) => p.personId === entry.personId);

      if (exists) {
        const next = current.filter((p) => p.personId !== entry.personId);
        writeStoredCompare(next);
        setComparePlayers(next);

        return 'removed';
      }

      if (current.length >= MAX_COMPARE_PLAYERS) {
        return 'full';
      }

      const next = [...current, entry];
      writeStoredCompare(next);
      setComparePlayers(next);

      return 'added';
    },
    []
  );

  const removeComparePlayer = React.useCallback((personId: number) => {
    const next = readStoredCompare().filter((p) => p.personId !== personId);
    writeStoredCompare(next);
    setComparePlayers(next);
  }, []);

  const clearCompare = React.useCallback(() => {
    writeStoredCompare([]);
    setComparePlayers([]);
  }, []);

  return {
    comparePlayers,
    compareIds: React.useMemo(
      () => comparePlayers.map((p) => p.personId),
      [comparePlayers]
    ),
    isFull: comparePlayers.length >= MAX_COMPARE_PLAYERS,
    isInCompare,
    toggleComparePlayer,
    removeComparePlayer,
    clearCompare,
  };
}
