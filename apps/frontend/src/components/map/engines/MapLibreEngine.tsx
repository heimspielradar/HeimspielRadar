import * as React from 'react';
import {
  type GeoJSONSource,
  Map as MapLibreMap,
  Marker as MapLibreMarker,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { MapEngineProps } from '../map-engine.types';
import { useFollowedTeams } from '@/lib/followed-teams-storage';
import {
  createClusterMarkerElement,
  createSearchCenterMarkerElement,
  createUserLocationMarkerElement,
  createVenueMarkerElement,
} from '../map-utils';
import { useMapViewModel } from '../useMapViewModel';

// Configure MapLibre Web Worker for Vite
setWorkerUrl(workerUrl);

/**
 * Declarative MapLibre GL View Adapter.
 * Consumes useMapViewModel for coordinate processing, clustering,
 * radius circles, and team bounds fitting.
 */
export function MapLibreEngine({
  matches,
  venueGroups,
  selectedMatchId,
  center,
  zoom,
  userLocation,
  searchLocation,
  radiusKm,
  showRadiusCircle = true,
  onMarkerClick,
  className = 'w-full h-full min-h-[400px]',
  teamQuery,
}: MapEngineProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapRef = React.useRef<MapLibreMap | null>(null);
  const markersRef = React.useRef<MapLibreMarker[]>([]);
  const userMarkerRef = React.useRef<MapLibreMarker | null>(null);
  const searchMarkerRef = React.useRef<MapLibreMarker | null>(null);
  const isLoadedRef = React.useRef<boolean>(false);
  const { followedTeamIdSet } = useFollowedTeams();

  const {
    clusters,
    currentZoom,
    onZoomChange,
    radiusGeoJson,
    teamBounds,
  } = useMapViewModel({
    matches,
    venueGroups,
    selectedMatchId,
    zoom,
    searchLocation,
    radiusKm,
    showRadiusCircle,
    teamQuery,
  });

  // Initialize MapLibre
  React.useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const map = new MapLibreMap({
      container: containerRef.current,
      style: 'https://tiles.openfreemap.org/styles/bright',
      center: [center[1], center[0]], // [lng, lat]
      zoom,
    });

    map.addControl(new NavigationControl({ showCompass: false }), 'top-left');

    map.on('load', () => {
      isLoadedRef.current = true;
      map.resize();

      // Setup radius circle source and layers
      if (!map.getSource('search-radius-source')) {
        map.addSource('search-radius-source', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [],
          },
        });

        map.addLayer({
          id: 'search-radius-fill',
          type: 'fill',
          source: 'search-radius-source',
          paint: {
            'fill-color': '#ea580c',
            'fill-opacity': 0.08,
          },
        });

        map.addLayer({
          id: 'search-radius-line',
          type: 'line',
          source: 'search-radius-source',
          paint: {
            'line-color': '#ea580c',
            'line-width': 1.5,
            'line-dasharray': [2, 2],
          },
        });
      }
    });

    map.on('zoomend', () => {
      onZoomChange(map.getZoom());
    });

    map.on('error', (e) => {
      console.error('MapLibre error:', e);
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });

    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      isLoadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update center smoothly when center coordinate changes (only when no teamQuery active)
  React.useEffect(() => {
    const map = mapRef.current;

    if (!map || teamQuery) {
      return;
    }

    map.flyTo({
      center: [center[1], center[0]],
      duration: 600,
    });
  }, [center[0], center[1], teamQuery]);

  // Fit map bounds when teamQuery is active and teamBounds are computed
  React.useEffect(() => {
    const map = mapRef.current;

    if (!map || !teamBounds) {
      return;
    }

    if (teamBounds.isSingleVenue && teamBounds.singleCenter) {
      map.flyTo({
        center: teamBounds.singleCenter,
        zoom: 12,
        duration: 500,
      });

      return;
    }

    map.fitBounds(teamBounds.bbox, {
      padding: 60,
      maxZoom: 14,
      duration: 500,
    });
  }, [teamBounds]);

  // Update user location marker
  React.useEffect(() => {
    const map = mapRef.current;

    if (!map) {
      return;
    }

    if (userMarkerRef.current) {
      userMarkerRef.current.remove();
      userMarkerRef.current = null;
    }

    if (!userLocation) {
      return;
    }

    const el = createUserLocationMarkerElement();

    const marker = new MapLibreMarker({ element: el, anchor: 'center' })
      .setLngLat([userLocation[1], userLocation[0]])
      .addTo(map);

    userMarkerRef.current = marker;
  }, [userLocation]);

  // Update search center marker
  React.useEffect(() => {
    const map = mapRef.current;

    if (!map) {
      return;
    }

    if (searchMarkerRef.current) {
      searchMarkerRef.current.remove();
      searchMarkerRef.current = null;
    }

    if (!searchLocation || searchLocation.name === 'Mein Standort') {
      return;
    }

    const el = createSearchCenterMarkerElement(searchLocation.name);

    const marker = new MapLibreMarker({ element: el, anchor: 'bottom' })
      .setLngLat([searchLocation.lng, searchLocation.lat])
      .addTo(map);

    searchMarkerRef.current = marker;
  }, [searchLocation]);

  // Update radius circle GeoJSON data
  React.useEffect(() => {
    const map = mapRef.current;

    if (!map) {
      return;
    }

    const updateSourceData = () => {
      // SAFETY: MapLibre getSource returns GeoJSONSource for geojson type source
      const source = map.getSource('search-radius-source') as GeoJSONSource | undefined;

      if (!source) {
        return;
      }

      source.setData(radiusGeoJson);
    };

    if (isLoadedRef.current) {
      updateSourceData();
    } else {
      map.once('load', updateSourceData);
    }
  }, [radiusGeoJson]);

  // Update venue & cluster markers
  React.useEffect(() => {
    const map = mapRef.current;

    if (!map) {
      return;
    }

    for (const marker of markersRef.current) {
      marker.remove();
    }

    markersRef.current = [];

    for (const cluster of clusters) {
      const hasFollowedTeam = cluster.matches.some(
        (m) =>
          followedTeamIdSet.has(m.homeTeam.id) ||
          followedTeamIdSet.has(m.guestTeam.id),
      );

      if (cluster.isCluster) {
        const el = createClusterMarkerElement(cluster);

        if (hasFollowedTeam) {
          el.dataset.followedTeam = 'true';
          el.style.boxShadow =
            '0 0 0 3px rgba(245, 158, 11, 0.95), 0 0 14px rgba(245, 158, 11, 0.65)';
          el.style.borderRadius = '9999px';
        }

        el.addEventListener('click', (e) => {
          e.stopPropagation();

          const isSinglePoint =
            Math.abs(cluster.bounds.maxLat - cluster.bounds.minLat) < 0.0001 &&
            Math.abs(cluster.bounds.maxLng - cluster.bounds.minLng) < 0.0001;

          if (currentZoom >= 15 || isSinglePoint) {
            onMarkerClick(cluster.matches[0]);
          } else {
            map.fitBounds(
              [
                [cluster.bounds.minLng, cluster.bounds.minLat],
                [cluster.bounds.maxLng, cluster.bounds.maxLat],
              ],
              {
                padding: 50,
                maxZoom: 15,
                duration: 500,
              },
            );
          }
        });

        const marker = new MapLibreMarker({ element: el, anchor: 'center' })
          .setLngLat([cluster.longitude, cluster.latitude])
          .addTo(map);

        marker.getElement().style.zIndex = cluster.isSelected
          ? '30'
          : cluster.isFeatured
            ? '25'
            : '20';

        markersRef.current.push(marker);
      } else {
        const el = createVenueMarkerElement(cluster);

        if (hasFollowedTeam) {
          el.dataset.followedTeam = 'true';
          el.style.filter =
            'drop-shadow(0 0 4px rgba(245, 158, 11, 0.95)) drop-shadow(0 0 10px rgba(245, 158, 11, 0.6))';
        }

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          onMarkerClick(cluster.matches[0]);
        });

        const marker = new MapLibreMarker({ element: el, anchor: 'bottom' })
          .setLngLat([cluster.longitude, cluster.latitude])
          .addTo(map);

        marker.getElement().style.zIndex = cluster.isSelected
          ? '30'
          : cluster.isFeatured
            ? '20'
            : '10';

        markersRef.current.push(marker);

        if (cluster.isSelected) {
          const flyToSelected = () => {
            map.flyTo({
              center: [cluster.longitude, cluster.latitude],
              duration: 600,
            });
          };

          if (isLoadedRef.current) {
            flyToSelected();
          } else {
            map.once('load', flyToSelected);
          }
        }
      }
    }
  }, [clusters, currentZoom, onMarkerClick, followedTeamIdSet]);

  return <div ref={containerRef} className={className} />;
}
