import type {
  PlayerSeasonStatsRow,
  TeamDetailResponse,
  TeamQuarterAverage,
} from './league-stats.types';

export type GameplanHintTone = 'danger' | 'opportunity' | 'info';

export interface ScoutingGameplanHint {
  id: string;
  tone: GameplanHintTone;
  badge: string;
  title: string;
  detail: string;
}

export interface ScoutingThreatPlayer {
  personId: number;
  name: string;
  jerseyNo: string | null;
  games: number;
  ppg: number;
  threePg: number;
  ftPct: number;
  foulsPg: number;
  effPg: number;
  roleTag: string;
}

export interface ScoutingQuarterTendency {
  strongest: TeamQuarterAverage | null;
  weakest: TeamQuarterAverage | null;
  quarters: TeamQuarterAverage[];
  sampleSize: number;
}

export interface OpponentScoutingBrief {
  teamId: number;
  teamName: string;
  opponentName: string;
  leagueName: string;
  kickoffLabel: string;
  isTeamHome: boolean;
  rank: number | null;
  record: string;
  ppg: number;
  oppg: number;
  diff: number;
  threePg: number | null;
  threePointSharePct: number | null;
  ftPct: number | null;
  foulsPg: number | null;
  topScorers: ScoutingThreatPlayer[];
  topShooter: ScoutingThreatPlayer | null;
  foulPronePlayer: ScoutingThreatPlayer | null;
  quarterTendency: ScoutingQuarterTendency;
  gameplanHints: ScoutingGameplanHint[];
}

export interface BuildOpponentScoutingBriefInput {
  teamDetail: TeamDetailResponse;
  rosterPlayers: PlayerSeasonStatsRow[];
  opponentName: string;
  kickoffLabel: string;
  isTeamHome: boolean;
}

function toThreatPlayer(
  row: PlayerSeasonStatsRow,
  roleTag: string
): ScoutingThreatPlayer {
  return {
    personId: row.personId,
    name: row.name,
    jerseyNo: row.jerseyNo ?? null,
    games: row.games,
    ppg: row.ppg,
    threePg: row.threePg,
    ftPct: row.ftPct,
    foulsPg: row.foulsPg,
    effPg: row.effPg,
    roleTag,
  };
}

function formatSigned(val: number): string {
  const fixed = val.toFixed(1);

  return val > 0 ? `+${fixed}` : fixed;
}

/**
 * Builds a deterministic scouting brief for a target team from TeamDetailResponse
 * and roster player season statistics, including prioritized coach gameplan hints.
 */
export function buildOpponentScoutingBrief(
  input: BuildOpponentScoutingBriefInput
): OpponentScoutingBrief {
  const { teamDetail, rosterPlayers, opponentName, kickoffLabel, isTeamHome } =
    input;

  const standing = teamDetail.standing;
  const shooting = teamDetail.shootingStats;
  const avg = teamDetail.leagueAverages;

  const eligiblePlayers = rosterPlayers.filter(
    (p) => !p.isAnonymous && p.games >= 1
  );

  const byPpg = [...eligiblePlayers].sort((a, b) => {
    if (b.ppg !== a.ppg) {
      return b.ppg - a.ppg;
    }

    return b.pts - a.pts;
  });

  const topScorers: ScoutingThreatPlayer[] = byPpg
    .slice(0, 3)
    .map((p, idx) =>
      toThreatPlayer(p, idx === 0 ? 'Top-Scorer' : `Scorer #${idx + 1}`)
    );

  const byThree = [...eligiblePlayers]
    .filter((p) => p.threeMade >= 2 && p.threePg >= 0.8)
    .sort((a, b) => b.threePg - a.threePg);

  const topShooter = byThree[0]
    ? toThreatPlayer(byThree[0], '3er-Gefahr')
    : null;

  const byFouls = [...eligiblePlayers]
    .filter((p) => p.games >= 2 && p.foulsPg >= 2.5)
    .sort((a, b) => b.foulsPg - a.foulsPg);

  const foulPronePlayer = byFouls[0]
    ? toThreatPlayer(byFouls[0], 'Foul-Anfällig')
    : null;

  // Shooting & 3PT dependency
  const threePg =
    shooting && shooting.games > 0
      ? Number((shooting.threeMade / shooting.games).toFixed(1))
      : null;

  const threePointSharePct =
    shooting && shooting.pts > 0
      ? Math.round(((shooting.threeMade * 3) / shooting.pts) * 100)
      : null;

  const ftPct =
    shooting && shooting.ftAtt >= 10
      ? Math.round((shooting.ftMade / shooting.ftAtt) * 100)
      : shooting && shooting.ftPct > 0
        ? Math.round(shooting.ftPct <= 1 ? shooting.ftPct * 100 : shooting.ftPct)
        : null;

  const foulsPg = shooting && shooting.games > 0 ? Number(shooting.foulsPg.toFixed(1)) : null;

  // Quarter tendencies
  const quarters = teamDetail.quarterStats?.quarters ?? [];
  const quarterSample = teamDetail.quarterStats?.sampleSize ?? 0;

  let strongest: TeamQuarterAverage | null = null;
  let weakest: TeamQuarterAverage | null = null;

  if (quarterSample >= 2 && quarters.length > 0) {
    const sortedByDiff = [...quarters].sort((a, b) => b.diff - a.diff);
    strongest = sortedByDiff[0] ?? null;
    weakest = sortedByDiff[sortedByDiff.length - 1] ?? null;
  }

  // Derive deterministic Gameplan Hints
  const hints: ScoutingGameplanHint[] = [];

  if (
    (threePointSharePct != null && threePointSharePct >= 30) ||
    (threePg != null && avg.threePg > 0 && threePg >= avg.threePg + 1.5)
  ) {
    const shareText =
      threePointSharePct != null ? `${threePointSharePct}% der Punkte` : `${threePg} 3er/Sp`;

    hints.push({
      id: 'three-point-threat',
      tone: 'danger',
      badge: '3er-Gefahr',
      title: 'Stark von der Dreierlinie',
      detail: `${teamDetail.team.name} erzielt ${shareText} von draußen (${threePg ?? '–'} 3er/Sp). Closeouts priorisieren & nicht zu tief absinken.`,
    });
  }

  if (topScorers[0] && standing && standing.ppg > 0) {
    const scorerShare = Math.round((topScorers[0].ppg / standing.ppg) * 100);

    if (scorerShare >= 26) {
      hints.push({
        id: 'go-to-scorer',
        tone: 'danger',
        badge: 'Schlüsselspieler',
        title: `${topScorers[0].name} trägt die Offense (${scorerShare}%)`,
        detail: `Mit ${topScorers[0].ppg.toFixed(1)} PPG verantwortet ${topScorers[0].name} über ein Viertel aller Team-Punkte. Früh Druck am Ball & Help-Defense vorbereiten.`,
      });
    }
  }

  if (weakest && weakest.diff <= -2.0) {
    hints.push({
      id: 'weak-quarter',
      tone: 'opportunity',
      badge: `${weakest.label}-Schwäche`,
      title: `Anfällig in ${weakest.label} (${formatSigned(weakest.diff)} Diff)`,
      detail: `Im Schnitt ${weakest.ptsFor.toFixed(1)} : ${weakest.ptsAgainst.toFixed(1)} in ${weakest.label} (${quarterSample} Spiele). Genau hier Tempo & Defense-Intensität hochfahren.`,
    });
  }

  if (strongest && strongest.diff >= 2.5) {
    hints.push({
      id: 'strong-quarter',
      tone: 'danger',
      badge: `${strongest.label}-Stark`,
      title: `Stärkste Phase in ${strongest.label} (${formatSigned(strongest.diff)} Diff)`,
      detail: `Erzielt im Schnitt ${strongest.ptsFor.toFixed(1)} Pkt in ${strongest.label}. Konzentriert bleiben und Läufe früh mit Auszeit unterbrechen.`,
    });
  }

  if (foulsPg != null && foulsPg >= 19.5) {
    hints.push({
      id: 'team-fouls',
      tone: 'opportunity',
      badge: 'Foul-Lastig',
      title: `Hohe Foul-Belastung (${foulsPg.toFixed(1)} PF/Sp)`,
      detail: `Aggressiv zum Korb attackieren, früh in die Teamfoul-Grenze kommen und einfache Punkte an der Freiwurflinie holen.`,
    });
  } else if (foulPronePlayer && foulPronePlayer.foulsPg >= 3.0) {
    hints.push({
      id: 'player-fouls',
      tone: 'opportunity',
      badge: 'Foul-Trouble',
      title: `${foulPronePlayer.name} oft im Foul-Trouble (${foulPronePlayer.foulsPg.toFixed(1)} PF/Sp)`,
      detail: `Direkt im 1-gegen-1 oder Pick-and-Roll attackieren, um frühe Fouls zu ziehen.`,
    });
  }

  if (ftPct != null && ftPct <= 58) {
    hints.push({
      id: 'weak-ft',
      tone: 'opportunity',
      badge: 'FW-Schwäche',
      title: `Unsicher an der Linie (${ftPct}% FW)`,
      detail: `Keine leichten Korbleger zulassen – harte, saubere Fouls unter dem Korb zahlen sich gegen dieses Team statistisch aus.`,
    });
  }

  const homeSplit = teamDetail.homeStanding;
  const awaySplit = teamDetail.awayStanding;

  if (
    homeSplit &&
    awaySplit &&
    homeSplit.games >= 2 &&
    awaySplit.games >= 2
  ) {
    const homeRate = homeSplit.wins / homeSplit.games;
    const awayRate = awaySplit.wins / awaySplit.games;

    if (homeRate - awayRate >= 0.3) {
      hints.push({
        id: 'home-split',
        tone: isTeamHome ? 'danger' : 'opportunity',
        badge: isTeamHome ? 'Heimstark' : 'Auswärtsschwach',
        title: isTeamHome
          ? `Deutlich heimstärker (${homeSplit.wins}-${homeSplit.losses} daheim)`
          : `Auswärts anfälliger (${awaySplit.wins}-${awaySplit.losses} auswärts)`,
        detail: isTeamHome
          ? `In eigener Halle schwer zu schlagen – von Beginn an physisch dagegenhalten.`
          : `Auswärts klar schwächer als zu Hause (${homeSplit.wins}-${homeSplit.losses}). Heimvorteil nutzen!`,
      });
    }
  }

  const streak = teamDetail.records?.currentStreak;

  if (streak && streak.count >= 3) {
    hints.push({
      id: 'streak',
      tone: streak.type === 'W' ? 'info' : 'opportunity',
      badge: streak.type === 'W' ? `${streak.count}S Serie` : `${streak.count}N Serie`,
      title:
        streak.type === 'W'
          ? `Kommt mit ${streak.count} Siegen in Folge`
          : `Steckt in Serie von ${streak.count} Niederlagen`,
      detail:
        streak.type === 'W'
          ? `Hohes Selbstvertrauen – keinen schnellen Start zulassen.`
          : `Früh Druck aufbauen, um Verunsicherung zu nutzen.`,
    });
  }

  return {
    teamId: teamDetail.team.id,
    teamName: teamDetail.team.name,
    opponentName,
    leagueName: teamDetail.league.name,
    kickoffLabel,
    isTeamHome,
    rank: standing?.rank ?? null,
    record: standing ? `${standing.wins}-${standing.losses}` : '–',
    ppg: standing?.ppg ?? 0,
    oppg: standing?.oppg ?? 0,
    diff: standing?.diff ?? 0,
    threePg,
    threePointSharePct,
    ftPct,
    foulsPg,
    topScorers,
    topShooter,
    foulPronePlayer,
    quarterTendency: {
      strongest,
      weakest,
      quarters,
      sampleSize: quarterSample,
    },
    gameplanHints: hints.slice(0, 5),
  };
}

/**
 * Formats a compact, emoji-structured German Scouting Brief ready to paste
 * directly into a team WhatsApp / Signal group chat.
 */
export function formatScoutingBriefWhatsAppText(
  brief: OpponentScoutingBrief,
  shareUrl: string
): string {
  const lines: string[] = [];

  lines.push(`🏀 *SCOUTING-REPORT: ${brief.teamName}*`);
  lines.push(
    `📅 ${brief.kickoffLabel} · ${brief.leagueName}`
  );
  lines.push(
    `📊 Rang ${brief.rank != null ? `#${brief.rank}` : '–'} (${brief.record}) · ${brief.ppg.toFixed(1)} PPG / ${brief.oppg.toFixed(1)} OPPG`
  );

  if (brief.topScorers.length > 0) {
    lines.push('');
    lines.push('🎯 *Top-Gefahrenspieler:*');

    for (const p of brief.topScorers) {
      const num = p.jerseyNo ? `#${p.jerseyNo} ` : '';
      const threeStr = p.threePg >= 0.8 ? ` · ${p.threePg.toFixed(1)} 3er/Sp` : '';
      lines.push(`• ${num}${p.name} – ${p.ppg.toFixed(1)} PPG${threeStr}`);
    }
  }

  if (brief.gameplanHints.length > 0) {
    lines.push('');
    lines.push('📋 *Gameplan-Hinweise:*');

    for (const hint of brief.gameplanHints.slice(0, 4)) {
      const icon =
        hint.tone === 'danger' ? '⚠️' : hint.tone === 'opportunity' ? '✅' : 'ℹ️';

      lines.push(`${icon} *${hint.badge}:* ${hint.title}`);
    }
  }

  if (
    brief.quarterTendency.strongest &&
    brief.quarterTendency.weakest
  ) {
    lines.push('');
    lines.push(
      `⏱️ *Viertel-Muster:* Stark in ${brief.quarterTendency.strongest.label} (${formatSigned(brief.quarterTendency.strongest.diff)}) · Schwach in ${brief.quarterTendency.weakest.label} (${formatSigned(brief.quarterTendency.weakest.diff)})`
    );
  }

  lines.push('');
  lines.push(`🔗 Vollständiger Report: ${shareUrl}`);

  return lines.join('\n');
}
