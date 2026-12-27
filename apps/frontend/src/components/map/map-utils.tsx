import type { Match, Venue } from '@heimspielradar/shared-types';
import { compareMatchesChronologically } from '@/lib/date-utils';

export interface VenueGroup {
  venueId: number;
  venue: Venue;
  matches: Match[];
  isSelected: boolean;
  isFeatured?: boolean;
  hasInfo?: boolean;
}

export interface VenueCluster {
  id: string;
  isCluster: boolean;
  latitude: number;
  longitude: number;
  venueGroups: VenueGroup[];
  matches: Match[];
  matchCount: number;
  isSelected: boolean;
  isFeatured: boolean;
  hasInfo: boolean;
  bounds: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
}

export function isSameVenue(
  a?: Venue | Match | null,
  b?: Venue | Match | null,
): boolean {
  if (!a || !b) {
    return false;
  }

  // SAFETY: When 'venue' is not a property on 'a', 'a' is directly typed as Venue
  const venueA: Venue | null | undefined = 'venue' in a ? a.venue : (a as Venue);
  // SAFETY: When 'venue' is not a property on 'b', 'b' is directly typed as Venue
  const venueB: Venue | null | undefined = 'venue' in b ? b.venue : (b as Venue);

  if (!venueA || !venueB) {
    return false;
  }

  if (venueA.id != null && venueB.id != null && venueA.id === venueB.id) {
    return true;
  }

  return (
    venueA.latitude != null &&
    venueB.latitude != null &&
    venueA.longitude != null &&
    venueB.longitude != null &&
    venueA.latitude === venueB.latitude &&
    venueA.longitude === venueB.longitude
  );
}

export function matchHasInfo(match: Match): boolean {
  return Boolean(
    match.admissionFee?.trim() ||
      match.kioskDescription?.trim() ||
      match.venue?.kioskDescription?.trim() ||
      match.parkingNotes?.trim() ||
      match.venue?.parkingNotes?.trim() ||
      match.matchNotes?.trim() ||
      match.submitterName?.trim() ||
      match.submitterRole?.trim(),
  );
}

export function groupMatchesByVenue(
  matches: Match[],
  selectedMatchId?: number | null,
): VenueGroup[] {
  const groups: VenueGroup[] = [];

  for (const match of matches) {
    if (!match.venue || match.venue.latitude == null || match.venue.longitude == null) {
      continue;
    }

    const matchInfo = matchHasInfo(match);
    const existing = groups.find((g) => isSameVenue(g.venue, match.venue));

    if (existing) {
      existing.matches.push(match);

      if (match.id === selectedMatchId) {
        existing.isSelected = true;
      }

      if (match.isFeatured) {
        existing.isFeatured = true;
      }

      if (matchInfo) {
        existing.hasInfo = true;
      }
    } else {
      groups.push({
        venueId: match.venue.id,
        venue: match.venue,
        matches: [match],
        isSelected: match.id === selectedMatchId,
        isFeatured: Boolean(match.isFeatured),
        hasInfo: matchInfo,
      });
    }
  }

  for (const group of groups) {
    group.matches.sort(compareMatchesChronologically);
  }

  return groups;
}

export type ValidVenueGroup = VenueGroup & {
  venue: Venue & { latitude: number; longitude: number };
};

function isValidVenueGroup(group: VenueGroup): group is ValidVenueGroup {
  return group.venue.latitude != null && group.venue.longitude != null;
}

export function latLngToMercatorPixels(
  lat: number,
  lng: number,
  zoom: number,
): [number, number] {
  const x = ((lng + 180) / 360) * 256 * Math.pow(2, zoom);
  const sinLat = Math.max(-0.9999, Math.min(0.9999, Math.sin((lat * Math.PI) / 180)));

  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) *
    256 *
    Math.pow(2, zoom);

  return [x, y];
}

export function clusterVenueGroups(
  groups: VenueGroup[],
  zoom: number,
  clusterRadiusPixels = 48,
): VenueCluster[] {
  if (groups.length === 0) {
    return [];
  }

  const validGroups = groups.filter(isValidVenueGroup);

  // If zoomed in close (zoom >= 15), keep all venues individual
  if (zoom >= 15) {
    const singleClusters = validGroups.map((group) => ({
      id: `venue-${group.venueId}`,
      isCluster: false,
      latitude: group.venue.latitude,
      longitude: group.venue.longitude,
      venueGroups: [group],
      matches: group.matches,
      matchCount: group.matches.length,
      isSelected: group.isSelected,
      isFeatured: Boolean(group.isFeatured ?? group.matches.some((m) => m.isFeatured)),
      hasInfo: Boolean(group.hasInfo ?? group.matches.some(matchHasInfo)),
      bounds: {
        minLat: group.venue.latitude,
        maxLat: group.venue.latitude,
        minLng: group.venue.longitude,
        maxLng: group.venue.longitude,
      },
    }));

    return singleClusters.sort((a, b) => {
      const aRank = a.isSelected ? 2 : a.isFeatured ? 1 : 0;
      const bRank = b.isSelected ? 2 : b.isFeatured ? 1 : 0;

      return aRank - bRank;
    });
  }

  interface InternalCluster {
    groups: ValidVenueGroup[];
    pixelX: number;
    pixelY: number;
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  }

  const internalClusters: InternalCluster[] = [];

  for (const group of validGroups) {
    const lat = group.venue.latitude;
    const lng = group.venue.longitude;
    const [px, py] = latLngToMercatorPixels(lat, lng, zoom);

    let closestCluster: InternalCluster | null = null;
    let closestDistSq = clusterRadiusPixels * clusterRadiusPixels;

    for (const cluster of internalClusters) {
      const dx = cluster.pixelX - px;
      const dy = cluster.pixelY - py;
      const distSq = dx * dx + dy * dy;

      if (distSq <= closestDistSq) {
        closestDistSq = distSq;
        closestCluster = cluster;
      }
    }

    if (closestCluster) {
      closestCluster.groups.push(group);
      closestCluster.minLat = Math.min(closestCluster.minLat, lat);
      closestCluster.maxLat = Math.max(closestCluster.maxLat, lat);
      closestCluster.minLng = Math.min(closestCluster.minLng, lng);
      closestCluster.maxLng = Math.max(closestCluster.maxLng, lng);

      const count = closestCluster.groups.length;
      closestCluster.pixelX = (closestCluster.pixelX * (count - 1) + px) / count;
      closestCluster.pixelY = (closestCluster.pixelY * (count - 1) + py) / count;
    } else {
      internalClusters.push({
        groups: [group],
        pixelX: px,
        pixelY: py,
        minLat: lat,
        maxLat: lat,
        minLng: lng,
        maxLng: lng,
      });
    }
  }

  const mappedClusters = internalClusters.map((cluster, index) => {
    const isCluster = cluster.groups.length > 1;
    const allMatches: Match[] = [];
    let isSelected = false;
    let isFeatured = false;
    let hasInfo = false;
    let sumLat = 0;
    let sumLng = 0;

    for (const g of cluster.groups) {
      allMatches.push(...g.matches);

      if (g.isSelected) {
        isSelected = true;
      }

      if (g.isFeatured || g.matches.some((m) => m.isFeatured)) {
        isFeatured = true;
      }

      if (g.hasInfo || g.matches.some(matchHasInfo)) {
        hasInfo = true;
      }

      sumLat += g.venue.latitude;
      sumLng += g.venue.longitude;
    }

    allMatches.sort(compareMatchesChronologically);

    const lat = sumLat / cluster.groups.length;
    const lng = sumLng / cluster.groups.length;

    return {
      id: isCluster ? `cluster-${index}` : `venue-${cluster.groups[0].venueId}`,
      isCluster,
      latitude: lat,
      longitude: lng,
      venueGroups: cluster.groups,
      matches: allMatches,
      matchCount: allMatches.length,
      isSelected,
      isFeatured,
      hasInfo,
      bounds: {
        minLat: cluster.minLat,
        maxLat: cluster.maxLat,
        minLng: cluster.minLng,
        maxLng: cluster.maxLng,
      },
    };
  });

  return mappedClusters.sort((a, b) => {
    const aRank = a.isSelected ? 2 : a.isFeatured ? 1 : 0;
    const bRank = b.isSelected ? 2 : b.isFeatured ? 1 : 0;

    return aRank - bRank;
  });
}

export function formatLeagueName(leagueId: number, leagueName?: string): string {
  if (leagueName) {
    return leagueName;
  }

  if (leagueId === 1) {
    return 'Oberliga Württemberg';
  }

  if (leagueId === 2) {
    return 'Landesliga';
  }

  return `Liga #${leagueId}`;
}

export function calculateRadiusInPixels(
  lat: number,
  zoom: number,
  radiusKm: number,
): number {
  const metersPerPixel =
    (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);

  return (radiusKm * 1000) / metersPerPixel;
}

export interface GeoJsonCircleFeature {
  type: 'Feature';
  properties: Record<string, string | number | boolean>;
  geometry: {
    type: 'Polygon';
    coordinates: number[][][];
  };
}

export function createGeoJsonCircle(
  center: [number, number], // [lng, lat]
  radiusKm: number,
  points = 64,
): GeoJsonCircleFeature {
  const [lng, lat] = center;
  const coords: number[][] = [];
  const distanceX = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  const distanceY = radiusKm / 110.574;

  for (let i = 0; i <= points; i++) {
    const theta = (i / points) * (2 * Math.PI);
    const x = distanceX * Math.cos(theta);
    const y = distanceY * Math.sin(theta);
    coords.push([lng + x, lat + y]);
  }

  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [coords],
    },
  };
}

export function getBasketballPinSvg(isSelected: boolean, isFeatured = false): string {
  if (isFeatured) {
    const pinColor = isSelected ? '#2563eb' : '#f59e0b';
    const strokeColor = isSelected ? '#fbbf24' : '#fef3c7';

    return `<svg width="34" height="40" viewBox="0 0 36 42" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M18 0C8.05888 0 0 8.05888 0 18C0 28.5 18 42 18 42C18 42 36 28.5 36 18C36 8.05888 27.9411 0 18 0Z" fill="${pinColor}" stroke="${strokeColor}" stroke-width="1.5"/><circle cx="18" cy="18" r="11" fill="#fffbeb"/><circle cx="18" cy="18" r="9.5" fill="#fbbf24" stroke="#78350f" stroke-width="0.9"/><polygon points="18,10.5 19.9,14.9 24.6,15.4 21,18.5 22.1,23.1 18,20.7 13.9,23.1 15,18.5 11.4,15.4 16.1,14.9" fill="#78350f"/></svg>`;
  }

  const pinColor = isSelected ? '#2563eb' : '#0f172a';

  return `<svg width="34" height="40" viewBox="0 0 36 42" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M18 0C8.05888 0 0 8.05888 0 18C0 28.5 18 42 18 42C18 42 36 28.5 36 18C36 8.05888 27.9411 0 18 0Z" fill="${pinColor}"/><circle cx="18" cy="18" r="11" fill="#ffffff"/><circle cx="18" cy="18" r="9.5" fill="#f97316" stroke="#0f172a" stroke-width="0.8"/><line x1="18" y1="8.5" x2="18" y2="27.5" stroke="#0f172a" stroke-width="0.9" stroke-linecap="round"/><line x1="8.5" y1="18" x2="27.5" y2="18" stroke="#0f172a" stroke-width="0.9" stroke-linecap="round"/><path d="M 11.3 11.3 C 15.3 14.7 15.3 21.3 11.3 24.7" stroke="#0f172a" stroke-width="0.9" stroke-linecap="round" fill="none"/><path d="M 24.7 11.3 C 20.7 14.7 20.7 21.3 24.7 24.7" stroke="#0f172a" stroke-width="0.9" stroke-linecap="round" fill="none"/></svg>`;
}

export function getBasketballPinHtml(
  isSelected: boolean,
  matchCount: number,
  isFeatured = false,
  hasInfo = false,
): string {
  const scale = isSelected ? 'scale(1.2)' : isFeatured ? 'scale(1.1)' : 'scale(1)';
  const zIndex = isSelected ? '30' : isFeatured ? '20' : '10';

  const dropShadow = isFeatured
    ? 'filter:drop-shadow(0 0 10px rgba(245,158,11,0.85));'
    : hasInfo
      ? 'filter:drop-shadow(0 0 5px rgba(20,184,166,0.55));'
      : '';

  const featuredClass = isFeatured ? 'featured-venue-marker' : '';
  const featuredAttr = isFeatured ? 'data-featured="true"' : '';
  const infoAttr = hasInfo && !isFeatured ? 'data-has-info="true"' : '';

  const selectedHaloHtml = isSelected
    ? `<span class="selected-pin-halo" style="position:absolute;top:-6px;left:-6px;width:46px;height:46px;border-radius:9999px;border:2.5px solid #2563eb;background:rgba(37,99,235,0.18);box-shadow:0 0 16px rgba(37,99,235,0.65);pointer-events:none;"></span>`
    : '';

  const glowHtml = isFeatured
    ? `<span class="featured-pin-glow" style="position:absolute;top:-5px;left:-5px;width:44px;height:44px;border-radius:9999px;border:2px solid #fbbf24;background:rgba(245,158,11,0.22);box-shadow:0 0 14px rgba(245,158,11,0.85);pointer-events:none;"></span>`
    : '';

  const starHtml = isFeatured
    ? `<span class="featured-pin-star" style="position:absolute;top:-6px;left:-6px;background:linear-gradient(135deg,#fbbf24,#d97706);color:#0f172a;font-size:10px;line-height:1;width:18px;height:18px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:1.5px solid #fffbeb;box-shadow:0 2px 6px rgba(245,158,11,0.6);">⭐</span>`
    : '';

  const infoDotHtml =
    hasInfo && !isFeatured
      ? `<span class="pin-info-badge" data-testid="pin-info-indicator" title="Hallen- & Kioskinformationen vorhanden" style="position:absolute;top:-4px;left:-4px;background:#0d9488;color:#ffffff;font-size:9px;font-weight:700;width:16px;height:16px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:1.5px solid #ffffff;box-shadow:0 0 6px rgba(20,184,166,0.7);">ℹ️</span>`
      : '';

  const isMarathon = matchCount >= 3;

  const badgeHtml = isMarathon
    ? `<span class="pin-match-badge" title="Heimspieltag mit ${matchCount} Spielen" style="position:absolute;top:-6px;right:-10px;background:linear-gradient(135deg,#ea580c,#dc2626);color:#ffffff;font-size:10px;font-weight:800;height:19px;padding:0 5px;border-radius:9999px;display:flex;align-items:center;justify-content:center;gap:1px;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(220,38,38,0.45);">🔥<span>${matchCount}</span></span>`
    : matchCount > 1
      ? `<span class="pin-match-badge" style="position:absolute;top:-4px;right:-4px;background:#0f172a;color:#ffffff;font-size:10px;font-weight:700;width:18px;height:18px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:0 1px 3px rgba(0,0,0,0.3);">${matchCount}</span>`
      : '';

  return `
    <div class="${featuredClass}" ${featuredAttr} ${infoAttr} style="transform:${scale};transition:transform 0.2s;position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:40px;z-index:${zIndex};${dropShadow}">
      ${selectedHaloHtml}
      ${glowHtml}
      ${getBasketballPinSvg(isSelected, isFeatured)}
      ${starHtml}
      ${infoDotHtml}
      ${badgeHtml}
    </div>
  `;
}

export function getClusterBadgeHtml(
  matchCount: number,
  isSelected: boolean,
  isFeatured = false,
): string {
  const borderStyle = isSelected
    ? 'border:3px solid #2563eb;box-shadow:0 0 0 2px #ffffff, 0 4px 14px rgba(37,99,235,0.5);'
    : isFeatured
      ? 'border:3px solid #fbbf24;box-shadow:0 0 0 2px #78350f, 0 0 16px rgba(245,158,11,0.8);'
      : 'border:3px solid #ffffff;box-shadow:0 4px 12px rgba(234,88,12,0.45), 0 2px 4px rgba(0,0,0,0.2);';

  const bgGradient = isFeatured
    ? 'background:linear-gradient(135deg, #f59e0b 0%, #d97706 100%);'
    : 'background:linear-gradient(135deg, #f97316 0%, #ea580c 100%);';

  return `
    <div class="cluster-badge" style="display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:46px;height:46px;padding:0 8px;border-radius:9999px;${bgGradient}color:#ffffff;${borderStyle}cursor:pointer;transition:transform 0.2s,box-shadow 0.2s;user-select:none;transform:scale(1);">
      <div style="display:flex;align-items:center;gap:3px;">
        <svg width="13" height="13" viewBox="0 0 20 20" fill="none" style="flex-shrink:0;">
          <circle cx="10" cy="10" r="9" fill="#ffffff"/>
          <circle cx="10" cy="10" r="7.5" fill="#f97316" stroke="#0f172a" stroke-width="0.8"/>
          <line x1="10" y1="2.5" x2="10" y2="17.5" stroke="#0f172a" stroke-width="0.8"/>
          <line x1="2.5" y1="10" x2="17.5" y2="10" stroke="#0f172a" stroke-width="0.8"/>
          <path d="M 4.7 4.7 C 7.8 7.4 7.8 12.6 4.7 15.3" stroke="#0f172a" stroke-width="0.8" fill="none"/>
          <path d="M 15.3 4.7 C 12.2 7.4 12.2 12.6 15.3 15.3" stroke="#0f172a" stroke-width="0.8" fill="none"/>
        </svg>
        <span style="font-size:12px;font-weight:800;letter-spacing:-0.02em;line-height:1;font-family:system-ui,sans-serif;">${matchCount}</span>
      </div>
      <span style="font-size:9px;font-weight:700;opacity:0.95;line-height:1;margin-top:1px;font-family:system-ui,sans-serif;">${matchCount === 1 ? 'Spiel' : 'Spiele'}</span>
    </div>
  `;
}

export function getSearchCenterPinHtml(cityName: string): string {
  return `
    <div class="search-center-marker" style="position:relative;display:flex;flex-direction:column;align-items:center;cursor:default;user-select:none;pointer-events:auto;">
      <div style="background:#0f172a;color:#ffffff;font-size:11px;font-weight:600;padding:2px 8px;border-radius:9999px;border:1.5px solid #ef4444;box-shadow:0 2px 6px rgba(0,0,0,0.3);white-space:nowrap;margin-bottom:2px;display:flex;align-items:center;gap:4px;">
        <span style="color:#ef4444;font-size:10px;">🎯</span>
        <span>${cityName}</span>
      </div>
      <div style="position:relative;width:32px;height:38px;display:flex;align-items:center;justify-content:center;">
        <svg width="32" height="38" viewBox="0 0 36 42" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M18 0C8.05888 0 0 8.05888 0 18C0 28.5 18 42 18 42C18 42 36 28.5 36 18C36 8.05888 27.9411 0 18 0Z" fill="#ef4444"/>
          <circle cx="18" cy="18" r="10" fill="#ffffff"/>
          <circle cx="18" cy="18" r="7" fill="#dc2626"/>
          <circle cx="18" cy="18" r="3.5" fill="#ffffff"/>
          <circle cx="18" cy="18" r="1.8" fill="#dc2626"/>
          <line x1="18" y1="8" x2="18" y2="12" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="18" y1="24" x2="18" y2="28" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="8" y1="18" x2="12" y2="18" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="24" y1="18" x2="28" y2="18" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </div>
    </div>
  `;
}

export function getUserLocationPinHtml(): string {
  return `
    <div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
      <span class="user-location-ping" style="position:absolute;width:24px;height:24px;border-radius:9999px;background-color:#3b82f6;"></span>
      <span style="position:relative;width:14px;height:14px;border-radius:9999px;background-color:#2563eb;border:2.5px solid #ffffff;box-shadow:0 0 8px rgba(37,99,235,0.8);"></span>
    </div>
  `;
}

export function createVenueMarkerElement(clusterOrGroup: {
  isSelected: boolean;
  isFeatured?: boolean;
  hasInfo?: boolean;
  matchCount?: number;
  matches?: Match[];
}): HTMLElement {
  const matchCount =
    clusterOrGroup.matchCount ?? clusterOrGroup.matches?.length ?? 1;

  const isSelected = clusterOrGroup.isSelected;

  const isFeatured = Boolean(
    clusterOrGroup.isFeatured ?? clusterOrGroup.matches?.some((m) => m.isFeatured),
  );

  const hasInfo = Boolean(
    clusterOrGroup.hasInfo ?? clusterOrGroup.matches?.some(matchHasInfo),
  );

  const el = document.createElement('div');
  el.className = isFeatured
    ? 'cursor-pointer transition-transform duration-200 featured-venue-marker-wrapper'
    : 'cursor-pointer transition-transform duration-200';
  el.style.zIndex = isSelected ? '30' : isFeatured ? '20' : '10';

  if (isFeatured) {
    el.dataset.featured = 'true';
  }

  if (hasInfo && !isFeatured) {
    el.dataset.hasInfo = 'true';
  }

  el.innerHTML = getBasketballPinHtml(isSelected, matchCount, isFeatured, hasInfo);

  return el;
}

export function createClusterMarkerElement(cluster: {
  matchCount: number;
  isSelected: boolean;
  isFeatured?: boolean;
}): HTMLElement {
  const el = document.createElement('div');
  el.className = 'cursor-pointer transition-transform duration-200';
  el.style.zIndex = cluster.isSelected ? '30' : cluster.isFeatured ? '25' : '20';
  el.innerHTML = getClusterBadgeHtml(
    cluster.matchCount,
    cluster.isSelected,
    Boolean(cluster.isFeatured),
  );

  return el;
}

export function createSearchCenterMarkerElement(cityName: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'search-center-marker pointer-events-auto';
  el.innerHTML = getSearchCenterPinHtml(cityName);

  return el;
}

export function createUserLocationMarkerElement(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'user-location-marker pointer-events-none';
  el.innerHTML = getUserLocationPinHtml();

  return el;
}

export const getUserLocationMarkerHtml = getUserLocationPinHtml;

