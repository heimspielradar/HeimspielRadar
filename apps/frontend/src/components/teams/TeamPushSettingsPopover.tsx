import * as React from 'react';
import { Bell, BellRing, Clock, Loader2, Trophy, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMatchDialog } from '@/components/matches/MatchDialogContext';
import type { ReminderLeadTime } from '@/lib/reminder-storage';
import { useTeamPushSubscriptions } from '@/lib/team-push-storage';

export interface TeamPushSettingsPopoverProps {
  teamId: number;
  teamName: string;
  size?: 'default' | 'icon';
  className?: string;
}

const LEAD_TIME_OPTIONS: Array<{ value: ReminderLeadTime; label: string }> = [
  { value: '1h', label: '1 Std.' },
  { value: '2h', label: '2 Std.' },
  { value: '1d', label: '1 Tag' },
];

export function TeamPushSettingsPopover({
  teamId,
  teamName,
  size = 'icon',
  className = '',
}: TeamPushSettingsPopoverProps) {
  const { getPreference, hasActivePush, savePreference, removePreference } =
    useTeamPushSubscriptions();

  const { showToast } = useMatchDialog();

  const existing = getPreference(teamId);
  const isActive = hasActivePush(teamId);

  const [isOpen, setIsOpen] = React.useState(false);
  const [notifyKickoff, setNotifyKickoff] = React.useState(true);
  const [leadTime, setLeadTime] = React.useState<ReminderLeadTime>('2h');
  const [notifyResults, setNotifyResults] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);

  const handleOpen = (event: React.MouseEvent) => {
    event.stopPropagation();
    setNotifyKickoff(existing ? existing.notifyKickoff : true);
    setLeadTime(existing ? existing.leadTime : '2h');
    setNotifyResults(existing ? existing.notifyResults : true);
    setIsOpen(true);
  };

  const handleClose = (event?: React.MouseEvent) => {
    event?.stopPropagation();
    setIsOpen(false);
  };

  const handleSave = async (event: React.MouseEvent) => {
    event.stopPropagation();
    setIsSaving(true);

    try {
      const result = await savePreference({
        teamId,
        teamName,
        notifyKickoff,
        leadTime,
        notifyResults,
      });

      showToast(result.message);

      if (result.success) {
        setIsOpen(false);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDisable = async (event: React.MouseEvent) => {
    event.stopPropagation();
    setIsSaving(true);

    try {
      await removePreference(teamId);
      showToast(`Auto-Push für ${teamName} deaktiviert.`);
      setIsOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        data-testid={`team-push-btn-${teamId}`}
        aria-pressed={isActive}
        aria-label={
          isActive
            ? `Auto-Push-Einstellungen für ${teamName} bearbeiten`
            : `Auto-Push für ${teamName} aktivieren`
        }
        title={
          isActive
            ? 'Auto-Push aktiv – klicken zum Anpassen'
            : 'Auto-Push für Spiele & Ergebnisse aktivieren'
        }
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border transition cursor-pointer ${
          size === 'icon' ? 'h-8 w-8 shrink-0' : 'h-8 px-2.5 text-xs font-medium'
        } ${
          isActive
            ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25'
            : 'border-border/70 bg-background text-muted-foreground hover:border-border hover:text-foreground'
        } ${className}`}
      >
        {isActive ? (
          <BellRing className="h-3.5 w-3.5" />
        ) : (
          <Bell className="h-3.5 w-3.5" />
        )}

        {size !== 'icon' && (
          <span className="hidden sm:inline">
            {isActive ? 'Push aktiv' : 'Push'}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Auto-Push für ${teamName}`}
          data-testid="team-push-modal"
          onClick={handleClose}
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            aria-hidden="true"
          />

          <div
            className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
                  <BellRing className="h-3.5 w-3.5" />
                  <span>Team Auto-Push</span>
                </div>
                <h2 className="mt-0.5 truncate text-base font-extrabold text-foreground">
                  {teamName}
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Automatische Benachrichtigungen für alle Liga- & Pokalspiele.
                </p>
              </div>

              <button
                type="button"
                onClick={handleClose}
                aria-label="Schließen"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Toggle 1: Tip-Off + Schedule Changes */}
            <div className="rounded-xl border border-border/70 bg-background/60 p-3.5 space-y-3">
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div>
                    <div className="text-xs font-bold text-foreground">
                      Tip-Off-Erinnerungen & Verlegungen
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Erinnert vor jedem Spielbeginn und warnt bei Termin- oder Hallenänderungen.
                    </p>
                  </div>
                </div>

                <input
                  type="checkbox"
                  checked={notifyKickoff}
                  onChange={(e) => setNotifyKickoff(e.target.checked)}
                  data-testid="team-push-kickoff-toggle"
                  className="mt-0.5 h-4 w-4 accent-primary cursor-pointer"
                />
              </label>

              {notifyKickoff && (
                <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2.5">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Vorlaufzeit
                  </span>
                  <div className="flex items-center gap-1">
                    {LEAD_TIME_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setLeadTime(opt.value)}
                        data-testid={`team-push-lead-${opt.value}`}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                          leadTime === opt.value
                            ? 'bg-primary text-primary-foreground shadow-xs'
                            : 'border border-border/70 bg-card text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Toggle 2: Final Result Push */}
            <div className="rounded-xl border border-border/70 bg-background/60 p-3.5">
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div className="flex items-start gap-2.5">
                  <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  <div>
                    <div className="text-xs font-bold text-foreground">
                      Endergebnis-Push
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Sofortige Nachricht bei neuem Endstand (nur aktuelle Spiele ≤ 7 Tage).
                    </p>
                  </div>
                </div>

                <input
                  type="checkbox"
                  checked={notifyResults}
                  onChange={(e) => setNotifyResults(e.target.checked)}
                  data-testid="team-push-results-toggle"
                  className="mt-0.5 h-4 w-4 accent-primary cursor-pointer"
                />
              </label>
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-between gap-2 pt-1">
              {isActive ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isSaving}
                  onClick={(e) => {
                    void handleDisable(e);
                  }}
                  data-testid="team-push-disable-btn"
                  className="text-xs text-rose-500 hover:bg-rose-500/10 hover:text-rose-500"
                >
                  Deaktivieren
                </Button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSaving}
                  onClick={handleClose}
                  className="text-xs"
                >
                  Abbrechen
                </Button>

                <Button
                  type="button"
                  size="sm"
                  disabled={isSaving}
                  onClick={(e) => {
                    void handleSave(e);
                  }}
                  data-testid="team-push-save-btn"
                  className="gap-1.5 text-xs"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Speichern</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
