import * as React from 'react';

export const FOLLOWED_TEAMS_STORAGE_KEY = 'heimspielradar:followed-teams:v1';

const STORAGE_SYNC_EVENT = 'heimspielradar:followed-teams-updated';

export interface FollowedTeamRecord {
  teamId: number;
  name: string;
  leagueId?: number | null;
  leagueName?: string | null;
  followedAt: string;
}

export interface FollowTeamInput {
  teamId: number;
  name: string;
  leagueId?: number | null;
  leagueName?: string | null;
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

function normalizeRecord(
  candidate: Partial<FollowedTeamRecord> | null | undefined,
): FollowedTeamRecord | null {
  if (!candidate) {
    return null;
  }

  const teamId = Number(candidate.teamId);
  const name = String(candidate.name ?? '').trim();

  if (!Number.isFinite(teamId) || teamId <= 0 || !name) {
    return null;
  }

  const parsedLeagueId =
    candidate.leagueId != null && Number.isFinite(Number(candidate.leagueId))
      ? Number(candidate.leagueId)
      : null;

  const leagueName =
    candidate.leagueName != null && String(candidate.leagueName).trim().length > 0
      ? String(candidate.leagueName).trim()
      : null;

  const followedAt =
    candidate.followedAt && String(candidate.followedAt).trim().length > 0
      ? String(candidate.followedAt)
      : new Date().toISOString();

  return {
    teamId,
    name,
    leagueId: parsedLeagueId,
    leagueName,
    followedAt,
  };
}

export function loadFollowedTeams(): FollowedTeamRecord[] {
  const raw = readStorageItem(FOLLOWED_TEAMS_STORAGE_KEY);

  if (!raw) {
    return [];
  }

  try {
    // SAFETY: JSON.parse output is validated element-by-element via Array.isArray and normalizeRecord
    const parsed = JSON.parse(raw) as Partial<FollowedTeamRecord>[] | null;

    if (!Array.isArray(parsed)) {
      return [];
    }

    const result: FollowedTeamRecord[] = [];
    const seen = new Set<number>();

    for (const item of parsed) {
      const normalized = normalizeRecord(item);

      if (normalized && !seen.has(normalized.teamId)) {
        seen.add(normalized.teamId);
        result.push(normalized);
      }
    }

    return result;
  } catch {
    return [];
  }
}

export function saveFollowedTeams(records: FollowedTeamRecord[]): void {
  const unique: FollowedTeamRecord[] = [];
  const seen = new Set<number>();

  for (const item of records) {
    const normalized = normalizeRecord(item);

    if (normalized && !seen.has(normalized.teamId)) {
      seen.add(normalized.teamId);
      unique.push(normalized);
    }
  }

  writeStorageItem(FOLLOWED_TEAMS_STORAGE_KEY, JSON.stringify(unique));
}

export interface UseFollowedTeamsResult {
  followedTeams: FollowedTeamRecord[];
  followedTeamIds: number[];
  followedTeamIdSet: Set<number>;
  isFollowing: (teamId: number) => boolean;
  followTeam: (team: FollowTeamInput) => void;
  unfollowTeam: (teamId: number) => void;
  toggleFollow: (team: FollowTeamInput) => boolean;
}

export function useFollowedTeams(): UseFollowedTeamsResult {
  const [followedTeams, setFollowedTeams] = React.useState<FollowedTeamRecord[]>(
    () => loadFollowedTeams(),
  );

  React.useEffect(() => {
    const syncFromStorage = () => {
      setFollowedTeams(loadFollowedTeams());
    };

    globalThis.addEventListener?.(STORAGE_SYNC_EVENT, syncFromStorage);
    globalThis.addEventListener?.('storage', syncFromStorage);

    return () => {
      globalThis.removeEventListener?.(STORAGE_SYNC_EVENT, syncFromStorage);
      globalThis.removeEventListener?.('storage', syncFromStorage);
    };
  }, []);

  const followedTeamIds = React.useMemo(
    () => followedTeams.map((t) => t.teamId),
    [followedTeams],
  );

  const followedTeamIdSet = React.useMemo(
    () => new Set(followedTeamIds),
    [followedTeamIds],
  );

  const isFollowing = React.useCallback(
    (teamId: number) => followedTeamIdSet.has(teamId),
    [followedTeamIdSet],
  );

  const followTeam = React.useCallback((team: FollowTeamInput) => {
    if (!Number.isFinite(team.teamId) || team.teamId <= 0 || !team.name.trim()) {
      return;
    }

    const current = loadFollowedTeams();
    const filtered = current.filter((item) => item.teamId !== team.teamId);

    const next: FollowedTeamRecord[] = [
      {
        teamId: team.teamId,
        name: team.name.trim(),
        leagueId: team.leagueId ?? null,
        leagueName: team.leagueName ?? null,
        followedAt: new Date().toISOString(),
      },
      ...filtered,
    ];

    saveFollowedTeams(next);
    setFollowedTeams(next);
  }, []);

  const unfollowTeam = React.useCallback((teamId: number) => {
    if (!Number.isFinite(teamId) || teamId <= 0) {
      return;
    }

    const current = loadFollowedTeams();
    const next = current.filter((item) => item.teamId !== teamId);

    saveFollowedTeams(next);
    setFollowedTeams(next);
  }, []);

  const toggleFollow = React.useCallback((team: FollowTeamInput): boolean => {
    if (!Number.isFinite(team.teamId) || team.teamId <= 0 || !team.name.trim()) {
      return false;
    }

    const current = loadFollowedTeams();
    const exists = current.some((item) => item.teamId === team.teamId);

    if (exists) {
      const next = current.filter((item) => item.teamId !== team.teamId);

      saveFollowedTeams(next);
      setFollowedTeams(next);

      return false;
    }

    const next: FollowedTeamRecord[] = [
      {
        teamId: team.teamId,
        name: team.name.trim(),
        leagueId: team.leagueId ?? null,
        leagueName: team.leagueName ?? null,
        followedAt: new Date().toISOString(),
      },
      ...current,
    ];

    saveFollowedTeams(next);
    setFollowedTeams(next);

    return true;
  }, []);

  return {
    followedTeams,
    followedTeamIds,
    followedTeamIdSet,
    isFollowing,
    followTeam,
    unfollowTeam,
    toggleFollow,
  };
}
