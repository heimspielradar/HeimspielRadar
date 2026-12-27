import * as React from 'react';
import { ExternalLink, MapPin, Maximize2, Minimize2, X } from 'lucide-react';
import type { Match } from '@heimspielradar/shared-types';
import { Badge } from '@/components/ui/badge';
import {
  compareMatchesChronologically,
} from '@/lib/date-utils';
import { formatDistance } from '@/lib/geo-utils';
import { getMatchLinks } from '@/lib/match-links';
import { MatchTile } from '@/components/matches/MatchTile';
import { useMatchDialog } from '@/components/matches/MatchDialogContext';
import { useBottomSheetDrag } from '@/lib/use-bottom-sheet-drag';

export interface VenueModalProps {
  selectedMatch: Match | null;
  venueMatches: Match[];
  onSelectMatch: (matchId: number) => void;
  onClose: () => void;
}

function buildGoogleMapsRouteUrl(match: Match): string {
  return getMatchLinks(match).navigationUrl ?? 'https://www.google.com/maps';
}

export function VenueModal({
  selectedMatch,
  venueMatches,
  onSelectMatch,
  onClose,
}: VenueModalProps) {
  const { isAnyDialogOpen } = useMatchDialog();
  const [isExpanded, setIsExpanded] = React.useState(false);

  // Reset expansion state when opening a different venue/match
  React.useEffect(() => {
    setIsExpanded(false);
  }, [selectedMatch?.id]);

  const {
    isAnimatingOut,
    dragY,
    isDragging,
    closeWithAnimation,
    touchHandlers,
  } = useBottomSheetDrag({
    onClose,
  });

  // ESC key to close
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isAnyDialogOpen) {
          return;
        }

        closeWithAnimation();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeWithAnimation, isAnyDialogOpen]);

  if (!selectedMatch?.venue) {
    return null;
  }

  const venue = selectedMatch.venue;
  const sortedMatches = [...venueMatches].sort(compareMatchesChronologically);

  return (
    <div
      role="dialog"
      data-testid="venue-modal"
      aria-modal="true"
      aria-labelledby="venue-modal-title"
      className="fixed inset-0 z-50 flex flex-col justify-end md:justify-center md:items-center p-0 md:p-4 pointer-events-auto"
    >
      {/* Backdrop (lighter on mobile in compact mode so map & pin stay visible above) */}
      <div
        className={`fixed inset-0 transition-colors duration-200 ${
          isExpanded
            ? 'bg-black/60 backdrop-blur-xs'
            : 'bg-black/25 md:bg-black/60 md:backdrop-blur-xs'
        } ${
          isAnimatingOut ? 'animate-backdrop-out' : 'animate-backdrop-in'
        }`}
        onClick={closeWithAnimation}
      />

      {/* Modal / 2-Stage Bottom Sheet Card with iOS Spring & Drag Gestures */}
      <div
        style={
          dragY > 0
            ? {
                transform: `translateY(${dragY}px)`,
                transition: isDragging
                  ? 'none'
                  : 'transform 260ms cubic-bezier(0.32, 0.72, 0, 1)',
              }
            : undefined
        }
        className={`relative z-10 flex w-full md:max-w-lg flex-col rounded-t-[28px] md:rounded-2xl border-t md:border border-border bg-card/95 shadow-2xl backdrop-blur-2xl overflow-hidden pb-[env(safe-area-inset-bottom,0px)] md:pb-0 transition-[max-height] duration-300 ease-out ${
          isExpanded
            ? 'max-h-[88dvh] md:max-h-[80vh]'
            : 'max-h-[54dvh] md:max-h-[80vh]'
        } ${
          isAnimatingOut ? 'modal-mobile-sheet-out' : 'modal-mobile-sheet-in'
        }`}
      >
        {/* Subtle iOS Grab Handle for Mobile (Touch gesture zone) */}
        <div
          {...touchHandlers}
          className="md:hidden flex justify-center pt-2.5 pb-1 cursor-grab active:cursor-grabbing touch-none select-none"
        >
          <div className="h-1.5 w-12 rounded-full bg-muted-foreground/40" />
        </div>

        {/* Venue Header */}
        <div
          {...touchHandlers}
          className="flex items-start justify-between gap-3 border-b border-border/60 p-4 sm:p-5 pb-3 bg-card/40 cursor-grab active:cursor-grabbing touch-none select-none"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary">
                <MapPin className="h-4 w-4" />
              </div>
              <h2
                id="venue-modal-title"
                className="truncate text-sm sm:text-base font-bold text-foreground"
              >
                {venue.name}
              </h2>
              {selectedMatch.distanceKm != null && (
                <Badge variant="outline" className="shrink-0 font-mono text-[10px] bg-muted/80">
                  {formatDistance(selectedMatch.distanceKm)}
                </Badge>
              )}
            </div>
            <p className="mt-1 truncate text-xs text-muted-foreground pl-9">
              {venue.street}, {venue.postalCode} {venue.city}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              data-testid="venue-modal-expand-toggle"
              className="md:hidden flex h-8 w-8 items-center justify-center rounded-xl text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer"
              aria-label={isExpanded ? 'Kompakt anzeigen' : 'Vollbild anzeigen'}
              title={isExpanded ? 'Kompakt anzeigen' : 'Vollbild anzeigen'}
            >
              {isExpanded ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>

            <a
              href={buildGoogleMapsRouteUrl(selectedMatch)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
              title="Route in Google Maps öffnen"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Route</span>
            </a>

            <button
              type="button"
              onClick={closeWithAnimation}
              data-testid="venue-modal-close"
              className="flex h-8 w-8 items-center justify-center rounded-xl text-muted-foreground transition hover:bg-muted hover:text-foreground"
              aria-label="Schließen"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Matches List in this Venue */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 overscroll-contain">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground px-1">
            <span>
              {sortedMatches.length}{' '}
              {sortedMatches.length === 1
                ? 'Heimspiel in dieser Halle'
                : 'Heimspiele in dieser Halle'}
            </span>
          </div>

          <div className="space-y-2">
            {sortedMatches.map((venueMatch) => {
              const isActiveMatch = venueMatch.id === selectedMatch.id;

              return (
                <MatchTile
                  key={venueMatch.id}
                  match={venueMatch}
                  variant="row"
                  isActive={isActiveMatch}
                  onClick={() => onSelectMatch(venueMatch.id)}
                />
              );
            })}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="shrink-0 border-t border-border/60 p-3 sm:p-4 bg-card/95">
          <button
            type="button"
            onClick={closeWithAnimation}
            data-testid="venue-modal-bottom-close"
            className="w-full rounded-xl border border-border/80 bg-muted/80 py-2.5 text-xs font-bold text-foreground hover:bg-muted transition"
          >
            Zurück zur Karte
          </button>
        </div>
      </div>
    </div>
  );
}
