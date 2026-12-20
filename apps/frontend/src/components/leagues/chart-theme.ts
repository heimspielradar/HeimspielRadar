export interface LeagueChartPalette {
  primary: string;
  secondary: string;
  positive: string;
  negative: string;
  accent1: string;
  accent2: string;
  accent3: string;
  text: string;
  textStrong: string;
  grid: string;
  tooltipBg: string;
  tooltipBorder: string;
}

export const TEAM_SERIES_COLORS = [
  '#10b981',
  '#3b82f6',
  '#f97316',
  '#a855f7',
  '#06b6d4',
  '#f59e0b',
  '#ec4899',
  '#84cc16',
  '#6366f1',
  '#14b8a6',
  '#ef4444',
  '#64748b',
] as const;

export function getTeamColor(index: number): string {
  const safeIndex = Math.abs(index) % TEAM_SERIES_COLORS.length;

  return TEAM_SERIES_COLORS[safeIndex];
}

export function getLeagueChartPalette(isDark: boolean): LeagueChartPalette {
  const text = isDark ? '#94a3b8' : '#64748b';
  const textStrong = isDark ? '#f1f5f9' : '#0f172a';
  const grid = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.08)';
  const tooltipBg = isDark ? '#0f172a' : '#ffffff';
  const tooltipBorder = isDark ? '#334155' : '#e2e8f0';

  // Variant A: Sports-App (SofaScore / FotMob aesthetic)
  return {
    primary: '#10b981',
    secondary: '#f97316',
    positive: '#10b981',
    negative: '#ef4444',
    accent1: '#2563eb',
    accent2: '#f97316',
    accent3: '#10b981',
    text,
    textStrong,
    grid,
    tooltipBg,
    tooltipBorder,
  };
}

export type RechartsTooltipMode = 'bar' | 'line' | 'scatter' | 'pie';

export function getRechartsTooltipProps(
  pal: LeagueChartPalette,
  isDark: boolean,
  mode: RechartsTooltipMode = 'bar',
) {
  const cursor =
    mode === 'bar'
      ? { fill: isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.06)' }
      : mode === 'scatter'
        ? { strokeDasharray: '3 3', stroke: pal.text }
        : mode === 'line'
          ? { stroke: pal.text, strokeDasharray: '3 3', strokeOpacity: 0.6 }
          : false;

  return {
    cursor,
    contentStyle: {
      backgroundColor: pal.tooltipBg,
      borderColor: pal.tooltipBorder,
      borderRadius: 10,
      fontSize: 12,
      color: pal.textStrong,
      boxShadow: isDark
        ? '0 10px 25px -5px rgba(0, 0, 0, 0.65)'
        : '0 10px 25px -5px rgba(15, 23, 42, 0.12)',
    },
    labelStyle: {
      color: pal.textStrong,
      fontWeight: 700,
      marginBottom: 4,
    },
    itemStyle: {
      color: pal.textStrong,
      paddingTop: 1,
      paddingBottom: 1,
    },
  };
}
