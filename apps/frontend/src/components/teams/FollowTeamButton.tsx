import * as React from 'react';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMatchDialog } from '@/components/matches/MatchDialogContext';
import {
  useFollowedTeams,
  type FollowTeamInput,
} from '@/lib/followed-teams-storage';
import { removeTeamPushPreference } from '@/lib/team-push-storage';

export interface FollowTeamButtonProps {
  team: FollowTeamInput;
  size?: 'default' | 'compact' | 'icon';
  className?: string;
  testId?: string;
}

export function FollowTeamButton({
  team,
  size = 'default',
  className = '',
  testId,
}: FollowTeamButtonProps) {
  const { isFollowing, toggleFollow } = useFollowedTeams();
  const { showToast } = useMatchDialog();

  const followed = isFollowing(team.teamId);

  const handleClick = (event: React.MouseEvent) => {
    event.stopPropagation();

    const nowFollowing = toggleFollow(team);

    if (!nowFollowing) {
      void removeTeamPushPreference(team.teamId);
    }

    showToast(
      nowFollowing
        ? `${team.name} zu „Meine Teams“ hinzugefügt!`
        : `${team.name} aus „Meine Teams“ entfernt.`,
    );
  };

  const resolvedTestId = testId ?? `follow-team-btn-${team.teamId}`;

  if (size === 'icon') {
    return (
      <button
        type="button"
        onClick={handleClick}
        data-testid={resolvedTestId}
        aria-pressed={followed}
        aria-label={
          followed
            ? `${team.name} nicht mehr folgen`
            : `${team.name} folgen`
        }
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition cursor-pointer ${
          followed
            ? 'border-amber-500/45 bg-amber-500/15 text-amber-500 hover:bg-amber-500/25'
            : 'border-border/60 bg-muted/30 text-muted-foreground hover:border-border hover:text-amber-500'
        } ${className}`}
      >
        <Star
          className={`h-4 w-4 ${followed ? 'fill-amber-400 text-amber-500' : ''}`}
        />
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant={followed ? 'default' : 'outline'}
      size="sm"
      onClick={handleClick}
      data-testid={resolvedTestId}
      aria-pressed={followed}
      className={`gap-1.5 cursor-pointer ${
        size === 'compact' ? 'h-7 px-2.5 text-[11px]' : 'h-8 text-xs'
      } ${
        followed
          ? 'bg-amber-500 text-slate-950 hover:bg-amber-400 border-amber-500'
          : ''
      } ${className}`}
    >
      <Star
        className={`h-3.5 w-3.5 ${followed ? 'fill-slate-950' : ''}`}
      />
      <span>{followed ? 'Gefolgt' : 'Folgen'}</span>
    </Button>
  );
}
