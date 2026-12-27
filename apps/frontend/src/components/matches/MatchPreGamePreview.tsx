import {
  ChevronRight,
  Flame,
  History,
  Loader2,
  Sparkles,
  Trophy,
} from 'lucide-react';
import {
  computeMatchPrediction,
  type FormResult,
  type Match,
  type MatchStatsResponse,
  type MatchTeamPreviewInfo,
} from '@heimspielradar/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDisplayDate } from '@/lib/date-utils';

export interface MatchPreGamePreviewProps {
  match: Match;
  stats: MatchStatsResponse | null;
  isLoading: boolean;
  isFallback?: boolean;
  onNavigate: (path: string) => void;
}

function FormBadges({ form }: { form: FormResult[] }) {
  if (form.length === 0) {
    return (
      <span className="text-[11px] text-muted-foreground">Noch keine Spiele</span>
    );
  }

  return (
    <div className="flex items-center gap-1">
      {form.slice(-5).map((res, idx) => (
        <span
          key={`${res}-${idx}`}
          className={`inline-flex h-5 w-5 items-center justify-center rounded-md font-mono text-[10px] font-bold ${
            res === 'W'
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35'
              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35'
          }`}
        >
          {res}
        </span>
      ))}
    </div>
  );
}

interface TeamHeaderColumnProps {
  team: MatchTeamPreviewInfo;
  leagueId: number;
  roleLabel: string;
  align: 'left' | 'right';
  accentClass: string;
  onNavigate: (path: string) => void;
}

function TeamHeaderColumn({
  team,
  leagueId,
  roleLabel,
  align,
  accentClass,
  onNavigate,
}: TeamHeaderColumnProps) {
  const isRight = align === 'right';

  return (
    <div
      className={`flex flex-col gap-2 ${
        isRight ? 'items-end text-right' : 'items-start text-left'
      }`}
    >
      <div className="flex items-center gap-1.5">
        <Badge
          variant="outline"
          className={`font-mono text-[10px] font-bold ${accentClass}`}
        >
          {team.rank != null ? `#${team.rank}` : '–'}
        </Badge>
        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {roleLabel}
        </span>
      </div>

      <button
        type="button"
        onClick={() => onNavigate(`/leagues/${leagueId}/teams/${team.teamId}`)}
        className={`group inline-flex items-center gap-1 text-sm sm:text-base font-extrabold text-foreground transition-colors hover:text-primary cursor-pointer ${
          isRight ? 'flex-row-reverse' : ''
        }`}
      >
        <span className="leading-tight">{team.teamName}</span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-60 transition group-hover:text-primary group-hover:opacity-100" />
      </button>

      <div className="font-mono text-xs text-muted-foreground">
        <span className="font-bold text-foreground">
          {team.wins}-{team.losses}
        </span>{' '}
        · {team.games} Sp.
      </div>

      <FormBadges form={team.form} />
    </div>
  );
}

export function MatchPreGamePreview({
  match,
  stats,
  isLoading,
  isFallback = false,
  onNavigate,
}: MatchPreGamePreviewProps) {
  const leagueId = stats?.leagueId ?? match.leagueId;

  if (isLoading) {
    return (
      <section
        data-testid="match-pregame-preview"
        className="w-full rounded-2xl border border-border/70 bg-card p-6 shadow-xs"
      >
        <div className="flex flex-col items-center justify-center gap-2.5 py-10 text-xs text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <span>Lade Spielvorschau &amp; Formvergleich...</span>
        </div>
      </section>
    );
  }

  const preview = stats?.preGamePreview ?? null;

  if (!preview) {
    return (
      <section
        data-testid="match-pregame-preview"
        className="w-full rounded-2xl border border-border/70 bg-card p-5 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-foreground">
              Spielvorschau &amp; Tabelle
            </h2>
            <p className="text-xs text-muted-foreground">
              Alle aktuellen Tabellenplätze, Team-Statistiken und den Spielplan
              findest du im Liga-Dashboard.
            </p>
          </div>

          <Button
            type="button"
            size="sm"
            data-testid="open-league-table-btn"
            onClick={() => onNavigate(`/leagues/${leagueId}`)}
            className="gap-1.5"
          >
            <Trophy className="h-3.5 w-3.5" />
            <span>Liga &amp; Tabelle öffnen</span>
          </Button>
        </div>
      </section>
    );
  }

  const { home, guest, h2hMeetings } = preview;

  const prediction =
    preview.prediction ??
    computeMatchPrediction({
      home,
      guest,
      h2hMeetings,
    });

  const favoriteTeamName =
    prediction.favorite === 'home'
      ? home.shortName || home.teamName
      : prediction.favorite === 'guest'
        ? guest.shortName || guest.teamName
        : null;

  const favoriteBadgeLabel =
    prediction.favorite === 'even'
      ? 'Ausgeglichenes Duell'
      : `Favorit: ${favoriteTeamName} (${prediction.favorite === 'home' ? prediction.homeWinPct : prediction.guestWinPct}%)`;

  const favoriteBadgeClass =
    prediction.favorite === 'home'
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : prediction.favorite === 'guest'
        ? 'border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300'
        : 'border-border bg-muted/40 text-muted-foreground';

  const kpiRows = [
    {
      key: 'winRate',
      label: 'Siegquote Saison',
      homeDisplay: `${home.winRatePct.toFixed(0)}%`,
      guestDisplay: `${guest.winRatePct.toFixed(0)}%`,
      homeBetter: home.winRatePct >= guest.winRatePct,
      guestBetter: guest.winRatePct >= home.winRatePct,
    },
    {
      key: 'ppg',
      label: 'Punkte / Spiel (PPG)',
      homeDisplay: home.ppg.toFixed(1),
      guestDisplay: guest.ppg.toFixed(1),
      homeBetter: home.ppg >= guest.ppg,
      guestBetter: guest.ppg >= home.ppg,
    },
    {
      key: 'oppg',
      label: 'Gegenpunkte / Spiel (OPPG)',
      homeDisplay: home.oppg.toFixed(1),
      guestDisplay: guest.oppg.toFixed(1),
      homeBetter: home.oppg <= guest.oppg,
      guestBetter: guest.oppg <= home.oppg,
    },
    {
      key: 'diff',
      label: 'Korbdifferenz (Diff)',
      homeDisplay: home.diff > 0 ? `+${home.diff}` : String(home.diff),
      guestDisplay: guest.diff > 0 ? `+${guest.diff}` : String(guest.diff),
      homeBetter: home.diff >= guest.diff,
      guestBetter: guest.diff >= home.diff,
    },
  ];

  return (
    <section
      data-testid="match-pregame-preview"
      className="w-full space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-primary" />
          <h2 className="text-base font-extrabold tracking-tight text-foreground">
            Pre-Game Formvergleich
          </h2>
        </div>

        <Badge variant="outline" className="font-mono text-[10px]">
          Saison-Check
        </Badge>
      </div>

      {isFallback && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-[11px] text-amber-800 dark:text-amber-300">
          Offline- / Demo-Ansicht aktiv – es werden Beispiel-Formwerte für diese
          Partie angezeigt.
        </div>
      )}

      {/* Main Sports-App Preview Card */}
      <div className="rounded-2xl border border-border/70 bg-card p-4 sm:p-5 shadow-xs space-y-5">
        {/* Teams Form & Rank Header */}
        <div className="grid grid-cols-2 gap-4">
          <TeamHeaderColumn
            team={home}
            leagueId={leagueId}
            roleLabel="Heim"
            align="left"
            accentClass="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            onNavigate={onNavigate}
          />

          <TeamHeaderColumn
            team={guest}
            leagueId={leagueId}
            roleLabel="Gast"
            align="right"
            accentClass="border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300"
            onNavigate={onNavigate}
          />
        </div>

        {/* Favorite Prediction & Reasoning */}
        <div
          data-testid="match-prediction"
          className="space-y-3 border-t border-border/50 pt-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span>Siegeschance (Prognose)</span>
            </span>

            <Badge
              variant="outline"
              data-testid="match-favorite-badge"
              className={`font-mono text-[10px] font-bold ${favoriteBadgeClass}`}
            >
              {favoriteBadgeLabel}
            </Badge>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                {prediction.homeWinPct}%
              </span>
              <span className="font-mono text-sm font-extrabold text-orange-600 dark:text-orange-400">
                {prediction.guestWinPct}%
              </span>
            </div>

            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted/60 gap-0.5">
              <div
                className="h-full rounded-l-full bg-emerald-500 transition-all"
                style={{ width: `${prediction.homeWinPct}%` }}
              />
              <div
                className="h-full rounded-r-full bg-orange-500 transition-all"
                style={{ width: `${prediction.guestWinPct}%` }}
              />
            </div>
          </div>

          {prediction.reasons.length > 0 && (
            <div className="rounded-xl bg-muted/30 px-3 py-2.5 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Warum?
              </div>
              <div className="flex flex-wrap gap-1.5">
                {prediction.reasons.map((reason) => {
                  const pillClass =
                    reason.favors === 'home'
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                      : reason.favors === 'guest'
                        ? 'border-orange-500/35 bg-orange-500/10 text-orange-800 dark:text-orange-300'
                        : 'border-border/70 bg-background/80 text-muted-foreground';

                  return (
                    <span
                      key={reason.key}
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${pillClass}`}
                    >
                      {reason.label}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* PPG / OPPG / Diff KPI Rows */}
        <div className="space-y-2 border-t border-border/50 pt-4">
          {kpiRows.map((kpi) => (
            <div
              key={kpi.key}
              className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl bg-background/70 px-3 py-2 text-xs"
            >
              <span
                className={`font-mono text-sm ${
                  kpi.homeBetter
                    ? 'font-extrabold text-emerald-600 dark:text-emerald-400'
                    : 'font-medium text-muted-foreground'
                }`}
              >
                {kpi.homeDisplay}
              </span>

              <span className="text-center text-[11px] font-semibold text-muted-foreground">
                {kpi.label}
              </span>

              <span
                className={`text-right font-mono text-sm ${
                  kpi.guestBetter
                    ? 'font-extrabold text-orange-600 dark:text-orange-400'
                    : 'font-medium text-muted-foreground'
                }`}
              >
                {kpi.guestDisplay}
              </span>
            </div>
          ))}
        </div>

        {/* Direct H2H Meetings */}
        <div className="space-y-2.5 border-t border-border/50 pt-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <History className="h-3.5 w-3.5 text-primary" />
              <span>Direkte Saisonduelle (H2H)</span>
            </h3>

            <span className="font-mono text-[10px] text-muted-foreground">
              {h2hMeetings.length}{' '}
              {h2hMeetings.length === 1 ? 'Duell' : 'Duelle'}
            </span>
          </div>

          {h2hMeetings.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/70 bg-muted/20 px-3 py-2.5 text-center text-xs text-muted-foreground">
              Erstes direktes Duell beider Teams in dieser Saison.
            </div>
          ) : (
            <div className="space-y-1.5">
              {h2hMeetings.map((meeting) => {
                const homeWon = meeting.winnerTeamId === meeting.homeTeamId;
                const guestWon = meeting.winnerTeamId === meeting.guestTeamId;

                return (
                  <button
                    key={meeting.matchId}
                    type="button"
                    onClick={() => onNavigate(`/matches/${meeting.matchId}`)}
                    className="group flex w-full items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/70 px-3 py-2 text-left text-xs transition hover:border-primary/50 hover:bg-muted/40 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground">
                        <span>ST {meeting.matchDay}</span>
                        {meeting.kickoffDate && (
                          <>
                            <span>·</span>
                            <span>{formatDisplayDate(meeting.kickoffDate)}</span>
                          </>
                        )}
                      </div>

                      <div className="mt-0.5 flex items-center gap-1.5 truncate">
                        <span
                          className={
                            homeWon
                              ? 'font-bold text-foreground'
                              : 'text-muted-foreground'
                          }
                        >
                          {meeting.homeTeamShortName || meeting.homeTeamName}
                        </span>
                        <span className="text-muted-foreground">vs.</span>
                        <span
                          className={
                            guestWon
                              ? 'font-bold text-foreground'
                              : 'text-muted-foreground'
                          }
                        >
                          {meeting.guestTeamShortName || meeting.guestTeamName}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge
                        variant="secondary"
                        className="font-mono text-xs font-bold text-primary"
                      >
                        {meeting.result}
                      </Badge>
                      <ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-50 transition group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Prominent CTA: Liga & Tabelle öffnen */}
        <div className="border-t border-border/50 pt-4 flex justify-center">
          <Button
            type="button"
            data-testid="open-league-table-btn"
            onClick={() => onNavigate(`/leagues/${leagueId}`)}
            className="w-full sm:w-auto gap-2 font-bold"
          >
            <Trophy className="h-4 w-4" />
            <span>Liga &amp; Tabelle öffnen</span>
          </Button>
        </div>
      </div>
    </section>
  );
}
