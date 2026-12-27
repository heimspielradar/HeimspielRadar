import type { OpponentScoutingBrief } from '@heimspielradar/shared-types';

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number
): void {
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);

    return;
  }

  let out = text;

  while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }

  ctx.fillText(`${out}…`, x, y);
}

/**
 * Generates a tactical 1080x1350 (4:5) PNG Scouting Card for WhatsApp / team chats.
 */
export async function generateScoutingCardBlob(
  brief: OpponentScoutingBrief
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;

  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Canvas 2D context is not available');
  }

  // Dark tactical background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT);
  bg.addColorStop(0, '#090d16');
  bg.addColorStop(0.55, '#111827');
  bg.addColorStop(1, '#090d16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Subtle top amber accent bar
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, CARD_WIDTH, 10);

  const pad = 64;
  let y = 78;

  // Header tag
  ctx.fillStyle = '#f59e0b';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('HEIMSPIELRADAR · SCOUTING BRIEF', pad, y);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  drawTruncatedText(ctx, brief.leagueName, CARD_WIDTH - pad, y, 460);
  ctx.textAlign = 'left';

  y += 58;

  // Target team headline
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 54px system-ui, -apple-system, sans-serif';
  drawTruncatedText(ctx, brief.teamName, pad, y, CARD_WIDTH - pad * 2);

  y += 38;
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 25px system-ui, -apple-system, sans-serif';
  drawTruncatedText(
    ctx,
    `vs. ${brief.opponentName} · ${brief.kickoffLabel}`,
    pad,
    y,
    CARD_WIDTH - pad * 2
  );

  y += 42;

  // 4 KPI tiles
  const kpis = [
    {
      label: 'RANG / BILANZ',
      value: `${brief.rank != null ? `#${brief.rank}` : '–'} (${brief.record})`,
      accent: '#f59e0b',
    },
    {
      label: 'PPG / OPPG',
      value: `${brief.ppg.toFixed(1)} / ${brief.oppg.toFixed(1)}`,
      accent: '#38bdf8',
    },
    {
      label: '3ER / SPIEL',
      value: brief.threePg != null ? brief.threePg.toFixed(1) : '–',
      accent: '#a78bfa',
    },
    {
      label: 'FREIWURF %',
      value: brief.ftPct != null ? `${brief.ftPct}%` : '–',
      accent: '#34d399',
    },
  ];

  const tileGap = 18;
  const tileW = (CARD_WIDTH - pad * 2 - tileGap * 3) / 4;
  const tileH = 112;

  kpis.forEach((kpi, idx) => {
    const tx = pad + idx * (tileW + tileGap);
    drawRoundedRect(ctx, tx, y, tileW, tileH, 16);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(kpi.label, tx + 18, y + 36);

    ctx.fillStyle = kpi.accent;
    ctx.font = '800 30px ui-monospace, SFMono-Regular, monospace';
    drawTruncatedText(ctx, kpi.value, tx + 18, y + 84, tileW - 36);
  });

  y += tileH + 46;

  // Top Threat Players
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('TOP-GEFAHRENSPIELER', pad, y);
  y += 22;

  if (brief.topScorers.length === 0) {
    drawRoundedRect(ctx, pad, y, CARD_WIDTH - pad * 2, 82, 16);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    ctx.fillText('Noch keine Einzelspieler-Boxscores für diese Liga geladen.', pad + 24, y + 50);
    y += 106;
  } else {
    for (const player of brief.topScorers.slice(0, 3)) {
      drawRoundedRect(ctx, pad, y, CARD_WIDTH - pad * 2, 78, 16);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.78)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const label = player.jerseyNo ? `#${player.jerseyNo} ${player.name}` : player.name;
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 25px system-ui, -apple-system, sans-serif';
      drawTruncatedText(ctx, label, pad + 24, y + 48, 520);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 26px ui-monospace, SFMono-Regular, monospace';
      const statsStr = `${player.ppg.toFixed(1)} PPG · ${player.threePg.toFixed(1)} 3er · ${player.foulsPg.toFixed(1)} PF`;
      ctx.fillText(statsStr, CARD_WIDTH - pad - 24, y + 48);
      ctx.textAlign = 'left';

      y += 92;
    }
  }

  y += 22;

  // Gameplan Hints
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('GAMEPLAN-HINWEISE', pad, y);
  y += 22;

  const hints = brief.gameplanHints.slice(0, 4);

  if (hints.length === 0) {
    drawRoundedRect(ctx, pad, y, CARD_WIDTH - pad * 2, 82, 16);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    ctx.fillText('Ausgeglichenes Team-Profil – keine extremen Ausreißer.', pad + 24, y + 50);
    y += 104;
  } else {
    for (const hint of hints) {
      const accent =
        hint.tone === 'danger'
          ? '#f43f5e'
          : hint.tone === 'opportunity'
            ? '#10b981'
            : '#38bdf8';

      drawRoundedRect(ctx, pad, y, CARD_WIDTH - pad * 2, 102, 16);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.78)';
      ctx.fill();

      // Left accent bar
      drawRoundedRect(ctx, pad, y, 8, 102, 4);
      ctx.fillStyle = accent;
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.font = '800 18px system-ui, -apple-system, sans-serif';
      ctx.fillText(hint.badge.toUpperCase(), pad + 26, y + 34);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 24px system-ui, -apple-system, sans-serif';
      drawTruncatedText(ctx, hint.title, pad + 26, y + 72, CARD_WIDTH - pad * 2 - 52);

      y += 116;
    }
  }

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('Erstellt mit HeimspielRadar · heimspielradar.app', pad, CARD_HEIGHT - 42);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to encode scouting card PNG'));
      }
    }, 'image/png');
  });
}

export async function shareOrDownloadScoutingCard(
  brief: OpponentScoutingBrief
): Promise<'shared' | 'downloaded'> {
  const blob = await generateScoutingCardBlob(brief);

  const safeName = brief.teamName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const filename = `scouting-${safeName || 'team'}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  const hasWebShare =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.share) &&
    Boolean(navigator.canShare);

  if (hasWebShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        title: `Scouting-Report: ${brief.teamName}`,
        text: `🏀 Scouting-Report für ${brief.teamName} (${brief.leagueName})`,
        files: [file],
      });

      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return 'downloaded';
}
