import * as React from 'react';
import { ChevronRight, Star } from 'lucide-react';
import type { StandingsRow } from '@heimspielradar/shared-types';
import { useFollowedTeams } from '@/lib/followed-teams-storage';
import { getTeamColor } from './chart-theme';

type StandingsScope = 'overall' | 'home' | 'away';

export interface LeagueStandingsTableProps {
  overall: StandingsRow[];
  home: StandingsRow[];
  away: StandingsRow[];
  onSelectTeam: (teamId: number) => void;
}

export function LeagueStandingsTable({
  overall,
  home,
  away,
  onSelectTeam,
}: LeagueStandingsTableProps) {
  const [scope, setScope] = React.useState<StandingsScope>('overall');
  const { isFollowing } = useFollowedTeams();

  // Map each team to a stable color based on overall rank order
  const colorByTeamKey = React.useMemo(() => {
    const map = new Map<string, string>();

    for (let i = 0; i < overall.length; i++) {
      const r = overall[i];
      const key = String(r.teamId ?? r.teamDbbId);
      map.set(key, getTeamColor(i));
    }

    return map;
  }, [overall]);

  const rows =
    scope === 'home' ? home : scope === 'away' ? away : overall;

  const totalTeams = rows.length;
  const showRelegation = scope === 'overall' && totalTeams >= 6;
  const relegationStart = Math.max(3, totalTeams - 1);

  return (
    <section
      className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs"
      data-testid="league-standings-table"
    >
      {/* Header + Scope Toggle */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-foreground">Ligatabelle</h2>
          <p className="text-[11px] text-muted-foreground">
            {scope === 'overall'
              ? 'Gesamttabelle · Klick auf Team öffnet Team-Details & Stats'
              : scope === 'home'
                ? 'Heimtabelle (nur Heimspiele)'
                : 'Auswärtstabelle (nur Auswärtsspiele)'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Tabellenansicht"
          className="flex items-center rounded-lg border border-border/70 bg-muted/50 p-0.5 text-[11px]"
        >
          {(
            [
              { key: 'overall', label: 'Gesamt' },
              { key: 'home', label: 'Heim' },
              { key: 'away', label: 'Auswärts' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setScope(item.key)}
              data-testid={`standings-scope-${item.key}`}
              aria-pressed={scope === item.key}
              className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                scope === item.key
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted-foreground">
          Noch keine Tabellendaten für diese Liga vorhanden.
        </div>
      ) : (
        <div className="overflow-x-auto -mx-1 px-1">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="w-8 py-2 pl-1 pr-2 text-center">#</th>
                <th className="py-2 pr-2">Team</th>
                <th className="px-1.5 py-2 text-right">Sp</th>
                <th className="px-1.5 py-2 text-right">S</th>
                <th className="px-1.5 py-2 text-right">N</th>
                <th className="px-1.5 py-2 text-right">Pkt</th>
                <th className="hidden px-2 py-2 text-right sm:table-cell">Körbe</th>
                <th className="px-1.5 py-2 text-right">Diff</th>
                <th className="hidden py-2 pl-3 pr-1 text-right md:table-cell">
                  Form
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-border/40">
              {rows.map((row, idx) => {
                const displayRank = row.rank > 0 ? row.rank : idx + 1;
                const isPromo = scope === 'overall' && displayRank <= 2;

                const isRelegation =
                  showRelegation && displayRank >= relegationStart;

                const isClickable = row.teamId != null;
                const isTeamFollowed = row.teamId != null && isFollowing(row.teamId);
                const teamKey = String(row.teamId ?? row.teamDbbId);

                const teamColor =
                  colorByTeamKey.get(teamKey) ?? getTeamColor(idx);

                const handleRowClick = () => {
                  if (row.teamId != null) {
                    onSelectTeam(row.teamId);
                  }
                };

                return (
                  <tr
                    key={`${scope}-${teamKey}`}
                    onClick={handleRowClick}
                    data-testid={`standings-row-${teamKey}`}
                    className={`group transition-colors ${
                      isClickable
                        ? 'cursor-pointer hover:bg-muted/50'
                        : ''
                    }`}
                  >
                    {/* Rank + Promo/Relegation left indicator bar */}
                    <td className="relative py-2.5 pl-1 pr-2 text-center font-mono text-[11px] font-bold">
                      {isPromo && (
                        <span
                          className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-emerald-500"
                          title="Aufstiegsplatz / Spitzengruppe"
                        />
                      )}

                      {isRelegation && (
                        <span
                          className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-rose-500"
                          title="Abstiegszone"
                        />
                      )}

                      <span
                        className={
                          isPromo
                            ? 'text-emerald-500'
                            : isRelegation
                              ? 'text-rose-500'
                              : 'text-muted-foreground'
                        }
                      >
                        {displayRank}
                      </span>
                    </td>

                    {/* Team Name */}
                    <td className="py-2.5 pr-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: teamColor }}
                        />

                        {isTeamFollowed && (
                          <Star
                            className="h-3 w-3 shrink-0 fill-amber-400 text-amber-500"
                            data-testid={`standings-followed-star-${row.teamId}`}
                            aria-label="Gefolgtes Team"
                          />
                        )}

                        {isClickable ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRowClick();
                            }}
                            className="truncate text-left font-semibold text-foreground transition-colors group-hover:text-primary cursor-pointer"
                          >
                            <span className="sm:hidden">
                              {row.shortName || row.teamName}
                            </span>
                            <span className="hidden sm:inline">
                              {row.teamName}
                            </span>
                          </button>
                        ) : (
                          <span className="truncate font-semibold text-foreground">
                            <span className="sm:hidden">
                              {row.shortName || row.teamName}
                            </span>
                            <span className="hidden sm:inline">
                              {row.teamName}
                            </span>
                          </span>
                        )}

                        {row.isWithdrawn && (
                          <span
                            title="Mannschaft hat aus dem Wettbewerb zurückgezogen (DBB Verzicht)"
                            className="shrink-0 rounded-md border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-rose-700 dark:text-rose-300"
                          >
                            Zurückgezogen
                          </span>
                        )}

                        {isClickable && (
                          <ChevronRight className="hidden h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 sm:inline-block" />
                        )}
                      </div>
                    </td>

                    <td className="px-1.5 py-2.5 text-right font-mono text-[11px] text-muted-foreground">
                      {row.games}
                    </td>

                    <td className="px-1.5 py-2.5 text-right font-mono text-[11px] text-foreground">
                      {row.wins}
                    </td>

                    <td className="px-1.5 py-2.5 text-right font-mono text-[11px] text-muted-foreground">
                      {row.losses}
                    </td>

                    <td className="px-1.5 py-2.5 text-right font-mono text-xs font-extrabold text-foreground">
                      {row.points}
                    </td>

                    <td className="hidden px-2 py-2.5 text-right font-mono text-[11px] text-muted-foreground sm:table-cell">
                      {row.pointsFor}:{row.pointsAgainst}
                    </td>

                    <td
                      className={`px-1.5 py-2.5 text-right font-mono text-[11px] font-semibold ${
                        row.diff > 0
                          ? 'text-emerald-500'
                          : row.diff < 0
                            ? 'text-rose-500'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {row.diff > 0 ? `+${row.diff}` : row.diff}
                    </td>

                    <td className="hidden py-2.5 pl-3 pr-1 md:table-cell">
                      <div className="flex items-center justify-end gap-1">
                        {row.form.slice(-5).map((f, formIdx) => (
                          <span
                            key={`${teamKey}-f-${formIdx}`}
                            className={`inline-flex h-4.5 w-4.5 items-center justify-center rounded text-[9px] font-bold ${
                              f === 'W'
                                ? 'bg-emerald-500/20 text-emerald-500'
                                : 'bg-rose-500/20 text-rose-500'
                            }`}
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Legend Footer */}
      {scope === 'overall' && rows.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-2 text-[10px] text-muted-foreground">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-1 rounded-full bg-emerald-500" />
              Spitzengruppe (1–2)
            </span>

            {showRelegation && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-1 rounded-full bg-rose-500" />
                Abstiegszone ({relegationStart}–{totalTeams})
              </span>
            )}
          </div>

          <span className="font-mono">2 Pkt / Sieg</span>
        </div>
      )}
    </section>
  );
}
