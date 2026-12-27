import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  Edit3,
  Minus,
  RotateCcw,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  decodeSimulationPicks,
  encodeSimulationPicks,
  generatePredictionPicks,
  isMatchOpenForSimulation,
  simulateLeagueStandings,
  type Match,
  type ScheduleDifficulty,
  type SimulatedMatchPick,
  type SimulatedWinnerSide,
  type SimulationPicksMap,
  type StandingsRow,
} from '@heimspielradar/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ShareViewButton } from '@/components/ui/ShareViewButton';
import { formatDisplayDate } from '@/lib/date-utils';
import { useFollowedTeams } from '@/lib/followed-teams-storage';
import { getLeagueShareUrl } from '@/lib/share-utils';

export interface LeagueSimulatorTabProps {
  leagueId: number;
  leagueName: string;
  overallStandings: StandingsRow[];
  homeStandings: StandingsRow[];
  awayStandings: StandingsRow[];
  matches: Match[];
  onSelectTeam: (teamId: number) => void;
  onSimParamChange?: (encodedSim: string) => void;
}

const DIFFICULTY_STYLES: Record<
  ScheduleDifficulty,
  { label: string; className: string }
> = {
  easy: {
    label: 'Leicht',
    className:
      'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  medium: {
    label: 'Mittel',
    className:
      'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  hard: {
    label: 'Schwer',
    className:
      'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  },
};

function compareMatchesChronologically(a: Match, b: Match): number {
  const dateA = a.kickoffDate ?? '9999-12-31';
  const dateB = b.kickoffDate ?? '9999-12-31';

  if (dateA !== dateB) {
    return dateA.localeCompare(dateB);
  }

  return (a.kickoffTime ?? '99:99').localeCompare(b.kickoffTime ?? '99:99');
}

export function LeagueSimulatorTab({
  leagueId,
  leagueName,
  overallStandings,
  homeStandings,
  awayStandings,
  matches,
  onSelectTeam,
  onSimParamChange,
}: LeagueSimulatorTabProps) {
  const { isFollowing } = useFollowedTeams();

  const openMatches = React.useMemo(
    () =>
      matches
        .filter((m) => isMatchOpenForSimulation(m))
        .sort(compareMatchesChronologically),
    [matches]
  );

  const openMatchIdSet = React.useMemo(
    () => new Set(openMatches.map((m) => m.id)),
    [openMatches]
  );

  const [picks, setPicks] = React.useState<SimulationPicksMap>(() => {
    if (typeof window === 'undefined') {
      return {};
    }

    const rawSim = new URLSearchParams(window.location.search).get('sim');

    return decodeSimulationPicks(rawSim, openMatchIdSet);
  });

  const [expandedScoreMatchIds, setExpandedScoreMatchIds] = React.useState<
    Set<number>
  >(() => {
    const set = new Set<number>();

    for (const [idStr, pick] of Object.entries(picks)) {
      if (pick.homePts != null || pick.guestPts != null) {
        set.add(Number(idStr));
      }
    }

    return set;
  });

  const [selectedTeamFilter, setSelectedTeamFilter] = React.useState<
    number | 'all'
  >('all');

  const encodedSim = React.useMemo(() => encodeSimulationPicks(picks), [picks]);

  React.useEffect(() => {
    onSimParamChange?.(encodedSim);
  }, [encodedSim, onSimParamChange]);

  const simulation = React.useMemo(
    () =>
      simulateLeagueStandings({
        baseStandings: overallStandings,
        matches,
        picks,
      }),
    [overallStandings, matches, picks]
  );

  const filteredOpenMatches = React.useMemo(() => {
    if (selectedTeamFilter === 'all') {
      return openMatches;
    }

    return openMatches.filter(
      (m) =>
        m.homeTeam?.id === selectedTeamFilter ||
        m.guestTeam?.id === selectedTeamFilter
    );
  }, [openMatches, selectedTeamFilter]);

  const groupedByMatchDay = React.useMemo(() => {
    const groups = new Map<number, Match[]>();

    for (const match of filteredOpenMatches) {
      const day = match.matchDay ?? 0;
      const list = groups.get(day);

      if (list) {
        list.push(match);
      } else {
        groups.set(day, [match]);
      }
    }

    return [...groups.entries()].sort((a, b) => {
      const firstA = a[1][0]?.kickoffDate ?? '9999-12-31';
      const firstB = b[1][0]?.kickoffDate ?? '9999-12-31';

      if (firstA !== firstB) {
        return firstA.localeCompare(firstB);
      }

      return a[0] - b[0];
    });
  }, [filteredOpenMatches]);

  const sortedTeamOptions = React.useMemo(() => {
    return [...overallStandings].sort((a, b) => {
      const aFollow = a.teamId != null && isFollowing(a.teamId) ? 1 : 0;
      const bFollow = b.teamId != null && isFollowing(b.teamId) ? 1 : 0;

      if (bFollow !== aFollow) {
        return bFollow - aFollow;
      }

      return a.rank - b.rank;
    });
  }, [overallStandings, isFollowing]);

  const handleToggleWinner = (matchId: number, side: SimulatedWinnerSide) => {
    setPicks((prev) => {
      const current = prev[matchId];

      if (
        current &&
        current.winner === side &&
        current.homePts == null &&
        current.guestPts == null
      ) {
        const next = { ...prev };
        delete next[matchId];

        return next;
      }

      return {
        ...prev,
        [matchId]: {
          winner: side,
          homePts: null,
          guestPts: null,
        },
      };
    });
  };

  const handleScoreChange = (
    matchId: number,
    side: 'homePts' | 'guestPts',
    rawValue: string
  ) => {
    const trimmed = rawValue.trim();
    const parsed = trimmed === '' ? null : Number.parseInt(trimmed, 10);

    if (
      parsed !== null &&
      (!Number.isFinite(parsed) || parsed < 0 || parsed > 250)
    ) {
      return;
    }

    setPicks((prev) => {
      const current: SimulatedMatchPick = prev[matchId] ?? { winner: 'home' };
      const homePts = side === 'homePts' ? parsed : (current.homePts ?? null);

      const guestPts =
        side === 'guestPts' ? parsed : (current.guestPts ?? null);

      if (homePts === null && guestPts === null) {
        const next = { ...prev };
        delete next[matchId];

        return next;
      }

      let winner: SimulatedWinnerSide = current.winner;

      if (homePts !== null && guestPts !== null && homePts !== guestPts) {
        winner = homePts > guestPts ? 'home' : 'guest';
      }

      return {
        ...prev,
        [matchId]: {
          winner,
          homePts,
          guestPts,
        },
      };
    });
  };

  const handleClearMatch = (matchId: number) => {
    setPicks((prev) => {
      const next = { ...prev };
      delete next[matchId];

      return next;
    });

    setExpandedScoreMatchIds((prev) => {
      if (!prev.has(matchId)) {
        return prev;
      }

      const next = new Set(prev);
      next.delete(matchId);

      return next;
    });
  };

  const handleToggleScoreEditor = (matchId: number) => {
    setExpandedScoreMatchIds((prev) => {
      const next = new Set(prev);

      if (next.has(matchId)) {
        next.delete(matchId);
      } else {
        next.add(matchId);
      }

      return next;
    });
  };

  const handleAutoFillPredictions = () => {
    const predicted = generatePredictionPicks({
      overallStandings,
      homeStandings,
      awayStandings,
      matches,
    });

    setPicks(predicted);
  };

  const handleReset = () => {
    setPicks({});
    setExpandedScoreMatchIds(new Set());
  };

  return (
    <div className="space-y-5" data-testid="league-simulator-tab">
      {/* Control Bar */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Calculator className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-bold text-foreground sm:text-base">
                Tabellenrechner & Restprogramm
              </h2>
              <Badge
                variant="secondary"
                className="font-mono text-[11px]"
                data-testid="simulator-picked-count"
              >
                {simulation.pickedCount} / {simulation.totalOpenMatches} getippt
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Tippe offene Spiele per 1-Klick oder mit exaktem Ergebnis.
              Sortierung nach DBB-Regel (Punkte ➔ Direkter Vergleich ➔
              Korbdifferenz).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="default"
              disabled={simulation.totalOpenMatches === 0}
              onClick={handleAutoFillPredictions}
              data-testid="simulator-autofill-btn"
              className="gap-1.5 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Auto-Fill Prognose</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={simulation.pickedCount === 0}
              onClick={handleReset}
              data-testid="simulator-reset-btn"
              className="gap-1.5 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </Button>

            <ShareViewButton
              ariaLabel="Szenario teilen"
              label="Teilen"
              copiedToastMessage="Tabellenrechner-Szenario kopiert!"
              getPayload={() => {
                const url = getLeagueShareUrl(
                  leagueId,
                  'simulator',
                  encodedSim || undefined
                );

                return {
                  title: `${leagueName} – Tabellenrechner – HeimspielRadar`,
                  text: `🏀 Mein Tabellenrechner-Szenario für ${leagueName} (${simulation.pickedCount} Spiele getippt):`,
                  url,
                };
              }}
            />
          </div>
        </div>
      </section>

      {/* Live Simulated Standings Table */}
      <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Simulierte Tabelle & Restprogramm
          </h3>
          <span className="text-[11px] text-muted-foreground">
            Spanne = Best-/Worst-Case
          </span>
        </div>

        <div className="overflow-x-auto">
          <table
            className="w-full min-w-[680px] text-left text-xs"
            data-testid="simulator-standings-table"
          >
            <thead>
              <tr className="border-b border-border/60 bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2.5 pl-3 pr-1.5 font-semibold">#</th>
                <th className="px-1.5 py-2.5 text-center font-semibold">Δ</th>
                <th className="px-2 py-2.5 font-semibold">Team</th>
                <th className="px-2 py-2.5 text-center font-semibold">Sp</th>
                <th className="px-2 py-2.5 text-center font-semibold">S-N</th>
                <th className="px-2 py-2.5 text-center font-semibold">Pkt</th>
                <th className="px-2 py-2.5 text-right font-semibold">Diff</th>
                <th className="px-2 py-2.5 text-center font-semibold">
                  Spanne
                </th>
                <th className="py-2.5 pl-2 pr-3 text-right font-semibold">
                  Restprogramm (SoS)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {simulation.standings.map((row) => {
                const followed = row.teamId != null && isFollowing(row.teamId);
                const diffBadge = DIFFICULTY_STYLES[row.sos.difficulty];
                const isLocked = row.bestPossibleRank === row.worstPossibleRank;

                return (
                  <tr
                    key={row.teamId ?? row.teamDbbId}
                    data-testid={`sim-standing-row-${row.teamId ?? row.teamDbbId}`}
                    className={`transition-colors hover:bg-muted/30 ${
                      followed ? 'bg-amber-500/[0.06]' : ''
                    }`}
                  >
                    <td className="py-2.5 pl-3 pr-1.5 font-mono font-bold text-foreground">
                      {row.rank}
                    </td>

                    <td className="px-1.5 py-2.5 text-center font-mono text-[11px] font-bold">
                      {row.rankDelta > 0 ? (
                        <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                          <ArrowUp className="h-3 w-3" />
                          {row.rankDelta}
                        </span>
                      ) : row.rankDelta < 0 ? (
                        <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400">
                          <ArrowDown className="h-3 w-3" />
                          {Math.abs(row.rankDelta)}
                        </span>
                      ) : (
                        <Minus className="mx-auto h-3 w-3 text-muted-foreground/50" />
                      )}
                    </td>

                    <td className="px-2 py-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          row.teamId != null && onSelectTeam(row.teamId)
                        }
                        className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:text-primary cursor-pointer text-left"
                      >
                        {followed && (
                          <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-500" />
                        )}
                        <span className="truncate max-w-[180px] sm:max-w-[240px]">
                          {row.teamName}
                        </span>
                      </button>
                    </td>

                    <td className="px-2 py-2.5 text-center font-mono text-muted-foreground">
                      {row.games}
                    </td>

                    <td className="px-2 py-2.5 text-center font-mono font-semibold text-foreground">
                      {row.wins}-{row.losses}
                    </td>

                    <td className="px-2 py-2.5 text-center font-mono font-extrabold text-primary">
                      {row.points}
                    </td>

                    <td
                      className={`px-2 py-2.5 text-right font-mono font-semibold ${
                        row.diff > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : row.diff < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {row.diff > 0 ? `+${row.diff}` : row.diff}
                    </td>

                    <td className="px-2 py-2.5 text-center font-mono text-[11px]">
                      {isLocked ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0 font-mono text-[10px] text-emerald-700 dark:text-emerald-300"
                        >
                          #{row.bestPossibleRank} fix
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">
                          #{row.bestPossibleRank}–#{row.worstPossibleRank}
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 pl-2 pr-3 text-right">
                      {row.sos.remainingGames === 0 ? (
                        <span className="text-[11px] text-muted-foreground">
                          Saison beendet
                        </span>
                      ) : (
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {row.sos.remainingHomeGames}H /{' '}
                            {row.sos.remainingAwayGames}A
                          </span>
                          <Badge
                            variant="outline"
                            title={`Ø Gegner-Siegquote: ${row.sos.avgOpponentWinPct}% · Ø Gegner-Rang: #${row.sos.avgOpponentRank}`}
                            className={`px-1.5 py-0 text-[10px] font-semibold ${diffBadge.className}`}
                          >
                            {diffBadge.label} (Ø #{row.sos.avgOpponentRank})
                          </Badge>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Open Matches Tipping Panel */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Offene Spiele tippen ({filteredOpenMatches.length})
          </h3>

          {sortedTeamOptions.length > 0 && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="simulator-team-filter"
                className="text-xs text-muted-foreground shrink-0"
              >
                Team-Fokus:
              </label>
              <select
                id="simulator-team-filter"
                data-testid="simulator-team-filter"
                value={selectedTeamFilter === 'all' ? 'all' : String(selectedTeamFilter)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedTeamFilter(val === 'all' ? 'all' : Number(val));
                }}
                className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">Alle Teams ({openMatches.length})</option>
                {sortedTeamOptions.map((t) => {
                  const id = t.teamId ?? t.teamDbbId;

                  const starPrefix =
                    t.teamId != null && isFollowing(t.teamId) ? '⭐ ' : '';

                  return (
                    <option key={id} value={id}>
                      {starPrefix}#{t.rank} {t.teamName}
                    </option>
                  );
                })}
              </select>
            </div>
          )}
        </div>

        {groupedByMatchDay.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/70 bg-muted/20 px-4 py-8 text-center text-xs text-muted-foreground">
            Alle Saisonspiele sind bereits beendet – es gibt keine offenen
            Spiele zum Simulieren.
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByMatchDay.map(([matchDay, dayMatches]) => (
              <div key={matchDay} className="space-y-2">
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className="font-mono text-[10px] font-bold"
                  >
                    {matchDay > 0 ? `Spieltag ${matchDay}` : 'Offene Spiele'}
                  </Badge>
                  <div className="h-px flex-1 bg-border/60" />
                </div>

                <div className="space-y-2">
                  {dayMatches.map((match) => {
                    const pick = picks[match.id];
                    const homePicked = pick?.winner === 'home';
                    const guestPicked = pick?.winner === 'guest';
                    const scoreExpanded = expandedScoreMatchIds.has(match.id);
                    const homeName = match.homeTeam?.name ?? 'Heim';
                    const guestName = match.guestTeam?.name ?? 'Gast';

                    return (
                      <div
                        key={match.id}
                        data-testid={`sim-match-card-${match.id}`}
                        className={`rounded-xl border p-2.5 transition-colors ${
                          pick
                            ? 'border-primary/40 bg-primary/[0.03]'
                            : 'border-border/60 bg-background/60'
                        }`}
                      >
                        <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                          <span className="font-mono">
                            {match.kickoffDate
                              ? formatDisplayDate(match.kickoffDate)
                              : 'Termin offen'}
                            {match.kickoffTime && match.kickoffTime !== '00:00'
                              ? ` · ${match.kickoffTime} Uhr`
                              : ''}
                          </span>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleToggleScoreEditor(match.id)}
                              data-testid={`sim-score-toggle-${match.id}`}
                              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                              title="Exaktes Ergebnis eingeben"
                            >
                              <Edit3 className="h-3 w-3" />
                              <span>
                                {pick?.homePts != null && pick?.guestPts != null
                                  ? `${pick.homePts}:${pick.guestPts}`
                                  : 'Ergebnis'}
                              </span>
                            </button>

                            {pick && (
                              <button
                                type="button"
                                onClick={() => handleClearMatch(match.id)}
                                aria-label="Tipp löschen"
                                className="inline-flex h-5 w-5 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleWinner(match.id, 'home')}
                            data-testid={`sim-pick-home-${match.id}`}
                            aria-pressed={homePicked}
                            className={`rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                              homePicked
                                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 shadow-xs'
                                : 'border-border/60 bg-card text-foreground hover:border-primary/40 hover:bg-muted/40'
                            }`}
                          >
                            <div className="truncate">{homeName}</div>
                            <div className="text-[10px] font-normal text-muted-foreground">
                              {homePicked ? '✓ Heimsieg' : 'Heim'}
                            </div>
                          </button>

                          <span className="font-mono text-[10px] font-bold uppercase text-muted-foreground">
                            vs
                          </span>

                          <button
                            type="button"
                            onClick={() => handleToggleWinner(match.id, 'guest')}
                            data-testid={`sim-pick-guest-${match.id}`}
                            aria-pressed={guestPicked}
                            className={`rounded-lg border px-2.5 py-2 text-right text-xs font-semibold transition cursor-pointer ${
                              guestPicked
                                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 shadow-xs'
                                : 'border-border/60 bg-card text-foreground hover:border-primary/40 hover:bg-muted/40'
                            }`}
                          >
                            <div className="truncate">{guestName}</div>
                            <div className="text-[10px] font-normal text-muted-foreground">
                              {guestPicked ? '✓ Auswärtssieg' : 'Gast'}
                            </div>
                          </button>
                        </div>

                        {scoreExpanded && (
                          <div className="mt-2.5 flex items-center justify-center gap-2 border-t border-border/50 pt-2">
                            <span className="text-[11px] text-muted-foreground">
                              Exakter Tipp:
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={250}
                              inputMode="numeric"
                              placeholder="Heim"
                              aria-label={`Punkte ${homeName}`}
                              data-testid={`sim-score-home-${match.id}`}
                              value={pick?.homePts ?? ''}
                              onChange={(e) =>
                                handleScoreChange(
                                  match.id,
                                  'homePts',
                                  e.target.value
                                )
                              }
                              className="h-7 w-16 rounded-md border border-border bg-background px-2 text-center font-mono text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                            />
                            <span className="font-mono font-bold text-muted-foreground">
                              :
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={250}
                              inputMode="numeric"
                              placeholder="Gast"
                              aria-label={`Punkte ${guestName}`}
                              data-testid={`sim-score-guest-${match.id}`}
                              value={pick?.guestPts ?? ''}
                              onChange={(e) =>
                                handleScoreChange(
                                  match.id,
                                  'guestPts',
                                  e.target.value
                                )
                              }
                              className="h-7 w-16 rounded-md border border-border bg-background px-2 text-center font-mono text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
