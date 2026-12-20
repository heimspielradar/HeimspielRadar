import * as React from 'react';
import type { ReminderLeadTime } from './reminder-storage';
import {
  fetchVapidPublicKey,
  getNotificationPermission,
  isNotificationSupported,
  isPushManagerSupported,
  requestNotificationPermission,
  subscribeToPushManager,
} from './push-notification';

export const TEAM_PUSH_STORAGE_KEY = 'heimspielradar:team-push:v1';

const STORAGE_SYNC_EVENT = 'heimspielradar:team-push-updated';

export interface TeamPushPreference {
  teamId: number;
  teamName: string;
  notifyKickoff: boolean;
  leadTime: ReminderLeadTime;
  notifyResults: boolean;
  updatedAt: string;
}

export interface SaveTeamPushResult {
  success: boolean;
  message: string;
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

function normalizeLeadTime(raw?: string): ReminderLeadTime {
  if (raw === '1h' || raw === '2h' || raw === '1d') {
    return raw;
  }

  return '2h';
}

function normalizePreference(
  candidate: Partial<TeamPushPreference> | null | undefined,
): TeamPushPreference | null {
  if (!candidate) {
    return null;
  }

  const teamId = Number(candidate.teamId);
  const teamName = String(candidate.teamName ?? '').trim();

  if (!Number.isFinite(teamId) || teamId <= 0 || !teamName) {
    return null;
  }

  return {
    teamId,
    teamName,
    notifyKickoff: candidate.notifyKickoff !== false,
    leadTime: normalizeLeadTime(candidate.leadTime),
    notifyResults: candidate.notifyResults !== false,
    updatedAt:
      candidate.updatedAt && String(candidate.updatedAt).trim().length > 0
        ? String(candidate.updatedAt)
        : new Date().toISOString(),
  };
}

export function loadTeamPushPreferences(): TeamPushPreference[] {
  const raw = readStorageItem(TEAM_PUSH_STORAGE_KEY);

  if (!raw) {
    return [];
  }

  try {
    // SAFETY: JSON.parse output is validated via Array.isArray and normalizePreference
    const parsed = JSON.parse(raw) as Partial<TeamPushPreference>[] | null;

    if (!Array.isArray(parsed)) {
      return [];
    }

    const result: TeamPushPreference[] = [];
    const seen = new Set<number>();

    for (const item of parsed) {
      const normalized = normalizePreference(item);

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

export function saveTeamPushPreferences(list: TeamPushPreference[]): void {
  const unique: TeamPushPreference[] = [];
  const seen = new Set<number>();

  for (const item of list) {
    const normalized = normalizePreference(item);

    if (normalized && !seen.has(normalized.teamId)) {
      seen.add(normalized.teamId);
      unique.push(normalized);
    }
  }

  writeStorageItem(TEAM_PUSH_STORAGE_KEY, JSON.stringify(unique));
}

async function getActivePushSubscription(): Promise<PushSubscription | null> {
  if (!isPushManagerSupported()) {
    return null;
  }

  try {
    const reg = await navigator.serviceWorker.ready;

    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function saveTeamPushPreference(input: {
  teamId: number;
  teamName: string;
  notifyKickoff: boolean;
  leadTime: ReminderLeadTime;
  notifyResults: boolean;
}): Promise<SaveTeamPushResult> {
  if (!input.notifyKickoff && !input.notifyResults) {
    await removeTeamPushPreference(input.teamId);

    return {
      success: true,
      message: `Benachrichtigungen für ${input.teamName} deaktiviert.`,
    };
  }

  if (isNotificationSupported()) {
    let permission = getNotificationPermission();

    if (permission === 'default') {
      permission = await requestNotificationPermission();
    }

    if (permission === 'denied') {
      return {
        success: false,
        message:
          'Push-Benachrichtigungen wurden im Browser blockiert. Bitte in den Browser-Einstellungen erlauben.',
      };
    }
  }

  // Try syncing with backend Web Push if PushManager & VAPID are available
  if (isPushManagerSupported()) {
    const vapidKey = await fetchVapidPublicKey();

    if (vapidKey) {
      const subscription = await subscribeToPushManager(vapidKey);

      if (subscription) {
        try {
          const subPayload =
            'toJSON' in subscription ? subscription.toJSON() : subscription;

          const res = await fetch('/api/push/team-subscriptions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              teamId: input.teamId,
              notifyKickoff: input.notifyKickoff,
              leadTime: input.leadTime,
              notifyResults: input.notifyResults,
              subscription: subPayload,
            }),
          });

          if (!res.ok) {
            console.warn(
              `Team push sync returned HTTP ${res.status} for team ${input.teamId}`,
            );
          }
        } catch (err) {
          console.warn('Failed to sync team push subscription:', err);
        }
      }
    }
  }

  const current = loadTeamPushPreferences().filter(
    (item) => item.teamId !== input.teamId,
  );

  saveTeamPushPreferences([
    {
      teamId: input.teamId,
      teamName: input.teamName,
      notifyKickoff: input.notifyKickoff,
      leadTime: input.leadTime,
      notifyResults: input.notifyResults,
      updatedAt: new Date().toISOString(),
    },
    ...current,
  ]);

  return {
    success: true,
    message: `Auto-Push für ${input.teamName} gespeichert!`,
  };
}

export async function removeTeamPushPreference(teamId: number): Promise<void> {
  const current = loadTeamPushPreferences();
  const next = current.filter((item) => item.teamId !== teamId);

  saveTeamPushPreferences(next);

  try {
    const sub = await getActivePushSubscription();

    if (sub?.endpoint) {
      await fetch(
        `/api/push/team-subscriptions/${teamId}?endpoint=${encodeURIComponent(sub.endpoint)}`,
        {
          method: 'DELETE',
        },
      );
    }
  } catch {
    // Non-fatal background cleanup
  }
}

export interface UseTeamPushSubscriptionsResult {
  preferences: TeamPushPreference[];
  getPreference: (teamId: number) => TeamPushPreference | undefined;
  hasActivePush: (teamId: number) => boolean;
  savePreference: typeof saveTeamPushPreference;
  removePreference: typeof removeTeamPushPreference;
}

export function useTeamPushSubscriptions(): UseTeamPushSubscriptionsResult {
  const [preferences, setPreferences] = React.useState<TeamPushPreference[]>(
    () => loadTeamPushPreferences(),
  );

  React.useEffect(() => {
    const sync = () => {
      setPreferences(loadTeamPushPreferences());
    };

    globalThis.addEventListener?.(STORAGE_SYNC_EVENT, sync);
    globalThis.addEventListener?.('storage', sync);

    return () => {
      globalThis.removeEventListener?.(STORAGE_SYNC_EVENT, sync);
      globalThis.removeEventListener?.('storage', sync);
    };
  }, []);

  const prefById = React.useMemo(() => {
    const map = new Map<number, TeamPushPreference>();

    for (const item of preferences) {
      map.set(item.teamId, item);
    }

    return map;
  }, [preferences]);

  const getPreference = React.useCallback(
    (teamId: number) => prefById.get(teamId),
    [prefById],
  );

  const hasActivePush = React.useCallback(
    (teamId: number) => {
      const pref = prefById.get(teamId);

      return Boolean(pref && (pref.notifyKickoff || pref.notifyResults));
    },
    [prefById],
  );

  return {
    preferences,
    getPreference,
    hasActivePush,
    savePreference: saveTeamPushPreference,
    removePreference: removeTeamPushPreference,
  };
}
