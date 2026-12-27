import type { Match } from '@heimspielradar/shared-types';
import type { VenueGroup } from './map-utils';

export type MapEngineType = 'maplibre';

export interface MapViewportInfo {
  lat: number;
  lng: number;
  suggestedRadiusKm: number;
}

export interface MapEngineProps {
  matches: Match[];
  venueGroups?: VenueGroup[];
  selectedMatchId?: number | null;
  center: [number, number]; // [lat, lng]
  zoom: number;
  userLocation?: [number, number] | null; // [lat, lng]
  searchLocation?: { lat: number; lng: number; name: string } | null;
  radiusKm?: number;
  showRadiusCircle?: boolean;
  useDarkStyle?: boolean;
  onMarkerClick: (match: Match) => void;
  onViewportChange?: (viewport: MapViewportInfo) => void;
  className?: string;
  teamQuery?: string;
}
