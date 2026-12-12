// Track record and calibration maths over settled ladder lines (spec section 4). Pure code.
// A "pick" is a line with verdict BET. Calibration looks at every shown line (T1 and T2),
// picked or not: that is where the sample size comes from.
import { unitsFor } from './engine/settle-goals';

export type Outcome = 'win' | 'loss' | 'push' | 'void';

export interface SettledLine {
  /** fixture + market + line + side: the same line from two runs is one line */
  key: string;
  runStartedAt: string;
  market: string;
  tier: string | null;
  verdict: 'BET' | 'SKIP' | null;
  stake: number | null;
  odds: number | null;
  pFinal: number;
  result: Outcome | null;
  /** v6 extras */
  isEdge?: boolean;
  match?: string;
  kickoff?: string;
  label?: string;
  /** v7 extras: the vote count (0-3) and the trap tags found on this line */
  votes?: number | null;
  trapTags?: string[];
}

export const MARKET_GROUPS: Record<string, string> = {
  '1X2': 'Match result',
  DC: 'Match result',
  DNB: 'Match result',
  AH: 'Match result',
  WIN_O15: 'Result and goals',
  WIN_BTTS: 'Result and goals',
  OU: 'Goals',
  TT_HOME: 'Goals',
  TT_AWAY: 'Goals',
  BTTS: 'Goals',
};
export const groupOf = (market: string): string => MARKET_GROUPS[market] ?? (market.startsWith('CRN') ? 'Corners' : market.startsWith('SOT') ? 'Shots on target' : 'Other');

// The same fixture can be analysed in more than one run. Count each line once, from the newest run.
export function dedupeLatest(rows: SettledLine[]): SettledLine[] {
  const latest = new Map<string, SettledLine>();
  for (const r of rows) {
    const seen = latest.get(r.key);
    if (!seen || r.runStartedAt > seen.runStartedAt) latest.set(r.key, r);
  }
  return [...latest.values()];
}

export interface HitRecord {
  wins: number;
  losses: number;
  pushes: number;
  decided: number;
  hitRatePct: number | null;
}

export function hitRecord(rows: SettledLine[]): HitRecord {
  const wins = rows.filter((r) => r.result === 'win').length;
  const losses = rows.filter((r) => r.result === 'loss').length;
  const pushes = rows.filter((r) => r.result === 'push').length;
  const decided = wins + losses;
  return { wins, losses, pushes, decided, hitRatePct: decided > 0 ? (wins / decided) * 100 : null };
}

export interface UnitsSummary {
  units: number;
  staked: number;
  roiPct: number | null;
  /** picks that won but had no recorded price, so their profit is not counted */
  unpriced: number;
}

// Units only count lines that were backed with a price: no price, no profit figure.
export function unitsSummary(rows: SettledLine[]): UnitsSummary {
  let units = 0;
  let staked = 0;
  let unpriced = 0;
  for (const r of rows) {
    if (r.verdict !== 'BET' || !r.stake || (r.result !== 'win' && r.result !== 'loss' && r.result !== 'push')) continue;
    const u = unitsFor(r.result, r.stake, r.odds);
    if (u === null) {
      unpriced += 1;
      continue;
    }
    units += u;
    if (r.result !== 'push') staked += r.stake;
  }
  return { units, staked, roiPct: staked > 0 ? (units / staked) * 100 : null, unpriced };
}

export interface CalibrationBucket {
  label: string;
  from: number;
  to: number;
  n: number;
  predictedPct: number | null;
  actualPct: number | null;
}

const BUCKETS: [number, number, string][] = [
  [0.6, 0.7, '60-70%'],
  [0.7, 0.8, '70-80%'],
  [0.8, 0.9, '80-90%'],
  [0.9, 1.0001, '90%+'],
];

export function calibration(rows: SettledLine[]): CalibrationBucket[] {
  const decided = rows.filter((r) => r.result === 'win' || r.result === 'loss');
  return BUCKETS.map(([from, to, label]) => {
    const inBucket = decided.filter((r) => r.pFinal >= from && r.pFinal < to);
    const n = inBucket.length;
    return {
      label,
      from,
      to,
      n,
      predictedPct: n > 0 ? (inBucket.reduce((s, r) => s + r.pFinal, 0) / n) * 100 : null,
      actualPct: n > 0 ? (inBucket.filter((r) => r.result === 'win').length / n) * 100 : null,
    };
  });
}

export interface TrackSummary {
  picks: HitRecord & UnitsSummary & { open: number };
  byTier: { tier: string; shown: HitRecord; picks: HitRecord }[];
  byGroup: { group: string; shown: HitRecord; picks: HitRecord; units: number }[];
  calibration: CalibrationBucket[];
  calibrationByGroup: { group: string; buckets: CalibrationBucket[] }[];
  settledLines: number;
}

export function summarise(rowsRaw: SettledLine[]): TrackSummary {
  const rows = dedupeLatest(rowsRaw);
  const shown = rows.filter((r) => r.tier === 'T1' || r.tier === 'T2');
  const picks = rows.filter((r) => r.verdict === 'BET');
  const groups = [...new Set(shown.map((r) => groupOf(r.market)))].sort();
  return {
    picks: { ...hitRecord(picks), ...unitsSummary(picks), open: picks.filter((r) => r.result === null).length },
    byTier: ['T1', 'T2'].map((tier) => ({ tier, shown: hitRecord(shown.filter((r) => r.tier === tier)), picks: hitRecord(picks.filter((r) => r.tier === tier)) })),
    byGroup: groups.map((group) => ({
      group,
      shown: hitRecord(shown.filter((r) => groupOf(r.market) === group)),
      picks: hitRecord(picks.filter((r) => groupOf(r.market) === group)),
      units: unitsSummary(picks.filter((r) => groupOf(r.market) === group)).units,
    })),
    calibration: calibration(shown),
    calibrationByGroup: groups.map((group) => ({ group, buckets: calibration(shown.filter((r) => groupOf(r.market) === group)) })),
    settledLines: shown.filter((r) => r.result === 'win' || r.result === 'loss').length,
  };
}
