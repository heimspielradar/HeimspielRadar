import * as React from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  MapPin,
} from 'lucide-react';
import type { Match } from '@heimspielradar/shared-types';
import { Badge } from '@/components/ui/badge';
import {
  compareMatchesChronologically,
  formatDisplayDate,
  formatKickoffTime,
} from '@/lib/date-utils';

type ScheduleFilterMode = 'all' | 'played' | 'upcoming';

export interface LeagueScheduleTabProps {
  matches: Match[];
  onSelectMatch: (matchId: number) => void;
}

function hasFinalResult(match: Match): boolean {
  return Boolean(match.result && match.result.trim().length > 0);
}

interface MatchDayGroup {
  matchDay: number;
  matches: Match[];
}

export function LeagueScheduleTab({
  matches,
  onSelectMatch,
}: LeagueScheduleTabProps) {
  const [filterMode, setFilterMode] = React.useState<ScheduleFilterMode>('all');
  const [selectedTeamId, setSelectedTeamId] = React.useState<string>('');

  const teams = React.useMemo(() => {
    const map = new Map<number, string>();

    for (const m of matches) {
      map.set(m.homeTeam.id, m.homeTeam.name);
      map.set(m.guestTeam.id, m.guestTeam.name);
    }

    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }, [matches]);

  const filteredMatches = React.useMemo(() => {
    const teamIdNum = selectedTeamId ? Number(selectedTeamId) : null;
    const list: Match[] = [];

    for (const match of matches) {
      const played = hasFinalResult(match);

      if (filterMode === 'played' && !played) {
        continue;
      }

      if (filterMode === 'upcoming' && played) {
        continue;
      }

      if (
        teamIdNum != null &&
        match.homeTeam.id !== teamIdNum &&
        match.guestTeam.id !== teamIdNum
      ) {
        continue;
      }

      list.push(match);
    }

    return list;
  }, [matches, filterMode, selectedTeamId]);

  const groupedByMatchDay = React.useMemo<MatchDayGroup[]>(() => {
    const map = new Map<number, Match[]>();

    for (const match of filteredMatches) {
      const day = match.matchDay > 0 ? match.matchDay : 0;
      const existing = map.get(day);

      if (existing) {
        existing.push(match);
      } else {
        map.set(day, [match]);
      }
    }

    const groups: MatchDayGroup[] = [];
    const sortedDays = Array.from(map.keys()).sort((a, b) => a - b);

    for (const day of sortedDays) {
      const dayMatches = map.get(day) ?? [];
      dayMatches.sort(compareMatchesChronologically);
      groups.push({ matchDay: day, matches: dayMatches });
    }

    return groups;
  }, [filteredMatches]);

  return (
    <div className="space-y-4" data-testid="league-schedule-tab">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card p-3.5 shadow-xs">
        <div
          role="group"
          aria-label="Spiele filtern"
          className="flex items-center rounded-lg border border-border/70 bg-muted/50 p-0.5 text-xs"
        >
          {(
            [
              { key: 'all', label: 'Alle' },
              { key: 'played', label: 'Gespielt' },
              { key: 'upcoming', label: 'Kommend' },
            ] as const
          ).map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => setFilterMode(pill.key)}
              aria-pressed={filterMode === pill.key}
              data-testid={`schedule-filter-${pill.key}`}
              className={`rounded-md px-3 py-1 font-semibold transition cursor-pointer ${
                filterMode === pill.key
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedTeamId}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            aria-label="Nach Team filtern"
            data-testid="schedule-team-filter"
            className="h-8 rounded-lg border border-border/80 bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <option value="">Alle Teams ({teams.length})</option>
            {teams.map((team) => (
              <option key={team.id} value={String(team.id)}>
                {team.name}
              </option>
            ))}
          </select>

          <Badge variant="outline" className="font-mono text-[10px]">
            {filteredMatches.length} Spiele
          </Badge>
        </div>
      </div>

      {/* Matchday Groups */}
      {groupedByMatchDay.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/80 bg-card/40 px-4 py-10 text-center text-xs text-muted-foreground">
          Keine Spiele für die gewählten Filter gefunden.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByMatchDay.map((group) => (
            <section
              key={group.matchDay}
              className="rounded-2xl border border-border/70 bg-card shadow-xs overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-border/60 bg-muted/30 px-4 py-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {group.matchDay > 0
                    ? `${group.matchDay}. Spieltag`
                    : 'Weitere Spiele'}
                </h3>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {group.matches.length}{' '}
                  {group.matches.length === 1 ? 'Spiel' : 'Spiele'}
                </span>
              </div>

              <div className="divide-y divide-border/40">
                {group.matches.map((match) => {
                  const finished = hasFinalResult(match);

                  return (
                    <button
                      key={match.id}
                      type="button"
                      onClick={() => onSelectMatch(match.id)}
                      data-testid={`schedule-match-${match.id}`}
                      className="group flex w-full flex-col gap-2 px-4 py-3 text-left transition hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between cursor-pointer"
                    >
                      {/* Date & Time */}
                      <div className="flex shrink-0 items-center gap-3 text-[11px] text-muted-foreground sm:w-36 sm:flex-col sm:items-start sm:gap-0.5">
                        <span className="inline-flex items-center gap-1 font-medium text-foreground/90">
                          <Calendar className="h-3 w-3 text-primary" />
                          {formatDisplayDate(match.kickoffDate)}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                          <Clock className="h-3 w-3 opacity-70" />
                          {formatKickoffTime(match.kickoffTime)}
                        </span>
                      </div>

                      {/* Teams & Venue */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold text-foreground">
                          <span className="truncate group-hover:text-primary transition-colors">
                            {match.homeTeam.name}
                          </span>
                          <span className="text-xs font-normal text-muted-foreground">
                            vs.
                          </span>
                          <span className="truncate">
                            {match.guestTeam.name}
                          </span>
                        </div>

                        {match.venue?.name && (
                          <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                            <MapPin className="h-3 w-3 shrink-0 opacity-70" />
                            <span className="truncate">
                              {match.venue.name}
                              {match.venue.city ? ` · ${match.venue.city}` : ''}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Score Badge / Status */}
                      <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
                        {finished ? (
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 font-mono text-xs font-extrabold text-foreground">
                              {match.result}
                            </span>

                            <Badge
                              variant="outline"
                              className={`text-[10px] ${
                                match.confirmed
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {match.confirmed && (
                                <CheckCircle2 className="mr-1 h-2.5 w-2.5" />
                              )}
                              {match.confirmed ? 'Bestätigt' : 'Vorläufig'}
                            </Badge>
                          </div>
                        ) : (
                          <Badge
                            variant="secondary"
                            className="text-[10px] font-medium"
                          >
                            Angesetzt
                          </Badge>
                        )}

                        <ChevronRight className="h-4 w-4 text-muted-foreground opacity-50 transition group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
