import * as React from 'react';
import { ArrowRightLeft, BarChart3, Grid3X3 } from 'lucide-react';
import type {
  CrossTableCell,
  Match,
  StandingsRow,
  TeamShootingStats,
} from '@heimspielradar/shared-types';
import { Badge } from '@/components/ui/badge';
import { formatDisplayDate } from '@/lib/date-utils';

export interface LeagueTeamStatsH2HTabProps {
  overallStandings: StandingsRow[];
  teamStats: TeamShootingStats[];
  hasFullScouting: boolean;
  matches: Match[];
  crossTable: Record<string, Record<string, CrossTableCell[]>>;
  onSelectTeam: (teamId: number) => void;
  onSelectMatch: (matchId: number) => void;
}

interface StatComparisonItem {
  label: string;
  valA: number;
  valB: number;
  displayA: string;
  displayB: string;
  lowerIsBetter?: boolean;
}

function getTeamIdentifier(row: StandingsRow): number {
  return row.teamId ?? row.teamDbbId;
}

export function LeagueTeamStatsH2HTab({
  overallStandings,
  teamStats,
  hasFullScouting,
  matches,
  crossTable,
  onSelectTeam,
  onSelectMatch,
}: LeagueTeamStatsH2HTabProps) {
  const defaultTeamAId =
    overallStandings[0] ? String(getTeamIdentifier(overallStandings[0])) : '';

  const defaultTeamBId =
    overallStandings[1]
      ? String(getTeamIdentifier(overallStandings[1]))
      : defaultTeamAId;

  const [teamAId, setTeamAId] = React.useState<string>(defaultTeamAId);
  const [teamBId, setTeamBId] = React.useState<string>(defaultTeamBId);

  React.useEffect(() => {
    if (!teamAId && defaultTeamAId) {
      setTeamAId(defaultTeamAId);
    }

    if (!teamBId && defaultTeamBId) {
      setTeamBId(defaultTeamBId);
    }
  }, [defaultTeamAId, defaultTeamBId, teamAId, teamBId]);

  const statsByKey = React.useMemo(() => {
    const map = new Map<string, TeamShootingStats>();

    for (const s of teamStats) {
      map.set(String(s.teamId ?? s.teamDbbId), s);
    }

    return map;
  }, [teamStats]);

  const standingA = React.useMemo(
    () =>
      overallStandings.find((r) => String(getTeamIdentifier(r)) === teamAId) ??
      overallStandings[0] ??
      null,
    [overallStandings, teamAId],
  );

  const standingB = React.useMemo(
    () =>
      overallStandings.find((r) => String(getTeamIdentifier(r)) === teamBId) ??
      overallStandings[1] ??
      overallStandings[0] ??
      null,
    [overallStandings, teamBId],
  );

  const statsA = standingA
    ? statsByKey.get(String(getTeamIdentifier(standingA))) ?? null
    : null;

  const statsB = standingB
    ? statsByKey.get(String(getTeamIdentifier(standingB))) ?? null
    : null;

  const h2hMeetings = React.useMemo(() => {
    if (!standingA || !standingB) {
      return [];
    }

    const idA = standingA.teamId;
    const dbbA = standingA.teamDbbId;
    const idB = standingB.teamId;
    const dbbB = standingB.teamDbbId;

    const list: Match[] = [];

    for (const m of matches) {
      const homeIsA =
        (idA != null && m.homeTeam.id === idA) || m.homeTeam.dbbId === dbbA;

      const guestIsB =
        (idB != null && m.guestTeam.id === idB) || m.guestTeam.dbbId === dbbB;

      const homeIsB =
        (idB != null && m.homeTeam.id === idB) || m.homeTeam.dbbId === dbbB;

      const guestIsA =
        (idA != null && m.guestTeam.id === idA) || m.guestTeam.dbbId === dbbA;

      if ((homeIsA && guestIsB) || (homeIsB && guestIsA)) {
        list.push(m);
      }
    }

    return list;
  }, [matches, standingA, standingB]);

  const comparisonRows = React.useMemo<StatComparisonItem[]>(() => {
    if (!standingA || !standingB) {
      return [];
    }

    const diffPgA =
      standingA.games > 0 ? standingA.diff / standingA.games : 0;

    const diffPgB =
      standingB.games > 0 ? standingB.diff / standingB.games : 0;

    const rows: StatComparisonItem[] = [
      {
        label: 'Offense (PPG)',
        valA: standingA.ppg,
        valB: standingB.ppg,
        displayA: standingA.ppg.toFixed(1),
        displayB: standingB.ppg.toFixed(1),
      },
      {
        label: 'Defense (OPPG)',
        valA: standingA.oppg,
        valB: standingB.oppg,
        displayA: standingA.oppg.toFixed(1),
        displayB: standingB.oppg.toFixed(1),
        lowerIsBetter: true,
      },
      {
        label: 'Ø Punktedifferenz',
        valA: diffPgA,
        valB: diffPgB,
        displayA: `${diffPgA > 0 ? '+' : ''}${diffPgA.toFixed(1)}`,
        displayB: `${diffPgB > 0 ? '+' : ''}${diffPgB.toFixed(1)}`,
      },
    ];

    if (statsA && statsB) {
      const threeA = statsA.games > 0 ? statsA.threeMade / statsA.games : 0;
      const threeB = statsB.games > 0 ? statsB.threeMade / statsB.games : 0;

      rows.push(
        {
          label: '3er / Spiel',
          valA: threeA,
          valB: threeB,
          displayA: threeA.toFixed(1),
          displayB: threeB.toFixed(1),
        },
        {
          label: 'Freiwurf-Quote',
          valA: statsA.ftPct,
          valB: statsB.ftPct,
          displayA: `${statsA.ftPct.toFixed(1)}%`,
          displayB: `${statsB.ftPct.toFixed(1)}%`,
        },
        {
          label: 'Fouls / Spiel',
          valA: statsA.foulsPg,
          valB: statsB.foulsPg,
          displayA: statsA.foulsPg.toFixed(1),
          displayB: statsB.foulsPg.toFixed(1),
          lowerIsBetter: true,
        },
      );
    }

    return rows;
  }, [standingA, standingB, statsA, statsB]);

  return (
    <div className="space-y-6" data-testid="league-stats-h2h-tab">
      {/* 1. Interactive H2H Comparison */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="h-4 w-4 text-primary" />
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Interaktiver Head-to-Head Vergleich
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Direkte Saisonduelle und Kennzahlen im direkten Vergleich
              </p>
            </div>
          </div>
        </div>

        {overallStandings.length < 2 ? (
          <p className="py-4 text-xs text-muted-foreground">
            Für den H2H-Vergleich werden mindestens zwei Teams benötigt.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
              <select
                value={teamAId}
                onChange={(e) => setTeamAId(e.target.value)}
                aria-label="Team A auswählen"
                data-testid="h2h-select-a"
                className="h-9 w-full rounded-lg border border-emerald-500/40 bg-background px-2.5 text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                {overallStandings.map((r) => (
                  <option
                    key={`a-${getTeamIdentifier(r)}`}
                    value={String(getTeamIdentifier(r))}
                  >
                    #{r.rank} {r.teamName}
                  </option>
                ))}
              </select>

              <span className="text-center font-mono text-[11px] font-bold uppercase text-muted-foreground">
                vs.
              </span>

              <select
                value={teamBId}
                onChange={(e) => setTeamBId(e.target.value)}
                aria-label="Team B auswählen"
                data-testid="h2h-select-b"
                className="h-9 w-full rounded-lg border border-orange-500/40 bg-background px-2.5 text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                {overallStandings.map((r) => (
                  <option
                    key={`b-${getTeamIdentifier(r)}`}
                    value={String(getTeamIdentifier(r))}
                  >
                    #{r.rank} {r.teamName}
                  </option>
                ))}
              </select>
            </div>

            {/* Season Meetings */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Saisonduelle ({h2hMeetings.length})
              </div>

              {h2hMeetings.length === 0 ? (
                <div className="rounded-xl border border-border/50 bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
                  Keine direkten Begegnungen in den geladenen Spielplandaten gefunden.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {h2hMeetings.map((m) => (
                    <button
                      key={`h2h-m-${m.id}`}
                      type="button"
                      onClick={() => onSelectMatch(m.id)}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/70 px-3 py-2 text-left text-xs transition hover:border-primary/40 hover:bg-muted/40 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-foreground">
                          {m.homeTeam.shortName ?? m.homeTeam.name} vs.{' '}
                          {m.guestTeam.shortName ?? m.guestTeam.name}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          ST {m.matchDay} · {formatDisplayDate(m.kickoffDate)}
                        </div>
                      </div>

                      <Badge
                        variant={m.result ? 'default' : 'outline'}
                        className="shrink-0 font-mono text-[11px]"
                      >
                        {m.result || 'Offen'}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Side-by-Side Stat Comparison Bars */}
            {standingA && standingB && (
              <div className="space-y-2.5 pt-1">
                {comparisonRows.map((row) => {
                  const absMax = Math.max(
                    Math.abs(row.valA),
                    Math.abs(row.valB),
                    1,
                  );

                  const pctA = Math.min(
                    100,
                    Math.max(8, (Math.abs(row.valA) / absMax) * 100),
                  );

                  const pctB = Math.min(
                    100,
                    Math.max(8, (Math.abs(row.valB) / absMax) * 100),
                  );

                  const aLeads = row.lowerIsBetter
                    ? row.valA < row.valB
                    : row.valA > row.valB;

                  const bLeads = row.lowerIsBetter
                    ? row.valB < row.valA
                    : row.valB > row.valA;

                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
                        <span
                          className={`font-mono font-bold ${
                            aLeads ? 'text-emerald-500' : 'text-foreground'
                          }`}
                        >
                          {row.displayA}
                        </span>
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {row.label}
                        </span>
                        <span
                          className={`text-right font-mono font-bold ${
                            bLeads ? 'text-orange-500' : 'text-foreground'
                          }`}
                        >
                          {row.displayB}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="flex justify-end overflow-hidden rounded-l-full bg-muted/60 h-2">
                          <div
                            className="h-full rounded-l-full bg-emerald-500 transition-all"
                            style={{ width: `${pctA}%` }}
                          />
                        </div>

                        <div className="flex justify-start overflow-hidden rounded-r-full bg-muted/60 h-2">
                          <div
                            className="h-full rounded-r-full bg-orange-500 transition-all"
                            style={{ width: `${pctB}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>

      {/* 2. Team Shooting Stats Table */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-primary" />
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Team-Wurfstatistiken
              </h2>
              <p className="text-[11px] text-muted-foreground">
                {hasFullScouting
                  ? 'Vollständige Boxscore-Werte inkl. Rebounds, Assists & Steals'
                  : 'Ausgewertete Wurf-, Freiwurf- und Foulstatistiken pro Team'}
              </p>
            </div>
          </div>

          {hasFullScouting && (
            <Badge
              variant="outline"
              className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-600 dark:text-emerald-400"
            >
              Full Scouting aktiv
            </Badge>
          )}
        </div>

        {teamStats.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            Für diese Liga liegen noch keine digitalen Boxscore-Wurfstatistiken vor.
          </div>
        ) : (
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border/70 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 pr-3">Team</th>
                  <th className="px-1.5 py-2 text-right">Sp</th>
                  <th className="px-1.5 py-2 text-right">2er</th>
                  <th className="px-1.5 py-2 text-right">3er</th>
                  <th className="px-1.5 py-2 text-right">FW (T/V)</th>
                  <th className="px-1.5 py-2 text-right">FW%</th>
                  <th className="px-1.5 py-2 text-right">Fouls/Sp</th>
                  <th className="px-1.5 py-2 text-right">EFF/Sp</th>
                  {hasFullScouting && (
                    <>
                      <th className="px-1.5 py-2 text-right">REB</th>
                      <th className="px-1.5 py-2 text-right">AST</th>
                      <th className="px-1.5 py-2 text-right">STL</th>
                    </>
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-border/40">
                {teamStats.map((stat) => {
                  const key = String(stat.teamId ?? stat.teamDbbId);

                  return (
                    <tr
                      key={`shoot-${key}`}
                      className="transition-colors hover:bg-muted/40"
                    >
                      <td className="py-2 pr-3 font-semibold text-foreground">
                        {stat.teamId != null ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (stat.teamId != null) {
                                onSelectTeam(stat.teamId);
                              }
                            }}
                            className="text-left hover:text-primary transition-colors cursor-pointer"
                          >
                            {stat.teamName}
                          </button>
                        ) : (
                          stat.teamName
                        )}
                      </td>

                      <td className="px-1.5 py-2 text-right font-mono text-[11px] text-muted-foreground">
                        {stat.games}
                      </td>
                      <td className="px-1.5 py-2 text-right font-mono text-[11px]">
                        {stat.twoMade}
                      </td>
                      <td className="px-1.5 py-2 text-right font-mono text-[11px] font-semibold text-orange-500">
                        {stat.threeMade}
                      </td>
                      <td className="px-1.5 py-2 text-right font-mono text-[11px] text-muted-foreground">
                        {stat.ftMade}/{stat.ftAtt}
                      </td>
                      <td className="px-1.5 py-2 text-right font-mono text-[11px] font-semibold text-emerald-500">
                        {stat.ftPct.toFixed(1)}%
                      </td>
                      <td className="px-1.5 py-2 text-right font-mono text-[11px] text-muted-foreground">
                        {stat.foulsPg.toFixed(1)}
                      </td>
                      <td className="px-1.5 py-2 text-right font-mono text-[11px] font-bold text-foreground">
                        {stat.effPg.toFixed(1)}
                      </td>

                      {hasFullScouting && (
                        <>
                          <td className="px-1.5 py-2 text-right font-mono text-[11px]">
                            {stat.rpg != null ? stat.rpg.toFixed(1) : '–'}
                          </td>
                          <td className="px-1.5 py-2 text-right font-mono text-[11px]">
                            {stat.apg != null ? stat.apg.toFixed(1) : '–'}
                          </td>
                          <td className="px-1.5 py-2 text-right font-mono text-[11px]">
                            {stat.spg != null ? stat.spg.toFixed(1) : '–'}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3. Kreuztabelle (Team x Team Result Matrix) */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
        <div className="mb-3 flex items-center gap-2">
          <Grid3X3 className="h-4 w-4 text-primary" />
          <div>
            <h2 className="text-sm font-bold text-foreground">Kreuztabelle</h2>
            <p className="text-[11px] text-muted-foreground">
              Zeile = Heimteam · Spalte = Gastteam · Klick auf Ergebnis öffnet Spieldetails
            </p>
          </div>
        </div>

        {overallStandings.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            Keine Kreuztabellen-Daten vorhanden.
          </div>
        ) : (
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="w-full border-collapse text-center text-[11px]">
              <thead>
                <tr className="border-b border-border/70 font-mono text-[10px] text-muted-foreground">
                  <th className="sticky left-0 z-10 bg-card py-2 pl-1 pr-3 text-left">
                    Heim \ Gast
                  </th>
                  {overallStandings.map((col) => (
                    <th
                      key={`col-${getTeamIdentifier(col)}`}
                      className="min-w-[58px] px-1.5 py-2 font-semibold"
                      title={col.teamName}
                    >
                      {col.shortName || col.teamName.slice(0, 5)}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-border/40">
                {overallStandings.map((row) => {
                  const rowId = String(getTeamIdentifier(row));
                  const rowDbb = String(row.teamDbbId);

                  return (
                    <tr key={`row-${rowId}`} className="hover:bg-muted/20">
                      <td
                        className="sticky left-0 z-10 max-w-[140px] truncate bg-card py-2 pl-1 pr-3 text-left font-semibold text-foreground"
                        title={row.teamName}
                      >
                        {row.shortName || row.teamName}
                      </td>

                      {overallStandings.map((col) => {
                        const colId = String(getTeamIdentifier(col));
                        const colDbb = String(col.teamDbbId);

                        if (rowId === colId) {
                          return (
                            <td
                              key={`cell-${rowId}-${colId}`}
                              className="bg-muted/35 px-1.5 py-2 font-mono text-muted-foreground/50"
                            >
                              —
                            </td>
                          );
                        }

                        const cells =
                          crossTable[rowId]?.[colId] ??
                          crossTable[rowDbb]?.[colDbb] ??
                          [];

                        const primaryCell = cells[0];

                        if (!primaryCell) {
                          return (
                            <td
                              key={`cell-${rowId}-${colId}`}
                              className="px-1.5 py-2 font-mono text-muted-foreground/40"
                            >
                              ·
                            </td>
                          );
                        }

                        const homeWin =
                          primaryCell.homePts != null &&
                          primaryCell.guestPts != null &&
                          primaryCell.homePts > primaryCell.guestPts;

                        const guestWin =
                          primaryCell.homePts != null &&
                          primaryCell.guestPts != null &&
                          primaryCell.guestPts > primaryCell.homePts;

                        const cellTitle = `${row.teamName} vs. ${col.teamName}${
                          primaryCell.kickoffDate
                            ? ` (${formatDisplayDate(primaryCell.kickoffDate)})`
                            : ''
                        }${primaryCell.result ? ` — ${primaryCell.result}` : ' — Noch offen'}`;

                        return (
                          <td
                            key={`cell-${rowId}-${colId}`}
                            className="px-1 py-1.5"
                          >
                            <button
                              type="button"
                              title={cellTitle}
                              onClick={() => onSelectMatch(primaryCell.matchId)}
                              className={`w-full rounded px-1.5 py-1 font-mono text-[10px] font-semibold transition cursor-pointer ${
                                primaryCell.result
                                  ? homeWin
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25'
                                    : guestWin
                                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25'
                                      : 'bg-muted text-foreground hover:bg-muted/80'
                                  : 'bg-muted/30 text-muted-foreground hover:bg-muted/60'
                              }`}
                            >
                              {primaryCell.result || 'Offen'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
