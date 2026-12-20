import * as React from 'react';
import { Check, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMatchDialog } from '@/components/matches/MatchDialogContext';
import { shareView, type ShareViewPayload } from '@/lib/share-utils';

export interface ShareViewButtonProps {
  getPayload: () => ShareViewPayload;
  copiedToastMessage?: string;
  sharedToastMessage?: string;
  ariaLabel?: string;
  label?: string;
  compact?: boolean;
  className?: string;
  testId?: string;
}

export function ShareViewButton({
  getPayload,
  copiedToastMessage = 'Link in die Zwischenablage kopiert!',
  sharedToastMessage = 'Ansicht erfolgreich geteilt!',
  ariaLabel = 'Ansicht teilen',
  label = 'Teilen',
  compact = false,
  className = '',
  testId = 'share-view-button',
}: ShareViewButtonProps) {
  const { showToast } = useMatchDialog();
  const [justCopied, setJustCopied] = React.useState(false);
  const resetTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleClick = async () => {
    const payload = getPayload();

    await shareView(payload, {
      onSuccess: (type) => {
        if (type === 'copied') {
          setJustCopied(true);

          if (resetTimerRef.current) {
            clearTimeout(resetTimerRef.current);
          }

          resetTimerRef.current = setTimeout(() => {
            setJustCopied(false);
          }, 1800);

          showToast(copiedToastMessage);
        } else {
          showToast(sharedToastMessage);
        }
      },
      onError: () => {
        showToast('Teilen fehlgeschlagen');
      },
    });
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => {
        void handleClick();
      }}
      aria-label={ariaLabel}
      data-testid={testId}
      className={`h-8 gap-1.5 text-xs font-medium cursor-pointer ${className}`}
    >
      {justCopied ? (
        <Check className="h-3.5 w-3.5 text-emerald-500" />
      ) : (
        <Share2 className="h-3.5 w-3.5 text-primary" />
      )}

      {!compact && (
        <span className="hidden sm:inline">
          {justCopied ? 'Kopiert' : label}
        </span>
      )}
    </Button>
  );
}
