import * as React from 'react';
import { Loader2, LocateFixed, Search } from 'lucide-react';
import type { Match } from '@heimspielradar/shared-types';
import { useTheme } from '@/hooks';
import { calculateDistanceKm } from '@/lib/geo-utils';
import { useMapStylePreference } from '@/lib/map-style-storage';
import { MapLibreEngine } from './engines/MapLibreEngine';
import type { MapEngineProps, MapViewportInfo } from './map-engine.types';
import { groupMatchesByVenue, type VenueGroup } from './map-utils';

export interface MapContainerProps {
  matches: Match[];
  venueGroups?: VenueGroup[];
  selectedMatchId?: number | null;
  center: [number, number];
  zoom: number;
  userLocation?: [number, number] | null;
  searchLocation?: { lat: number; lng: number; name: string } | null;
  radiusKm?: number;
  showRadiusCircle?: boolean;
  onMarkerClick: (match: Match) => void;
  onLocateUser?: () => void;
  onSearchArea?: (area: { lat: number; lng: number; radiusKm: number }) => void;
  isLocating?: boolean;
  className?: string;
  mapHeightClassName?: string;
  teamQuery?: string;
}

export function MapContainer({
  matches,
  venueGroups: propVenueGroups,
  selectedMatchId,
  center,
  zoom,
  userLocation,
  searchLocation,
  radiusKm,
  showRadiusCircle = true,
  onMarkerClick,
  onLocateUser,
  onSearchArea,
  isLocating = false,
  className = '',
  mapHeightClassName,
  teamQuery,
}: MapContainerProps) {
  const { resolvedTheme } = useTheme();
  const { followTheme } = useMapStylePreference();
  const useDarkStyle = followTheme && resolvedTheme === 'dark';

  const [pendingArea, setPendingArea] = React.useState<MapViewportInfo | null>(
    null
  );

  // Clear pending "Search this area" chip whenever searchLocation updates
  React.useEffect(() => {
    setPendingArea(null);
  }, [searchLocation?.lat, searchLocation?.lng, radiusKm, teamQuery]);

  const handleViewportChange = React.useCallback(
    (viewport: MapViewportInfo) => {
      if (!onSearchArea || teamQuery || !searchLocation) {
        setPendingArea(null);

        return;
      }

      const movedKm = calculateDistanceKm(
        searchLocation.lat,
        searchLocation.lng,
        viewport.lat,
        viewport.lng
      );

      if (movedKm >= 4) {
        setPendingArea(viewport);
      } else {
        setPendingArea(null);
      }
    },
    [onSearchArea, teamQuery, searchLocation]
  );

  const venueGroups = React.useMemo(
    () => propVenueGroups ?? groupMatchesByVenue(matches, selectedMatchId),
    [propVenueGroups, matches, selectedMatchId]
  );

  const engineProps: MapEngineProps = {
    matches,
    venueGroups,
    selectedMatchId,
    center,
    zoom,
    userLocation,
    searchLocation,
    radiusKm,
    showRadiusCircle: showRadiusCircle && !teamQuery,
    useDarkStyle,
    onMarkerClick,
    onViewportChange: handleViewportChange,
    teamQuery,
    className: mapHeightClassName ?? 'w-full h-full',
  };

  return (
    <div
      className={`relative flex-1 w-full h-full min-h-0 overflow-hidden ${className}`}
    >
      {/* Full-bleed map canvas occupying 100% width and height in an isolated z-0 stacking context */}
      <div className="absolute inset-0 z-0 isolate w-full h-full">
        <MapLibreEngine {...engineProps} />
      </div>

      {/* Floating "In diesem Bereich suchen" Chip after Pan/Zoom */}
      {pendingArea && onSearchArea && (
        <div className="absolute top-[7.1rem] md:top-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-200">
          <button
            type="button"
            data-testid="search-this-area-btn"
            onClick={() => {
              onSearchArea({
                lat: pendingArea.lat,
                lng: pendingArea.lng,
                radiusKm: pendingArea.suggestedRadiusKm,
              });
              setPendingArea(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-card/95 px-3.5 py-2 text-xs font-bold text-foreground shadow-lg backdrop-blur-xl transition hover:bg-card hover:border-primary active:scale-95 cursor-pointer"
          >
            <Search className="h-3.5 w-3.5 text-primary" />
            <span>In diesem Bereich suchen</span>
          </button>
        </div>
      )}

      {onLocateUser && (
        <button
          type="button"
          onClick={onLocateUser}
          disabled={isLocating}
          className="absolute bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-3 md:bottom-auto md:right-auto md:top-[5.75rem] md:left-3 z-20 flex h-10 w-10 md:h-8 md:w-8 items-center justify-center rounded-full md:rounded-lg border border-border bg-card/95 text-foreground shadow-lg md:shadow-md backdrop-blur-md transition-all hover:bg-muted active:scale-95 disabled:opacity-60 cursor-pointer"
          title="Auf meinen Standort zentrieren"
          aria-label="Auf meinen Standort zentrieren"
        >
          {isLocating ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
          ) : (
            <LocateFixed className="h-4 w-4 text-primary" />
          )}
        </button>
      )}
    </div>
  );
}
