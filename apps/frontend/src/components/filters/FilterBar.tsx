import * as React from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Layers,
  Loader2,
  LocateFixed,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Users,
  X,
} from 'lucide-react';
import type { League, TeamSuggestion } from '@sundayleague/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { UnifiedSearchInput } from '@/components/filters/shared/UnifiedSearchInput';
import type { CitySuggestion } from '@/lib/cities';
import { formatLastSyncedAt } from '@/lib/date-utils';
import { getDonationUrl, getTransparencyUrl } from '@/lib/donation';
import { STUTTGART_FALLBACK } from '@/lib/geo-utils';
import type {
  MatchFiltersActions,
  MatchFiltersPatch,
  MatchFiltersState,
} from '@/lib/use-match-filters';
import { useBottomSheetDrag } from '@/lib/use-bottom-sheet-drag';

export interface FilterAvailableOptions {
  leagues: League[];
  genders: string[];
  ageClasses: string[];
  skillLevels: string[];
  matchCount?: number;
  matchesCount?: number;
  isLoading?: boolean;
  lastSyncedAt?: string | null;
}

export interface FilterBarProps {
  isOpen?: boolean;
  onClose?: () => void;
  filters: MatchFiltersState;
  availableOptions: FilterAvailableOptions;
  actions: MatchFiltersActions;
  hasSelectedVenue?: boolean;
  followedTeamCount?: number;
  className?: string;
  donationUrl?: string;
  transparencyUrl?: string;
}

interface DatePreset {
  id: MatchFiltersState['dateMode'];
  label: string;
}

const DATE_PRESETS: DatePreset[] = [
  { id: 'today', label: 'Heute' },
  { id: 'tomorrow', label: 'Morgen' },
  { id: 'weekend', label: 'Wochenende' },
  { id: 'next-weekend', label: 'Nächstes WE' },
  { id: 'all', label: 'Alle' },
];

export function FilterBar({
  isOpen,
  onClose,
  filters,
  availableOptions,
  actions,
  hasSelectedVenue = false,
  followedTeamCount = 0,
  className = '',
  donationUrl = getDonationUrl(),
  transparencyUrl = getTransparencyUrl(),
}: FilterBarProps) {
  // Mobile Bottom Sheet open state
  const [isMobileSheetOpen, setIsMobileSheetOpen] = React.useState(false);

  // Gesture drag & spring animation hook for mobile bottom sheet
  const {
    isAnimatingOut,
    dragY,
    isDragging,
    closeWithAnimation,
    touchHandlers: sheetTouchHandlers,
  } = useBottomSheetDrag({
    onClose: () => {
      setIsMobileSheetOpen(false);
      onClose?.();
    },
  });

  // Swipe-up detection on the collapsed bottom bar
  const barTouchStartYRef = React.useRef(0);

  const handleBarTouchStart = React.useCallback((e: React.TouchEvent) => {
    const touch = e.touches[0];

    if (touch) {
      barTouchStartYRef.current = touch.clientY;
    }
  }, []);

  const handleBarTouchMove = React.useCallback(
    (e: React.TouchEvent) => {
      const touch = e.touches[0];

      if (!touch) {
        return;
      }

      const deltaY = touch.clientY - barTouchStartYRef.current;

      // Swipe up gesture (drag up >= 15px) opens sheet smoothly
      if (deltaY < -15 && !isMobileSheetOpen) {
        setIsMobileSheetOpen(true);
      }
    },
    [isMobileSheetOpen]
  );

  // Desktop Sidebar collapse state
  const [isSidebarCollapsed, setIsSidebarCollapsed] = React.useState(false);

  // Popovers on Desktop
  const [desktopPopover, setDesktopPopover] = React.useState<'date' | 'radius' | null>(null);

  // Sync external isOpen prop (e.g. from header or keyboard shortcut)
  React.useEffect(() => {
    if (isOpen) {
      setIsMobileSheetOpen(true);
      setIsSidebarCollapsed(false);
    }
  }, [isOpen]);

  const {
    location,
    dateMode,
    dateFrom,
    dateTo,
    dateRangeDisplay,
    onlyUpcoming,
    onlyFollowedTeams,
    radiusKm,
    teamQuery,
    genders,
    ageClasses,
    activeFilterCount,
  } = filters;

  const {
    setFilters,
    resetFilters,
    locateUser,
  } = actions;

  const isCustomCityActive = Boolean(
    !teamQuery &&
      location?.name &&
      (location.name !== STUTTGART_FALLBACK.name ||
        Math.abs(location.lat - STUTTGART_FALLBACK.lat) > 0.001 ||
        Math.abs(location.lng - STUTTGART_FALLBACK.lng) > 0.001),
  );

  const handleSelectCity = React.useCallback(
    (city: CitySuggestion) => {
      setFilters({
        location: {
          lat: city.lat,
          lng: city.lng,
          name: city.name,
        },
        teamQuery: undefined,
        onlyFollowedTeams: false,
      });
    },
    [setFilters],
  );

  const handleSelectTeam = React.useCallback(
    (s: TeamSuggestion) => {
      const patch: MatchFiltersPatch = {
        teamQuery: s.name,
        onlyFollowedTeams: false,
      };

      if (s.akName) {
        patch.ageClasses = [s.akName];
      }

      if (s.geschlecht) {
        patch.genders = [s.geschlecht];
      }

      setFilters(patch);
    },
    [setFilters],
  );

  const handleSelectRawTeam = React.useCallback(
    (raw: string) => {
      setFilters({ teamQuery: raw });
    },
    [setFilters],
  );

  const handleClearTeam = React.useCallback(() => {
    setFilters({ teamQuery: undefined });
  }, [setFilters]);

  const handleClearCity = React.useCallback(() => {
    setFilters({
      location: STUTTGART_FALLBACK,
      radiusKm: 30,
    });
  }, [setFilters]);

  const handleToggleFollowedTeams = React.useCallback(() => {
    setFilters({
      onlyFollowedTeams: !onlyFollowedTeams,
      teamQuery: undefined,
    });
  }, [onlyFollowedTeams, setFilters]);

  const effectiveMatchCount =
    availableOptions.matchesCount ?? availableOptions.matchCount ?? 0;

  const dateLabel = React.useMemo(() => {
    switch (dateMode) {
      case 'today':
        return 'Heute';
      case 'tomorrow':
        return 'Morgen';
      case 'weekend':
        return 'Wochenende';
      case 'next-weekend':
        return 'Nächstes WE';
      case 'custom':
        return dateRangeDisplay || 'Zeitraum';
      default:
        return 'Termin';
    }
  }, [dateMode, dateRangeDisplay]);

  // Shared Filter Form Body (Rendered in Desktop Sidebar & Mobile Bottom Sheet)
  const filterFormContent = (
    <div className="space-y-5">
      {/* 1. Quick Stats & Reset */}
      <div className="flex items-center justify-between rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs">
        <div className="flex items-center gap-1.5">
          {availableOptions.isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />}
          <div>
            <span className="font-bold text-foreground">
              {effectiveMatchCount} Spiele
            </span>{' '}
            <span className="text-muted-foreground">gefunden</span>
          </div>
        </div>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={resetFilters}
            className="flex items-center gap-1 font-semibold text-primary hover:underline"
          >
            <RotateCcw className="h-3 w-3" />
            Zurücksetzen
          </button>
        )}
      </div>

      {/* 2. Spieltermin & Manuelle Zeitspanne */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Calendar className="h-3.5 w-3.5 text-primary" />
            Spieltermin
          </span>
          {dateMode === 'custom' && (
            <Badge variant="outline" className="text-[10px] font-mono border-primary/40 text-primary bg-primary/5">
              Eigener Zeitraum
            </Badge>
          )}
        </div>

        {/* Quick Date Presets */}
        <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {DATE_PRESETS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilters({ dateMode: item.id })}
              className={`rounded py-1.5 text-xs font-medium transition ${
                dateMode === item.id
                  ? 'bg-background text-foreground shadow-xs font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Manuelle Zeitspanne (Datum Von – Bis) */}
        <div className="rounded-xl border border-border/70 bg-card/60 p-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground uppercase">
            <span>Manuelle Zeitspanne</span>
            {dateMode === 'custom' && (
              <span className="font-mono text-[10px] text-primary lowercase">
                {dateRangeDisplay}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[10px] font-medium text-muted-foreground">Von</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  const nextTo = dateTo && nextFrom && dateTo < nextFrom ? nextFrom : dateTo;
                  setFilters({ dateFrom: nextFrom, dateTo: nextTo });
                }}
                className="h-8 rounded-lg border border-border bg-background px-2 py-1 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                aria-label="Startdatum (Von)"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[10px] font-medium text-muted-foreground">Bis</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  const nextTo = e.target.value;
                  const nextFrom = dateFrom && nextTo && nextTo < dateFrom ? nextTo : dateFrom;
                  setFilters({ dateFrom: nextFrom, dateTo: nextTo });
                }}
                className="h-8 rounded-lg border border-border bg-background px-2 py-1 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                aria-label="Enddatum (Bis)"
              />
            </label>
          </div>
        </div>

        {/* Toggle: Nur anstehende Spiele */}
        <div className="flex items-center justify-between rounded-xl border border-border/60 bg-card/40 p-2.5">
          <div className="space-y-0.5">
            <span className="text-xs font-medium text-foreground block">
              Nur anstehende Spiele
            </span>
            <span className="text-[10px] text-muted-foreground block">
              Beendete Spiele mit Endergebnis ausblenden
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={onlyUpcoming}
            onClick={() => setFilters({ onlyUpcoming: !onlyUpcoming })}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              onlyUpcoming ? 'bg-primary' : 'bg-muted'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                onlyUpcoming ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* 3. Kombinierte Suche (Stadt, PLZ oder Verein) */}
      <div className="space-y-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Search className="h-3.5 w-3.5 text-primary" />
          Ort oder Verein
        </span>
        <UnifiedSearchInput
          location={location}
          teamQuery={teamQuery}
          radiusKm={radiusKm}
          onSelectCity={handleSelectCity}
          onSelectTeam={handleSelectTeam}
          onSelectRawTeam={handleSelectRawTeam}
          onClearCity={handleClearCity}
          onClearTeam={handleClearTeam}
        />
      </div>

      {/* 4. Umkreis */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Compass className="h-3.5 w-3.5 text-primary" />
            Umkreis: {teamQuery ? 'Inaktiv' : `${radiusKm} km`}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => locateUser()}
            className="h-6 px-1.5 text-[11px] text-primary"
          >
            <LocateFixed className="mr-1 h-3 w-3" />
            Mein Standort
          </Button>
        </div>

        {teamQuery ? (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-2.5 text-xs text-muted-foreground flex items-start gap-2">
            <span className="text-sm shrink-0">ℹ️</span>
            <span>
              Alle Spiele von <strong>{teamQuery}</strong> werden überregional angezeigt (Umkreisfilter inaktiv).
            </span>
          </div>
        ) : (
          <div className="w-full space-y-1.5">
            <Slider
              min={5}
              max={50}
              step={5}
              value={[radiusKm]}
              onValueChange={(val) => val[0] && setFilters({ radiusKm: val[0] })}
              disabled={Boolean(teamQuery)}
              aria-label="Suchradius in Kilometern"
              className="w-full"
            />
            <div className="flex w-full items-center justify-between text-[10px] font-mono text-muted-foreground select-none">
              <span>5 km</span>
              <span>25 km</span>
              <span>50 km</span>
            </div>
          </div>
        )}
      </div>

      {/* 5. Geschlecht */}
      <div className="space-y-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Users className="h-3.5 w-3.5 text-primary" />
          Geschlecht
        </span>
        <div className="grid grid-cols-3 gap-1">
          {['männlich', 'weiblich', 'mix'].map((g) => {
            const isSelected = genders.includes(g);

            return (
              <button
                key={g}
                type="button"
                onClick={() =>
                  setFilters({
                    genders: isSelected
                      ? genders.filter((x) => x !== g)
                      : [...genders, g],
                  })
                }
                className={`rounded-lg py-1.5 text-xs font-medium border transition ${
                  isSelected
                    ? 'border-primary bg-primary text-primary-foreground font-bold'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                {g === 'männlich' ? 'Herren' : g === 'weiblich' ? 'Damen' : 'Mix'}
              </button>
            );
          })}
        </div>
      </div>

      {/* 6. Altersklasse Chips */}
      <div className="space-y-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Layers className="h-3.5 w-3.5 text-primary" />
          Altersklasse
        </span>
        <div className="flex flex-wrap gap-1">
          {availableOptions.ageClasses.map((ak) => {
            const isSelected = ageClasses.includes(ak);

            return (
              <button
                key={ak}
                type="button"
                onClick={() =>
                  setFilters({
                    ageClasses: isSelected
                      ? ageClasses.filter((x) => x !== ak)
                      : [...ageClasses, ak],
                  })
                }
                className={`rounded-full px-2.5 py-1 text-xs font-medium border transition ${
                  isSelected
                    ? 'border-primary bg-primary text-primary-foreground font-semibold'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                {ak}
              </button>
            );
          })}
        </div>
      </div>

      <hr className="border-border/60" />

      {/* Unterstützer-Box: Hallenkaffee & Transparenz */}
      <div className="rounded-xl border border-amber-500/25 bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-transparent p-4 shadow-xs">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <span>Gefällt dir HeimspielRadar?</span>
          <span role="img" aria-hidden="true" className="text-sm leading-none">
            ☕
          </span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          Wir sind 100% werbefrei und Open Source. Hilf uns, die Server am Laufen zu halten!
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <a
            href={donationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-500/25 hover:text-amber-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <span role="img" aria-hidden="true">
              ☕
            </span>
            <span>Einen Kaffee spendieren</span>
          </a>
          <span className="text-muted-foreground/50 select-none">•</span>
          <a
            href={transparencyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <span role="img" aria-hidden="true">
              📊
            </span>
            <span>Finanzen einsehen (TRANSPARENCY.md)</span>
          </a>
        </div>
      </div>

      {/* Last Sync Info Footer */}
      {availableOptions.lastSyncedAt && (
        <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
          <span className="flex items-center gap-1.5 truncate">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">{formatLastSyncedAt(availableOptions.lastSyncedAt)}</span>
          </span>
          <span className="font-mono text-[10px] text-muted-foreground/70 shrink-0">
            DBB Live
          </span>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* 1. DESKTOP SPLIT-SIDEBAR (≥ md Screen: Left Side of Map) */}
      <aside
        aria-label="Filtereinstellungen"
        className={`hidden md:flex flex-col border-r border-border/80 bg-background/95 backdrop-blur-md shadow-xl transition-all duration-300 relative z-30 shrink-0 ${
          isSidebarCollapsed ? 'w-12' : 'w-80 lg:w-96'
        } ${className}`}
      >
        {/* Toggle Collapse Button */}
        <button
          type="button"
          onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          className="absolute -right-3 top-5 z-40 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background shadow-md hover:bg-muted text-muted-foreground hover:text-foreground transition"
          title={isSidebarCollapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste minimieren'}
        >
          {isSidebarCollapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
        </button>

        {isSidebarCollapsed ? (
          <div className="flex flex-col items-center py-6 gap-4 text-muted-foreground">
            <button
              type="button"
              onClick={() => setIsSidebarCollapsed(false)}
              className="p-1 hover:text-foreground"
              aria-label="Filter öffnen"
            >
              <SlidersHorizontal className="h-5 w-5 text-primary" />
            </button>
            <span className="[writing-mode:vertical-rl] text-xs font-bold tracking-wider uppercase rotate-180">
              Filter ({activeFilterCount})
            </span>
          </div>
        ) : (
          <div className="flex flex-col h-full overflow-hidden">
            {/* Sidebar Header */}
            <div className="flex items-center justify-between border-b border-border/80 px-4 py-3.5 bg-card/60">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold text-foreground">
                  Filter & Umkreis
                </h2>
              </div>
              <Badge variant="outline" className="text-[10px] flex items-center gap-1">
                {availableOptions.isLoading && <Loader2 className="h-2.5 w-2.5 animate-spin text-primary shrink-0" />}
                <span>{effectiveMatchCount} Spiele</span>
              </Badge>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 overscroll-contain">
              {filterFormContent}
            </div>
          </div>
        )}
      </aside>

      {/* 2. BOTTOM QUICK-FILTER AREA (Hidden when a venue/match modal is active to prevent any overlap) */}
      {!hasSelectedVenue && (
        /* NATIVE DOCKED BOTTOM SHEET PEEK (Apple Maps standard) */
        <div
          data-testid="bottom-filter-bar"
          className="fixed md:absolute bottom-0 inset-x-0 md:bottom-4 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 z-30 flex flex-col items-center w-full md:max-w-xl pointer-events-none"
        >
          {/* Desktop Quick Date Popover */}
          {desktopPopover === 'date' && (
            <div className="hidden md:block absolute bottom-full mb-2 left-4 z-40 w-64 rounded-xl border border-border bg-popover/95 p-2.5 shadow-2xl backdrop-blur-md pointer-events-auto">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase px-2 py-1">
                Spieltermin wählen
              </div>
              <div className="grid grid-cols-1 gap-1">
                {DATE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setFilters({ dateMode: preset.id });
                      setDesktopPopover(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium ${
                      dateMode === preset.id
                        ? 'bg-primary text-primary-foreground font-semibold'
                        : 'hover:bg-muted text-foreground'
                    }`}
                  >
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>

              {/* Custom Date Range in Desktop Popover */}
              <div className="pt-2 mt-2 border-t border-border/60">
                <div className="text-[10px] font-semibold text-muted-foreground uppercase px-1 mb-1.5 flex items-center justify-between">
                  <span>Eigener Zeitraum</span>
                  {dateMode === 'custom' && (
                    <span className="text-[10px] text-primary lowercase">{dateRangeDisplay}</span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5 px-1">
                  <label className="flex flex-col gap-0.5 text-[10px] text-muted-foreground">
                    <span>Von</span>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => {
                        const nextFrom = e.target.value;
                        const nextTo = dateTo && nextFrom && dateTo < nextFrom ? nextFrom : dateTo;
                        setFilters({ dateFrom: nextFrom, dateTo: nextTo });
                      }}
                      className="h-7 w-full rounded-md border border-border bg-background px-1.5 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                      aria-label="Desktop Startdatum (Von)"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 text-[10px] text-muted-foreground">
                    <span>Bis</span>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => {
                        const nextTo = e.target.value;
                        const nextFrom = dateFrom && nextTo && nextTo < dateFrom ? nextTo : dateFrom;
                        setFilters({ dateFrom: nextFrom, dateTo: nextTo });
                      }}
                      className="h-7 w-full rounded-md border border-border bg-background px-1.5 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                      aria-label="Desktop Enddatum (Bis)"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Desktop Quick Radius Popover */}
          {desktopPopover === 'radius' && (
            <div className="hidden md:block absolute bottom-full mb-2 left-24 z-40 w-56 rounded-xl border border-border bg-popover/95 p-3 shadow-2xl backdrop-blur-md pointer-events-auto">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase pb-2">
                Suchradius
              </div>
              <div className="grid grid-cols-4 gap-1.5 mb-3">
                {[10, 20, 35, 50].map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => {
                      setFilters({ radiusKm: km });
                      setDesktopPopover(null);
                    }}
                    className={`rounded-lg py-1 text-xs font-semibold ${
                      radiusKm === km
                        ? 'bg-primary text-primary-foreground'
                        : 'border border-border/80 hover:bg-muted text-foreground'
                    }`}
                  >
                    {km}km
                  </button>
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  locateUser();
                  setDesktopPopover(null);
                }}
                className="w-full text-xs h-7"
              >
                <LocateFixed className="mr-1.5 h-3.5 w-3.5 text-primary" />
                Mein Standort
              </Button>
            </div>
          )}

          <div
            onTouchStart={handleBarTouchStart}
            onTouchMove={handleBarTouchMove}
            className="pointer-events-auto w-full md:rounded-2xl rounded-t-[28px] border-t md:border border-border bg-card/95 shadow-2xl backdrop-blur-2xl px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:py-2.5 ring-1 ring-border/20 transition-all"
          >
            {/* Native Drag Handle for Mobile */}
            <button
              type="button"
              onTouchStart={handleBarTouchStart}
              onTouchMove={handleBarTouchMove}
              onClick={() => setIsMobileSheetOpen(true)}
              className="md:hidden flex w-full flex-col items-center pt-0.5 pb-2 text-muted-foreground hover:text-foreground transition touch-none cursor-grab active:cursor-grabbing"
              aria-label="Filter & Suche nach oben ziehen oder öffnen"
            >
              <div className="h-1.5 w-12 rounded-full bg-muted-foreground/40" />
            </button>

            {/* Row 1: Native Search Capsule & Filter Trigger */}
            <div className="flex items-center gap-2">
              {teamQuery ? (
                <div
                  data-testid="bottom-bar-team-chip"
                  className="flex flex-1 items-center justify-between rounded-2xl border border-primary/40 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary shadow-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm shrink-0">🏀</span>
                    <span className="truncate">{teamQuery}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearTeam}
                    className="rounded-full p-1 hover:bg-primary/20 text-primary transition"
                    aria-label="Vereinsfilter aufheben"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : isCustomCityActive ? (
                <div
                  data-testid="bottom-bar-city-chip"
                  className="flex flex-1 items-center justify-between rounded-2xl border border-primary/40 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary shadow-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm shrink-0">📍</span>
                    <span className="truncate">
                      {location.name} (Radius: {radiusKm} km)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearCity}
                    className="rounded-full p-1 hover:bg-primary/20 text-primary transition"
                    aria-label="Ortsfilter aufheben"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (window.innerWidth < 768) {
                      setIsMobileSheetOpen(true);
                    } else {
                      setIsSidebarCollapsed(false);
                    }
                  }}
                  className="flex flex-1 items-center gap-2.5 rounded-2xl border border-border bg-card px-3.5 py-2 text-xs text-muted-foreground hover:border-primary/50 hover:bg-muted transition shadow-inner group"
                >
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                    <Search className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 text-left">
                    <span className="block truncate font-medium text-foreground group-hover:text-primary transition leading-tight">
                      Stadt, PLZ oder Verein suchen...
                    </span>
                    <span className="flex items-center gap-1 truncate text-[10px] text-muted-foreground font-mono">
                      <span>{location?.name ? `📍 ${location.name} (${radiusKm} km)` : `${radiusKm} km`} • {dateLabel} •</span>
                      {availableOptions.isLoading && <Loader2 className="h-2.5 w-2.5 animate-spin text-primary shrink-0" />}
                      <span>{effectiveMatchCount} Spiele</span>
                    </span>
                  </div>
                </button>
              )}

              {/* Primary Filter Button */}
              <button
                type="button"
                onClick={() => {
                  if (window.innerWidth < 768) {
                    setIsMobileSheetOpen(true);
                  } else {
                    setIsSidebarCollapsed(false);
                  }
                }}
                className="flex shrink-0 items-center gap-1.5 rounded-2xl bg-primary px-3.5 py-2.5 text-xs font-bold text-primary-foreground shadow-md transition hover:brightness-110 active:scale-95"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Filter</span>
                {activeFilterCount > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-white px-1 font-mono text-[10px] font-bold text-primary">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>

            {/* Row 2: Horizontal Quick Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 px-0.5">
              {/* Followed Teams 1-Click Quick-Filter Chip */}
              {followedTeamCount > 0 && (
                <button
                  type="button"
                  onClick={handleToggleFollowedTeams}
                  data-testid="filter-followed-teams-chip"
                  aria-pressed={Boolean(onlyFollowedTeams)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                    onlyFollowedTeams
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 border border-amber-500/35'
                  }`}
                >
                  <Star
                    className={`h-3.5 w-3.5 ${
                      onlyFollowedTeams
                        ? 'fill-slate-950'
                        : 'fill-amber-400 text-amber-500'
                    }`}
                  />
                  <span>Meine Teams ({followedTeamCount})</span>
                </button>
              )}

              {/* Date Chip */}
              <button
                type="button"
                onClick={() => {
                  if (window.innerWidth < 768) {
                    setIsMobileSheetOpen(true);
                  } else {
                    setDesktopPopover(desktopPopover === 'date' ? null : 'date');
                  }
                }}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold transition ${
                  dateMode !== 'all'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-muted/80 text-foreground hover:bg-muted border border-border'
                }`}
              >
                <Calendar className="h-3.5 w-3.5" />
                <span>{dateLabel}</span>
                <ChevronDown className="h-3 w-3 opacity-70" />
              </button>

              {/* Radius Chip */}
              <button
                type="button"
                onClick={() => {
                  if (window.innerWidth < 768) {
                    setIsMobileSheetOpen(true);
                  } else {
                    setDesktopPopover(desktopPopover === 'radius' ? null : 'radius');
                  }
                }}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold transition ${
                  teamQuery
                    ? 'bg-muted/40 text-muted-foreground/60 line-through'
                    : radiusKm !== 30
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-muted/80 text-foreground hover:bg-muted border border-border'
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                <span>{teamQuery ? 'Alle Hallen' : `${radiusKm} km`}</span>
                {!teamQuery && <ChevronDown className="h-3 w-3 opacity-70" />}
              </button>

              {/* Quick Gender Chips */}
              {['männlich', 'weiblich'].map((g) => {
                const isSelected = genders.includes(g);

                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() =>
                      setFilters({
                        genders: isSelected
                          ? genders.filter((x) => x !== g)
                          : [...genders, g],
                      })
                    }
                    className={`shrink-0 rounded-xl px-2.5 py-1 text-xs font-medium border transition ${
                      isSelected
                        ? 'border-primary bg-primary text-primary-foreground font-semibold'
                        : 'border-border bg-muted/80 text-foreground hover:bg-muted'
                    }`}
                  >
                    {g === 'männlich' ? 'Herren' : 'Damen'}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3. MOBILE BOTTOM SHEET (Sliding up from bottom, thumb-reachable) */}
      {isMobileSheetOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Filtereinstellungen"
        >
          {/* Backdrop */}
          <div
            className={`fixed inset-0 bg-black/70 backdrop-blur-xs ${
              isAnimatingOut ? 'animate-backdrop-out' : 'animate-backdrop-in'
            }`}
            onClick={closeWithAnimation}
          />

          {/* Bottom Sheet Container with iOS Spring Animation & Drag Gesture */}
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
            className={`relative z-10 flex max-h-[85dvh] flex-col rounded-t-[28px] border-t border-border bg-card shadow-2xl overflow-hidden ${
              isAnimatingOut ? 'modal-mobile-sheet-out' : 'modal-mobile-sheet-in'
            }`}
          >
            {/* Drag Handle Bar & Header (Touch gesture zone) */}
            <div
              {...sheetTouchHandlers}
              className="flex flex-col items-center pt-3 pb-2 border-b border-border/60 cursor-grab active:cursor-grabbing touch-none select-none"
            >
              <div className="h-1.5 w-12 rounded-full bg-muted-foreground/40 mb-2" />
              <div className="flex w-full items-center justify-between px-5">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-primary" />
                  <span className="text-sm font-bold text-foreground">
                    Filter & Umkreis
                  </span>
                </div>
                <button
                  type="button"
                  onClick={closeWithAnimation}
                  className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label="Schließen"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Form Content */}
            <div className="flex-1 overflow-y-auto p-5 overscroll-contain">
              {filterFormContent}
            </div>

            {/* Sticky Action Footer */}
            <div className="border-t border-border p-4 bg-card/95 flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={resetFilters}
              >
                Zurücksetzen
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={closeWithAnimation}
                className="flex-1 font-bold flex items-center justify-center gap-1.5"
              >
                {availableOptions.isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
                <span>{effectiveMatchCount} Spiele anzeigen</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
