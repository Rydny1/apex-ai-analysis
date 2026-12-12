// v7 "CONFLUENCE" track record maths. Pure code, no database. Every gated line is logged, BET
// or SKIP; a pick is a line with verdict BET. The 60-pick check (docs: APEX v7 CONFLUENCE brief)
// compares the BET band against the SKIP band inside the same market gate.
import { unitsFor } from './engine/settle-goals';
import type { SettledLine } from './line-stats';

export const GATE_TEST_BETS = 60;
const decided = (r: SettledLine) => r.result === 'win' || r.result === 'loss';

export interface RecordStats {
  picks: number;
  open: number;
  decided: number;
  wins: number;
  hitPct: number | null;
  units: number;
  staked: number;
  roiPct: number | null;
  avgOdds: number | null;
}

function recordOf(rows: SettledLine[]): RecordStats {
  const dec = rows.filter(decided);
  const wins = dec.filter((r) => r.result === 'win').length;
  let units = 0;
  let staked = 0;
  for (const r of rows) {
    if (!r.stake || (r.result !== 'win' && r.result !== 'loss' && r.result !== 'push')) continue;
    const u = unitsFor(r.result, r.stake, r.odds);
    if (u === null) continue;
    units += u;
    if (r.result !== 'push') staked += r.stake;
  }
  const odds = dec.filter((r) => r.odds !== null);
  return {
    picks: rows.length,
    open: rows.filter((r) => r.result === null).length,
    decided: dec.length,
    wins,
    hitPct: dec.length ? (wins / dec.length) * 100 : null,
    units,
    staked,
    roiPct: staked > 0 ? (units / staked) * 100 : null,
    avgOdds: odds.length ? odds.reduce((s, r) => s + (r.odds as number), 0) / odds.length : null,
  };
}

export interface V7Summary {
  overall: RecordStats;
  /** hit rate of BET picks, grouped by vote count: 0, 1, and 2 (2 covers 2 and 3 votes) */
  byVotes: { votes: number; label: string; stats: RecordStats }[];
  /** the gate check: every logged line in the market gate, BET against SKIP */
  gate: { bet: RecordStats; skip: RecordStats; progress: number; settled: number };
  recent: SettledLine[];
  streak: { type: 'win' | 'loss' | null; n: number };
}

// One pick per fixture: if two runs covered the same match, count the newest run only.
export function dedupeFixtures(rows: SettledLine[]): SettledLine[] {
  const latest = new Map<string, SettledLine>();
  for (const r of rows) {
    const f = r.key.split('|')[0];
    const seen = latest.get(f);
    if (!seen || r.runStartedAt > seen.runStartedAt) latest.set(f, r);
  }
  return [...latest.values()];
}

export function summariseV7(rowsRaw: SettledLine[]): V7Summary {
  const rows = dedupeFixtures(rowsRaw);
  const bets = rows.filter((r) => r.verdict === 'BET');
  const skips = rows.filter((r) => r.verdict === 'SKIP');
  const byVotes = [0, 1, 2].map((v) => ({
    votes: v,
    label: v === 2 ? '2+' : String(v),
    stats: recordOf(bets.filter((r) => Math.min(r.votes ?? 0, 2) === v)),
  }));
  const betStats = recordOf(bets);
  const settled = rows.filter(decided).sort((a, b) => (b.kickoff ?? '').localeCompare(a.kickoff ?? ''));
  let streakType: 'win' | 'loss' | null = null;
  let streakN = 0;
  for (const r of settled.filter((r) => r.verdict === 'BET')) {
    if (streakType === null) {
      streakType = r.result as 'win' | 'loss';
      streakN = 1;
    } else if (r.result === streakType) streakN += 1;
    else break;
  }
  return {
    overall: betStats,
    byVotes,
    gate: { bet: betStats, skip: recordOf(skips), progress: Math.min(100, (betStats.decided / GATE_TEST_BETS) * 100), settled: betStats.decided },
    recent: settled.slice(0, 12),
    streak: { type: streakType, n: streakN },
  };
}
