// v6 track record maths. Pure code, no database. One pick per match; each pick is EDGE (staked),
// T1 or T2 (shown with no stake) or INFO (top lines shown when few picks cleared the bar).
// "Flat" profit = what 1 unit on every pick would have returned. It is a measuring stick, not a bet.
import { unitsFor } from './engine/settle-goals';
import { groupOf, type SettledLine } from './line-stats';

export type Kind = 'EDGE' | 'T1' | 'T2' | 'INFO';
export const EDGE_TEST_BETS = 60;

export const kindOfRow = (r: SettledLine): Kind => (r.isEdge ? 'EDGE' : r.tier === 'T1' ? 'T1' : r.tier === 'T2' ? 'T2' : 'INFO');
const decided = (r: SettledLine) => r.result === 'win' || r.result === 'loss';

export interface KindStats {
  kind: Kind;
  picks: number;
  open: number;
  decided: number;
  wins: number;
  hitPct: number | null;
  saidPct: number | null;
  gapPts: number | null;
  /** profit of 1 unit on every settled pick, in units; null when nothing settled */
  flatUnits: number | null;
  flatRoiPct: number | null;
  avgOdds: number | null;
}

export function kindStats(rows: SettledLine[], kind: Kind): KindStats {
  const mine = rows.filter((r) => kindOfRow(r) === kind);
  const dec = mine.filter(decided);
  const wins = dec.filter((r) => r.result === 'win').length;
  const said = dec.length ? (dec.reduce((s, r) => s + r.pFinal, 0) / dec.length) * 100 : null;
  const hit = dec.length ? (wins / dec.length) * 100 : null;
  let units = 0;
  let priced = 0;
  for (const r of mine) {
    if (r.result !== 'win' && r.result !== 'loss' && r.result !== 'push') continue;
    const u = unitsFor(r.result, 1, r.odds);
    if (u === null) continue;
    units += u;
    if (r.result !== 'push') priced += 1;
  }
  const odds = dec.filter((r) => r.odds !== null);
  return {
    kind,
    picks: mine.length,
    open: mine.filter((r) => r.result === null).length,
    decided: dec.length,
    wins,
    hitPct: hit,
    saidPct: said,
    gapPts: hit !== null && said !== null ? hit - said : null,
    flatUnits: priced > 0 ? units : null,
    flatRoiPct: priced > 0 ? (units / priced) * 100 : null,
    avgOdds: odds.length ? odds.reduce((s, r) => s + (r.odds as number), 0) / odds.length : null,
  };
}

export interface V6Summary {
  kinds: KindStats[];
  all: KindStats;
  /** EDGE staked profit in % of bankroll at 1% a bet */
  edgeProfitPct: number;
  edgeSettled: number;
  edgeProgress: number;
  byMarket: { market: string; t1: KindStats; t2: KindStats }[];
  curve: { at: string; value: number }[];
  recent: SettledLine[];
  streak: { type: 'win' | 'loss' | null; n: number };
  insights: string[];
}

const MARKET_NAME: Record<string, string> = { '1X2': 'Match result', OU: 'Goals over/under 2.5', AH: 'Handicap' };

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

export function summariseV6(rowsRaw: SettledLine[]): V6Summary {
  const rows = dedupeFixtures(rowsRaw);
  const kinds = (['EDGE', 'T1', 'T2', 'INFO'] as Kind[]).map((k) => kindStats(rows, k));
  const all = kindStats(rows.map((r) => ({ ...r, isEdge: false, tier: 'T1' })), 'T1'); // every pick pooled
  all.kind = 'T1';
  const edge = rows.filter((r) => r.isEdge && decided(r)).sort((a, b) => (a.kickoff ?? '').localeCompare(b.kickoff ?? ''));
  const edgeAll = rows.filter((r) => r.isEdge && (decided(r) || r.result === 'push'));
  let edgeProfit = 0;
  for (const r of edgeAll) edgeProfit += unitsFor(r.result as 'win' | 'loss' | 'push', 1, r.odds) ?? 0;
  const curve: V6Summary['curve'] = [];
  let run = 0;
  for (const r of edge) {
    run += unitsFor(r.result as 'win' | 'loss', 1, r.odds) ?? 0;
    curve.push({ at: r.kickoff ?? '', value: run });
  }
  const markets = [...new Set(rows.map((r) => r.market))].sort();
  const byMarket = markets.map((m) => ({
    market: MARKET_NAME[m] ?? groupOf(m),
    t1: kindStats(rows.filter((r) => r.market === m), 'T1'),
    t2: kindStats(rows.filter((r) => r.market === m), 'T2'),
  }));
  const settled = rows.filter(decided).sort((a, b) => (b.kickoff ?? '').localeCompare(a.kickoff ?? ''));
  let streakType: 'win' | 'loss' | null = null;
  let streakN = 0;
  for (const r of settled) {
    if (streakType === null) { streakType = r.result as 'win' | 'loss'; streakN = 1; } else if (r.result === streakType) streakN += 1; else break;
  }
  const [edgeK, t1, t2] = kinds;
  const insights: string[] = [];
  if (t1.decided >= 10 && t1.hitPct !== null && t1.saidPct !== null) insights.push(`T1 said ${t1.saidPct.toFixed(0)}% and hit ${t1.hitPct.toFixed(0)}% over ${t1.decided} picks.`);
  if (t2.decided >= 10 && t2.hitPct !== null && t2.saidPct !== null) insights.push(`T2 said ${t2.saidPct.toFixed(0)}% and hit ${t2.hitPct.toFixed(0)}% over ${t2.decided} picks.`);
  if (t1.decided >= 10 && t2.decided >= 10 && t1.hitPct !== null && t2.hitPct !== null) insights.push(t1.hitPct > t2.hitPct ? 'T1 hits more often than T2, as it should.' : 'T2 is hitting as often as T1 or more: the 80% line is not separating anything yet.');
  if (edgeK.decided > 0) insights.push(`EDGE: ${edgeK.decided} of ${EDGE_TEST_BETS} test bets settled.`);
  return {
    kinds,
    all: { ...all, kind: 'T1' },
    edgeProfitPct: edgeProfit,
    edgeSettled: edgeK.decided,
    edgeProgress: Math.min(100, (edgeK.decided / EDGE_TEST_BETS) * 100),
    byMarket,
    curve,
    recent: settled.slice(0, 12),
    streak: { type: streakType, n: streakN },
    insights,
  };
}
