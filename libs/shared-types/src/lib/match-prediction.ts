import type {
  FormResult,
  MatchFavoriteSide,
  MatchH2HMeetingSummary,
  MatchPreGamePrediction,
  MatchPredictionReason,
  MatchTeamPreviewInfo,
} from './league-stats.types';

export interface TeamSplitRecord {
  games: number;
  wins: number;
  losses: number;
}

export interface ComputeMatchPredictionInput {
  home: MatchTeamPreviewInfo;
  guest: MatchTeamPreviewInfo;
  homeSplit?: TeamSplitRecord | null;
  guestAwaySplit?: TeamSplitRecord | null;
  h2hMeetings?: MatchH2HMeetingSummary[];
}

interface ScoredReason {
  weight: number;
  reason: MatchPredictionReason;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatSignedValue(value: number): string {
  const rounded = value.toFixed(1);

  return value > 0 ? `+${rounded}` : rounded;
}

function getNetRating(team: MatchTeamPreviewInfo): number {
  if (team.ppg > 0 || team.oppg > 0) {
    return team.ppg - team.oppg;
  }

  return team.games > 0 ? team.diff / team.games : 0;
}

interface RecentFormStats {
  count: number;
  wins: number;
  losses: number;
  winRate: number;
}

function getRecentFormStats(form: FormResult[]): RecentFormStats {
  const recent = form.slice(-5);
  const count = recent.length;
  const wins = recent.filter((r) => r === 'W').length;

  return {
    count,
    wins,
    losses: count - wins,
    winRate: count > 0 ? wins / count : 0,
  };
}

/**
 * Computes a deterministic pre-game win probability (0–100%, summing to 100%)
 * and human-readable reasons explaining the favorite based on season metrics.
 */
export function computeMatchPrediction(
  input: ComputeMatchPredictionInput
): MatchPreGamePrediction {
  const { home, guest, homeSplit, guestAwaySplit, h2hMeetings = [] } = input;

  if (home.games === 0 || guest.games === 0) {
    return {
      homeWinPct: 50,
      guestWinPct: 50,
      favorite: 'even',
      reasons: [
        {
          key: 'sample_size',
          label: 'Noch zu wenig Saisonspiele für eine Prognose',
          favors: 'even',
        },
      ],
    };
  }

  const scoredReasons: ScoredReason[] = [];
  let totalScore = 0;

  // 1. Net rating per game (points scored minus points allowed per game)
  const homeNet = getNetRating(home);
  const guestNet = getNetRating(guest);
  const netDiff = homeNet - guestNet;
  const netContribution = clamp(netDiff * 0.08, -1.6, 1.6);

  totalScore += netContribution;

  if (Math.abs(netDiff) >= 2) {
    const favors: MatchFavoriteSide = netDiff > 0 ? 'home' : 'guest';
    const favVal = favors === 'home' ? homeNet : guestNet;
    const otherVal = favors === 'home' ? guestNet : homeNet;

    scoredReasons.push({
      weight: Math.abs(netContribution),
      reason: {
        key: 'net_rating',
        label: `Korbdifferenz (${formatSignedValue(favVal)} vs. ${formatSignedValue(otherVal)} Pkt./Sp.)`,
        favors,
      },
    });
  }

  // 2. Season win percentage
  const winRateDiff = (home.winRatePct - guest.winRatePct) / 100;
  const winRateContribution = winRateDiff * 1.1;

  totalScore += winRateContribution;

  if (Math.abs(home.winRatePct - guest.winRatePct) >= 10) {
    const favors: MatchFavoriteSide =
      home.winRatePct > guest.winRatePct ? 'home' : 'guest';

    const favPct = Math.round(
      favors === 'home' ? home.winRatePct : guest.winRatePct
    );

    const otherPct = Math.round(
      favors === 'home' ? guest.winRatePct : home.winRatePct
    );

    scoredReasons.push({
      weight: Math.abs(winRateContribution),
      reason: {
        key: 'win_rate',
        label: `Siegquote (${favPct}% vs. ${otherPct}%)`,
        favors,
      },
    });
  }

  // 3. Recent form (last 5 games)
  const homeForm = getRecentFormStats(home.form);
  const guestForm = getRecentFormStats(guest.form);

  if (homeForm.count >= 2 && guestForm.count >= 2) {
    const formDiff = homeForm.winRate - guestForm.winRate;
    const formContribution = formDiff * 0.75;

    totalScore += formContribution;

    if (Math.abs(formDiff) >= 0.2) {
      const favors: MatchFavoriteSide = formDiff > 0 ? 'home' : 'guest';
      const favForm = favors === 'home' ? homeForm : guestForm;

      scoredReasons.push({
        weight: Math.abs(formContribution),
        reason: {
          key: 'form',
          label: `Aktuelle Form (${favForm.wins}-${favForm.losses} aus letzten ${favForm.count})`,
          favors,
        },
      });
    }
  }

  // 4. Home-court advantage + home/away split records
  const baseHomeCourtBonus = 0.22;
  const hasHomeSplit = Boolean(homeSplit && homeSplit.games >= 2);
  const hasAwaySplit = Boolean(guestAwaySplit && guestAwaySplit.games >= 2);
  let splitContribution = baseHomeCourtBonus;

  if (hasHomeSplit && hasAwaySplit && homeSplit && guestAwaySplit) {
    const homeSplitRate = homeSplit.wins / homeSplit.games;
    const guestAwayRate = guestAwaySplit.wins / guestAwaySplit.games;
    const splitDiff = homeSplitRate - guestAwayRate;

    splitContribution += splitDiff * 0.55;

    if (homeSplitRate >= 0.6 && splitDiff >= 0.15) {
      scoredReasons.push({
        weight: Math.abs(splitContribution),
        reason: {
          key: 'home_away',
          label: `Heimstärke (${homeSplit.wins}-${homeSplit.losses} zuhause)`,
          favors: 'home',
        },
      });
    } else if (guestAwayRate >= 0.6 && splitDiff <= -0.15) {
      scoredReasons.push({
        weight: Math.abs(splitContribution),
        reason: {
          key: 'home_away',
          label: `Auswärtsstärke (${guestAwaySplit.wins}-${guestAwaySplit.losses} auswärts)`,
          favors: 'guest',
        },
      });
    }
  }

  totalScore += splitContribution;

  // 5. League standings rank
  if (home.rank != null && guest.rank != null && home.rank !== guest.rank) {
    const rankDiff = guest.rank - home.rank;
    const rankContribution = clamp(rankDiff * 0.04, -0.4, 0.4);

    totalScore += rankContribution;

    if (Math.abs(rankDiff) >= 2) {
      const favors: MatchFavoriteSide = rankDiff > 0 ? 'home' : 'guest';
      const favRank = favors === 'home' ? home.rank : guest.rank;
      const otherRank = favors === 'home' ? guest.rank : home.rank;

      scoredReasons.push({
        weight: Math.abs(rankContribution),
        reason: {
          key: 'rank',
          label: `Tabellenplatz (#${favRank} vs. #${otherRank})`,
          favors,
        },
      });
    }
  }

  // 6. Direct head-to-head season meetings
  if (h2hMeetings.length > 0) {
    let homeH2HWins = 0;
    let guestH2HWins = 0;

    for (const meeting of h2hMeetings) {
      if (meeting.winnerTeamId === home.teamId) {
        homeH2HWins += 1;
      } else if (meeting.winnerTeamId === guest.teamId) {
        guestH2HWins += 1;
      }
    }

    if (homeH2HWins !== guestH2HWins) {
      const h2hDiff = homeH2HWins - guestH2HWins;
      const h2hContribution = clamp(h2hDiff * 0.25, -0.45, 0.45);

      totalScore += h2hContribution;

      const favors: MatchFavoriteSide = h2hDiff > 0 ? 'home' : 'guest';
      const favWins = favors === 'home' ? homeH2HWins : guestH2HWins;
      const otherWins = favors === 'home' ? guestH2HWins : homeH2HWins;

      scoredReasons.push({
        weight: Math.abs(h2hContribution),
        reason: {
          key: 'h2h',
          label: `Direkter Vergleich (${favWins}:${otherWins} diese Saison)`,
          favors,
        },
      });
    }
  }

  const rawHomeProb = 1 / (1 + Math.exp(-totalScore));
  const homeWinPct = Math.round(clamp(rawHomeProb * 100, 5, 95));
  const guestWinPct = 100 - homeWinPct;

  let favorite: MatchFavoriteSide = 'even';

  if (Math.abs(homeWinPct - 50) >= 3) {
    favorite = homeWinPct > 50 ? 'home' : 'guest';
  }

  const relevantReasons = scoredReasons
    .filter((item) => favorite === 'even' || item.reason.favors === favorite)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((item) => item.reason);

  if (relevantReasons.length === 0) {
    relevantReasons.push({
      key: 'home_away',
      label:
        favorite === 'home'
          ? 'Leichter Heimvorteil bei ähnlichen Saisonwerten'
          : 'Ausgeglichene Saisonwerte beider Teams',
      favors: favorite,
    });
  }

  return {
    homeWinPct,
    guestWinPct,
    favorite,
    reasons: relevantReasons,
  };
}
