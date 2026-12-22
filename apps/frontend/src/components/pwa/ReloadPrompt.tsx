import * as React from 'react';
import { RefreshCw, Wifi, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '@/components/ui/button';

const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;

export function ReloadPrompt() {
  const [swRegistration, setSwRegistration] = React.useState<
    ServiceWorkerRegistration | undefined
  >(undefined);

  const hadControllerRef = React.useRef<boolean>(
    typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      Boolean(navigator.serviceWorker.controller),
  );

  const isReloadingRef = React.useRef<boolean>(false);

  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        setSwRegistration(registration);
        registration.update().catch(() => {});
      }
    },
    onRegisterError(error: Error) {
      console.error('Service Worker registration error:', error);
    },
  });

  // Automatically reload when a new Service Worker takes control of an already-controlled client
  React.useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const handleControllerChange = () => {
      if (!hadControllerRef.current) {
        hadControllerRef.current = true;

        return;
      }

      if (isReloadingRef.current) {
        return;
      }

      isReloadingRef.current = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  // Proactively check for SW updates on foreground resume, reconnect, and periodically
  React.useEffect(() => {
    if (!swRegistration || typeof document === 'undefined') {
      return;
    }

    const triggerUpdateCheck = () => {
      swRegistration.update().catch(() => {});
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerUpdateCheck();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', triggerUpdateCheck);

    const interval = setInterval(triggerUpdateCheck, UPDATE_CHECK_INTERVAL_MS);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', triggerUpdateCheck);
      clearInterval(interval);
    };
  }, [swRegistration]);

  const handleClose = () => {
    setOfflineReady(false);
    setNeedRefresh(false);
  };

  if (!offlineReady && !needRefresh) {
    return null;
  }

  return (
    <aside
      aria-label="PWA Status-Benachrichtigung"
      className="fixed bottom-20 left-4 right-4 z-50 flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-background/95 p-3.5 shadow-2xl backdrop-blur-md sm:bottom-6 sm:left-auto sm:right-6 sm:max-w-md"
    >
      <div className="flex-1 text-xs">
        {offlineReady ? (
          <div className="flex items-center gap-2 font-medium text-foreground">
            <Wifi className="h-4 w-4 shrink-0 text-emerald-500" />
            <span>App ist bereit für die Offline-Nutzung</span>
          </div>
        ) : (
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <RefreshCw className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span>Aktualisierung verfügbar</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Neue Inhalte oder Optimierungen verfügbar. Jetzt neu laden?
            </p>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {needRefresh && (
          <Button
            type="button"
            size="sm"
            variant="default"
            onClick={() => updateServiceWorker(true)}
            className="h-7 px-2.5 text-xs font-medium"
          >
            Neu laden
          </Button>
        )}

        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={handleClose}
          className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
          aria-label="Schließen"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    </aside>
  );
}
