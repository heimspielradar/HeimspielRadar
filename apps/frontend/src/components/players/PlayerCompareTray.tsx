import { ArrowRight, Scale, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  MAX_COMPARE_PLAYERS,
  usePlayerCompare,
} from '@/lib/player-compare-storage';

export interface PlayerCompareTrayProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

export function PlayerCompareTray({
  currentPath,
  onNavigate,
}: PlayerCompareTrayProps) {
  const { comparePlayers, compareIds, removeComparePlayer, clearCompare } =
    usePlayerCompare();

  if (
    comparePlayers.length === 0 ||
    currentPath.startsWith('/players/compare')
  ) {
    return null;
  }

  return (
    <div
      data-testid="player-compare-tray"
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-3 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-2xl -translate-x-1/2 rounded-2xl border border-primary/40 bg-card/95 p-2.5 shadow-xl backdrop-blur-md print:hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-1 text-xs font-bold text-primary shrink-0 mr-1">
            <Scale className="h-3.5 w-3.5" />
            <span>
              {comparePlayers.length}/{MAX_COMPARE_PLAYERS}
            </span>
          </div>

          {comparePlayers.map((player) => (
            <span
              key={player.personId}
              className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-background px-2 py-1 text-[11px] font-semibold text-foreground"
            >
              <span className="max-w-[110px] truncate">{player.name}</span>
              <button
                type="button"
                aria-label={`${player.name} aus Vergleich entfernen`}
                onClick={() => removeComparePlayer(player.personId)}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={clearCompare}
            aria-label="Vergleich leeren"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/70 bg-background text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>

          <Button
            type="button"
            size="sm"
            data-testid="compare-tray-open-btn"
            onClick={() =>
              onNavigate(`/players/compare?ids=${compareIds.join(',')}`)
            }
            className="h-8 gap-1 px-3 text-xs font-bold cursor-pointer"
          >
            <span>Vergleichen</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
