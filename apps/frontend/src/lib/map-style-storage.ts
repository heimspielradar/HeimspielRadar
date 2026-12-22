import * as React from 'react';

export type MapStylePreference = 'always-light' | 'follow-theme';

const STORAGE_KEY = 'heimspielradar:map-style:v1';
const CHANGE_EVENT = 'heimspielradar:map-style-change';

function readMapStylePreference(): MapStylePreference {
  if (typeof globalThis === 'undefined' || !globalThis.localStorage) {
    return 'always-light';
  }

  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);

    return raw === 'follow-theme' ? 'follow-theme' : 'always-light';
  } catch {
    return 'always-light';
  }
}

function writeMapStylePreference(pref: MapStylePreference): void {
  if (typeof globalThis === 'undefined' || !globalThis.localStorage) {
    return;
  }

  try {
    globalThis.localStorage.setItem(STORAGE_KEY, pref);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function useMapStylePreference() {
  const [preference, setPreferenceState] = React.useState<MapStylePreference>(
    () => readMapStylePreference()
  );

  React.useEffect(() => {
    const sync = () => setPreferenceState(readMapStylePreference());

    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);

    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const setPreference = React.useCallback((next: MapStylePreference) => {
    writeMapStylePreference(next);
    setPreferenceState(next);
  }, []);

  return {
    preference,
    followTheme: preference === 'follow-theme',
    setPreference,
    toggleFollowTheme: React.useCallback(() => {
      const current = readMapStylePreference();

      const next: MapStylePreference =
        current === 'follow-theme' ? 'always-light' : 'follow-theme';

      writeMapStylePreference(next);
      setPreferenceState(next);
    }, []),
  };
}
