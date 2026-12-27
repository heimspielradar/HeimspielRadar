import * as React from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Crosshair,
  ImageDown,
  Info,
  Loader2,
  Printer,
  ShieldAlert,
  Target,
} from 'lucide-react';
import {
  buildOpponentScoutingBrief,
  formatScoutingBriefWhatsAppText,
  type GameplanHintTone,
  type Match,
} from '@heimspielradar/shared-types';
import { BoxscoreSyncBanner } from '@/components/leagues/LeaguePlayersTab';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDisplayDate, formatKickoffTime } from '@/lib/date-utils';
import { useFollowedTeams } from '@/lib/followed-teams-storage';
import { shareOrDownloadScoutingCard } from '@/lib/scouting-card-generator';
import { getMatchShareUrl } from '@/lib/share-utils';
import { useTeamDetail, useTeamRoster } from '@/lib/use-league-stats';

export interface MatchScoutingSectionProps {
  match: Match;
  onSelectPlayer: (personId: number) => void;
  onToast?: (message: string) => void;
}

const HINT_STYLES: Record<
  GameplanHintTone,
  { container: string; badge: string; icon: React.ReactNode }
> = {
  danger: {
    container: 'border-rose-500/35 bg-rose-500/[0.06]',
    badge: 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300',
    icon: <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />,
  },
  opportunity: {
    container: 'border-emerald-500/35 bg-emerald-500/[0.06]',
    badge:
      'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />,
  },
  info: {
    container: 'border-sky-500/35 bg-sky-500/[0.06]',
    badge: 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300',
    icon: <Info className="h-4 w-4 shrink-0 text-sky-500" />,
  },
};

export function MatchScoutingSection({
  match,
  onSelectPlayer,
  onToast,
}: MatchScoutingSectionProps) {
  const { isFollowing } = useFollowedTeams();

  const homeTeamId = match.homeTeam?.id ?? null;
  const guestTeamId = match.guestTeam?.id ?? null;
  const homeTeamName = match.homeTeam?.name ?? 'Heimteam';
  const guestTeamName = match.guestTeam?.name ?? 'Gastteam';

  // Default focus: if the user follows one of the two teams, auto-scout the OPPONENT!
  const [focusSide, setFocusSide] = React.useState<'home' | 'guest'>(() => {
    const followsHome = homeTeamId != null && isFollowing(homeTeamId);
    const followsGuest = guestTeamId != null && isFollowing(guestTeamId);

    if (followsHome && !followsGuest) {
      return 'guest';
    }

    if (followsGuest && !followsHome) {
      return 'home';
    }

    return 'guest';
  });

  const focusedTeamId = focusSide === 'home' ? homeTeamId : guestTeamId;
  const opponentName = focusSide === 'home' ? guestTeamName : homeTeamName;

  const { detail, isLoading: isDetailLoading } = useTeamDetail(
    focusedTeamId ?? 0,
    match.leagueId
  );

  const { roster, isLoading: isRosterLoading } = useTeamRoster(
    match.leagueId,
    focusedTeamId ?? 0
  );

  const [copiedWhatsApp, setCopiedWhatsApp] = React.useState(false);
  const [isExportingPng, setIsExportingPng] = React.useState(false);

  const kickoffLabel = React.useMemo(() => {
    const datePart = match.kickoffDate
      ? formatDisplayDate(match.kickoffDate)
      : 'Termin offen';

    const timePart = match.kickoffTime
      ? `${formatKickoffTime(match.kickoffTime)} Uhr`
      : '';

    return timePart ? `${datePart} · ${timePart}` : datePart;
  }, [match.kickoffDate, match.kickoffTime]);

  const brief = React.useMemo(() => {
    if (!detail) {
      return null;
    }

    return buildOpponentScoutingBrief({
      teamDetail: detail,
      rosterPlayers: roster?.players ?? [],
      opponentName,
      kickoffLabel,
      isTeamHome: focusSide === 'home',
    });
  }, [detail, roster, opponentName, kickoffLabel, focusSide]);

  const handleCopyWhatsApp = async () => {
    if (!brief) {
      return;
    }

    const shareUrl = `${getMatchShareUrl(match.id)}#scouting`;
    const text = formatScoutingBriefWhatsAppText(brief, shareUrl);

    try {
      await navigator.clipboard.writeText(text);
      setCopiedWhatsApp(true);
      onToast?.('Scouting-Brief für WhatsApp kopiert!');
      setTimeout(() => setCopiedWhatsApp(false), 2500);
    } catch {
      onToast?.('Kopieren in die Zwischenablage fehlgeschlagen.');
    }
  };

  const handleExportPng = async () => {
    if (!brief || isExportingPng) {
      return;
    }

    setIsExportingPng(true);

    try {
      const outcome = await shareOrDownloadScoutingCard(brief);
      onToast?.(
        outcome === 'shared'
          ? 'Scouting-Card geteilt!'
          : 'Scouting-Card als PNG heruntergeladen!'
      );
    } catch {
      onToast?.('Scouting-Card konnte nicht erstellt werden.');
    } finally {
      setIsExportingPng(false);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  if (!homeTeamId || !guestTeamId) {
    return null;
  }

  return (
    <section
      id="scouting"
      data-testid="match-scouting-section"
      className="mt-4 rounded-3xl border border-border/70 bg-card p-4 shadow-sm sm:p-5 print:border-0 print:shadow-none print:p-0"
    >
      {/* Header & Team Focus Switcher */}
      <div className="flex flex-col gap-3 border-b border-border/60 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-foreground sm:text-base">
              Gegner-Scouting Brief
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Spielvorbereitung für Coaches & Team – Gefahrenspieler,
            Viertel-Muster & automatische Gameplan-Hinweise.
          </p>
        </div>

        {/* Home / Guest Focus Toggle */}
        <div
          className="inline-flex rounded-xl border border-border/70 bg-muted/60 p-1 print:hidden"
          role="group"
          aria-label="Scouting-Fokus wählen"
        >
          <button
            type="button"
            data-testid="scouting-focus-home"
            onClick={() => setFocusSide('home')}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              focusSide === 'home'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="truncate max-w-[120px] inline-block align-bottom">
              {homeTeamName}
            </span>
          </button>

          <button
            type="button"
            data-testid="scouting-focus-guest"
            onClick={() => setFocusSide('guest')}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              focusSide === 'guest'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="truncate max-w-[120px] inline-block align-bottom">
              {guestTeamName}
            </span>
          </button>
        </div>
      </div>

      {/* Export Action Bar */}
      <div className="mt-3 flex flex-wrap items-center gap-2 print:hidden">
        <Button
          type="button"
          size="sm"
          variant="default"
          disabled={!brief}
          onClick={handleCopyWhatsApp}
          data-testid="scouting-export-whatsapp"
          className="gap-1.5 cursor-pointer"
        >
          {copiedWhatsApp ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <ClipboardCopy className="h-3.5 w-3.5" />
          )}
          <span>{copiedWhatsApp ? 'Kopiert!' : 'WhatsApp-Brief'}</span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!brief || isExportingPng}
          onClick={handleExportPng}
          data-testid="scouting-export-png"
          className="gap-1.5 cursor-pointer"
        >
          {isExportingPng ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ImageDown className="h-3.5 w-3.5" />
          )}
          <span>PNG-Card</span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!brief}
          onClick={handlePrint}
          data-testid="scouting-export-print"
          className="gap-1.5 cursor-pointer"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>A4 Drucken / PDF</span>
        </Button>
      </div>

      {/* Loading / Content */}
      {isDetailLoading && !brief ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>Lade Scouting-Daten…</span>
        </div>
      ) : !brief ? (
        <div className="mt-4 rounded-xl border border-dashed border-border/70 bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground">
          Für dieses Team liegen aktuell noch keine ausreichenden Saison-Stats
          vor.
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {detail?.standing?.isWithdrawn && (
            <div
              data-testid="scouting-withdrawn-notice"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
            >
              <span className="font-bold">Zurückgezogene Mannschaft:</span>{' '}
              {brief.teamName} hat beim DBB zurückgezogen (Verzicht). Alle
              offiziellen Tabellen- und Teamstatistiken wurden daher auf 0
              gesetzt.
            </div>
          )}

          {/* Team KPI Strip */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="rounded-xl border border-border/60 bg-background/70 p-2.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Rang / Bilanz
              </div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-foreground">
                {brief.rank != null ? `#${brief.rank}` : '–'} · {brief.record}
              </div>
            </div>

            <div className="rounded-xl border border-border/60 bg-background/70 p-2.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                PPG / OPPG
              </div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-foreground">
                {brief.ppg.toFixed(1)} / {brief.oppg.toFixed(1)}
              </div>
            </div>

            <div className="rounded-xl border border-border/60 bg-background/70 p-2.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                3er / Spiel
              </div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-primary">
                {brief.threePg != null ? brief.threePg.toFixed(1) : '–'}
                {brief.threePointSharePct != null ? (
                  <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                    ({brief.threePointSharePct}%)
                  </span>
                ) : null}
              </div>
            </div>

            <div className="rounded-xl border border-border/60 bg-background/70 p-2.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Freiwurf %
              </div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-foreground">
                {brief.ftPct != null ? `${brief.ftPct}%` : '–'}
              </div>
            </div>

            <div className="col-span-2 rounded-xl border border-border/60 bg-background/70 p-2.5 text-center sm:col-span-1">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Fouls / Sp.
              </div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-foreground">
                {brief.foulsPg != null ? brief.foulsPg.toFixed(1) : '–'}
              </div>
            </div>
          </div>

          {/* Automatic Coach Gameplan Hints */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Target className="h-3.5 w-3.5 text-primary" />
              <span>Automatische Gameplan-Hinweise</span>
            </div>

            {brief.gameplanHints.length === 0 ? (
              <div className="rounded-xl border border-border/60 bg-muted/20 px-3.5 py-3 text-xs text-muted-foreground">
                Ausgeglichenes Saison-Profil – keine extremen statistischen
                Ausreißer erkannt.
              </div>
            ) : (
              <div
                className="grid gap-2.5 sm:grid-cols-2"
                data-testid="scouting-gameplan-hints"
              >
                {brief.gameplanHints.map((hint) => {
                  const style = HINT_STYLES[hint.tone];

                  return (
                    <div
                      key={hint.id}
                      className={`rounded-xl border p-3 ${style.container}`}
                    >
                      <div className="flex items-start gap-2">
                        {style.icon}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className={`px-1.5 py-0 text-[10px] font-bold ${style.badge}`}
                            >
                              {hint.badge}
                            </Badge>
                            <span className="text-xs font-bold text-foreground">
                              {hint.title}
                            </span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-muted-foreground">
                            {hint.detail}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Top Threat Players */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                <span>Top-Gefahrenspieler ({brief.teamName})</span>
              </div>
              {isRosterLoading && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
              )}
            </div>

            {roster?.boxscoreStatus && (
              <div className="print:hidden">
                <BoxscoreSyncBanner boxscoreStatus={roster.boxscoreStatus} />
              </div>
            )}

            {brief.topScorers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border/70 bg-muted/20 px-3.5 py-4 text-xs text-muted-foreground">
                Einzelspieler-Stats werden aus den Liga-Boxscores nachgeladen
                oder liegen noch nicht vor.
              </div>
            ) : (
              <div
                className="grid gap-2 sm:grid-cols-3"
                data-testid="scouting-threat-players"
              >
                {brief.topScorers.map((player) => (
                  <button
                    key={player.personId}
                    type="button"
                    onClick={() => onSelectPlayer(player.personId)}
                    className="rounded-xl border border-border/70 bg-background/70 p-3 text-left transition hover:border-primary/50 hover:bg-muted/40 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        variant="secondary"
                        className="px-1.5 py-0 text-[10px] font-bold"
                      >
                        {player.roleTag}
                      </Badge>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {player.games} Sp.
                      </span>
                    </div>

                    <div className="mt-1.5 truncate text-sm font-extrabold text-foreground">
                      {player.jerseyNo ? `#${player.jerseyNo} ` : ''}
                      {player.name}
                    </div>

                    <div className="mt-2 grid grid-cols-3 gap-1 border-t border-border/50 pt-2 text-center font-mono">
                      <div>
                        <div className="text-xs font-extrabold text-primary">
                          {player.ppg.toFixed(1)}
                        </div>
                        <div className="text-[9px] text-muted-foreground">
                          PPG
                        </div>
                      </div>

                      <div>
                        <div className="text-xs font-bold text-foreground">
                          {player.threePg.toFixed(1)}
                        </div>
                        <div className="text-[9px] text-muted-foreground">
                          3er/Sp
                        </div>
                      </div>

                      <div>
                        <div className="text-xs font-bold text-foreground">
                          {player.foulsPg.toFixed(1)}
                        </div>
                        <div className="text-[9px] text-muted-foreground">
                          PF/Sp
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quarter Tendency Strip */}
          {brief.quarterTendency.sampleSize >= 2 &&
            brief.quarterTendency.quarters.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Viertel-Muster ({brief.quarterTendency.sampleSize} Spiele)
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {brief.quarterTendency.quarters.map((q) => {
                    const isBest =
                      brief.quarterTendency.strongest?.label === q.label &&
                      q.diff > 0;

                    const isWorst =
                      brief.quarterTendency.weakest?.label === q.label &&
                      q.diff < 0;

                    return (
                      <div
                        key={q.label}
                        className={`rounded-xl border p-2.5 text-center ${
                          isBest
                            ? 'border-emerald-500/40 bg-emerald-500/[0.08]'
                            : isWorst
                              ? 'border-rose-500/40 bg-rose-500/[0.08]'
                              : 'border-border/60 bg-background/70'
                        }`}
                      >
                        <div className="font-mono text-[11px] font-bold text-muted-foreground">
                          {q.label}
                        </div>
                        <div
                          className={`mt-0.5 font-mono text-sm font-extrabold ${
                            q.diff > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : q.diff < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-foreground'
                          }`}
                        >
                          {q.diff > 0 ? `+${q.diff.toFixed(1)}` : q.diff.toFixed(1)}
                        </div>
                        <div className="font-mono text-[10px] text-muted-foreground">
                          {q.ptsFor.toFixed(1)} : {q.ptsAgainst.toFixed(1)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
        </div>
      )}
    </section>
  );
}
