// Stage 2 of every experiment: blend with the bookie, pick bets, settle, stake and score.
// Pure functions over the stage 1 predictions. Nothing here predicts anything.
import { lineKey } from '../../src/lib/data/odds';
import { settleGoalLine, type LineResult } from '../../src/lib/engine/settle-goals';
import { tierOf } from '../../src/lib/engine/pipeline/tiering';
import { groupOf } from '../../src/lib/line-stats';
import type { Match } from './data';
import { pinnacleClosing } from './odds';
import type { PredLine, Prediction } from './model';

export type Outcome = LineResult; // 'win' | 'loss' | 'push'

export interface BlendConfig {
  mode: 'linear' | 'logit';
  weights: Record<string, number>; // weight on APEX per market group
  defaultWeight: number;
}
export type PickRule = 'a' | 'b' | 'c';
export interface PickConfig {
  rule: PickRule;
  minEdge: number; // extra EV needed (rule b), 0 = just positive
}
export type Staking = 'flat' | 'kelly';

export type PriceSource = 'b365' | 'best';

export interface EvalConfig {
  price: PriceSource; // the price bets are placed at: Bet365 pre-match, or the best pre-match price across bookmakers
  blend: BlendConfig;
  pick: PickConfig;
  staking: Staking;
}

export const DEFAULT_EVAL: EvalConfig = {
  price: 'b365',
  blend: { mode: 'linear', weights: {}, defaultWeight: 0.6 },
  pick: { rule: 'a', minEdge: 0 },
  staking: 'flat',
};

export interface LineRec {
  match: Match;
  market: string;
  line: number | null;
  side: string;
  label: string;
  group: string;
  p: number; // final probability
  pApex: number;
  pBookie: number | null;
  odds: number | null;
  outcome: Outcome | null;
}

// ---- settlement ---------------------------------------------------------------------------

function cmp(value: number, line: number, side: string): Outcome {
  if (value === line) return 'push';
  return (side === 'over') === value > line ? 'win' : 'loss';
}

export function settle(m: Match, l: { market: string; line: number | null; side: string }): Outcome | null {
  const goals = settleGoalLine(l, { home: m.hg, away: m.ag });
  if (goals !== null) return goals;
  const stat = l.market.startsWith('CRN') ? ([m.hc, m.ac] as const) : l.market.startsWith('SOT') ? ([m.hst, m.ast] as const) : null;
  if (stat === null || stat[0] === null || stat[1] === null) return null;
  const [h, a] = stat;
  if (l.market.endsWith('_OU')) return l.line === null ? null : cmp(h + a, l.line, l.side);
  if (l.market.endsWith('_TT_HOME')) return l.line === null ? null : cmp(h, l.line, l.side);
  if (l.market.endsWith('_TT_AWAY')) return l.line === null ? null : cmp(a, l.line, l.side);
  if (l.market.endsWith('_WIN')) return (l.side === 'home' ? h > a : a > h) ? 'win' : 'loss'; // a tie is not a win
  return null;
}

// ---- blending -----------------------------------------------------------------------------

const clip = (p: number) => Math.min(1 - 1e-6, Math.max(1e-6, p));
const logit = (p: number) => Math.log(clip(p) / (1 - clip(p)));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export function blendP(pApex: number, pBookie: number | null, w: number, mode: BlendConfig['mode']): number {
  if (pBookie === null) return pApex;
  if (mode === 'linear') return w * pApex + (1 - w) * pBookie;
  return sigmoid(w * logit(pApex) + (1 - w) * logit(pBookie));
}

export function weightFor(cfg: BlendConfig, group: string): number {
  return cfg.weights[group] ?? cfg.defaultWeight;
}

export function toRecords(preds: Prediction[], blend: BlendConfig, price: PriceSource = 'b365'): LineRec[] {
  const out: LineRec[] = [];
  for (const pr of preds) {
    for (const l of pr.lines) {
      const group = groupOf(l.market);
      const p = blendP(l.pApex, l.pBookie, weightFor(blend, group), blend.mode);
      out.push({ match: pr.match, market: l.market, line: l.line, side: l.side, label: l.label, group, p, pApex: l.pApex, pBookie: l.pBookie, odds: price === 'best' ? l.oddsBest : l.odds, outcome: settle(pr.match, l) });
    }
  }
  if (blend.mode === 'logit') renormalise1X2(out);
  return out;
}

// The logit blend is applied to each outcome alone, so the three 1X2 probabilities no longer add to 1.
function renormalise1X2(recs: LineRec[]) {
  const trio = new Map<string, LineRec[]>();
  for (const r of recs) if (r.market === '1X2' && r.pBookie !== null) trio.set(r.match.id, [...(trio.get(r.match.id) ?? []), r]);
  for (const t of trio.values()) {
    const sum = t.reduce((s, r) => s + r.p, 0);
    if (t.length === 3 && sum > 0) for (const r of t) r.p /= sum;
  }
}

// Markets that have a real price in the files.
const PRICED = new Set(['1X2', 'OU', 'AH', 'DNB']);
export const isBettable = (r: LineRec): boolean => r.odds !== null && r.pBookie !== null && PRICED.has(r.market) && (r.market !== 'OU' || r.line === 2.5);

// ---- pick rules (spec section 4.4) ---------------------------------------------------------

export function chooseBet(cands: LineRec[], pick: PickConfig): LineRec | null {
  let best: LineRec | null = null;
  let bestScore = -Infinity;
  for (const r of cands) {
    const odds = r.odds as number;
    const ev = r.p * odds - 1;
    let score: number;
    if (pick.rule === 'a') {
      if (tierOf(r.p) === 'TRACKED' || odds < 1.25) continue;
      score = r.p;
    } else if (pick.rule === 'b') {
      if (odds < 1.45 || odds > 2.0 || r.p < 0.6 || ev <= pick.minEdge) continue;
      score = ev;
    } else {
      if (odds < 1.2 || odds > 1.45 || r.p < 0.8) continue;
      score = r.p;
    }
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}

export interface Bet {
  rec: LineRec;
  stakePct: number; // % of the bankroll at the start of the day
  profitPct: number; // % of the START bankroll... see simulate()
  outcome: Outcome;
  closeOdds: number | null; // Pinnacle closing odds for the same selection
}

export function selectBets(records: LineRec[], pick: PickConfig): LineRec[] {
  const byMatch = new Map<string, LineRec[]>();
  for (const r of records) {
    if (!isBettable(r)) continue;
    const list = byMatch.get(r.match.id) ?? [];
    list.push(r);
    byMatch.set(r.match.id, list);
  }
  const out: LineRec[] = [];
  for (const list of byMatch.values()) {
    const b = chooseBet(list, pick);
    if (b && b.outcome !== null) out.push(b);
  }
  return out.sort((x, y) => x.match.kickoffMs - y.match.kickoffMs || x.match.id.localeCompare(y.match.id));
}

export function closingOddsFor(r: LineRec): number | null {
  const ps = pinnacleClosing(r.match).get(lineKey(r.market, r.line, r.side));
  return ps ? ps.odds : null;
}

// ---- staking ------------------------------------------------------------------------------

export interface SimResult {
  n: number;
  wins: number;
  losses: number;
  pushes: number;
  hitRatePct: number | null;
  staked: number;
  profit: number;
  roiPct: number | null;
  growthPct: number; // % growth of a 100 bankroll
  finalBankroll: number;
  longestLosingRun: number;
  placed: number; // bets actually staked (Kelly can decide to place none)
  busted: boolean; // the bankroll reached 0 and betting stopped
  maxDrawdownPct: number;
  path: { t: number; bankroll: number }[];
}

const DAY_MS = 86_400_000;

// Flat: 2% of the STARTING bankroll per bet. Kelly: quarter Kelly capped at 2% of the CURRENT bankroll.
// Stakes on one day are sized from the bankroll at the start of that day (nothing from same-day results).
export function simulate(bets: LineRec[], staking: Staking, start = 100): SimResult {
  let bankroll = start;
  let peak = start;
  let maxDd = 0;
  let wins = 0;
  let losses = 0;
  let pushes = 0;
  let staked = 0;
  let run = 0;
  let longest = 0;
  let placed = 0;
  let busted = false;
  let nominalProfit = 0;
  const path: { t: number; bankroll: number }[] = [];
  const byDay = new Map<number, LineRec[]>();
  for (const b of bets) {
    const d = Math.floor(b.match.kickoffMs / DAY_MS);
    const list = byDay.get(d) ?? [];
    list.push(b);
    byDay.set(d, list);
  }
  for (const d of [...byDay.keys()].sort((a, b) => a - b)) {
    const base = bankroll;
    let delta = 0;
    for (const b of byDay.get(d) as LineRec[]) {
      const odds = b.odds as number;
      let stake: number;
      if (staking === 'flat') stake = 0.02 * start;
      else {
        const f = (0.25 * (b.p * odds - 1)) / (odds - 1);
        stake = Math.max(0, Math.min(0.02, f)) * base;
      }
      if (stake <= 0) continue;
      placed++;
      // hit rate, ROI and losing runs count EVERY bet at its nominal stake; only the bankroll path stops at 0
      const live = bankroll + delta > 0;
      if (!live) busted = true;
      const real = live ? Math.min(stake, bankroll + delta) : 0;
      if (b.outcome === 'win') {
        delta += real * (odds - 1);
        wins++;
        run = 0;
        staked += stake;
        nominalProfit += stake * (odds - 1);
      } else if (b.outcome === 'loss') {
        delta -= real;
        losses++;
        run++;
        longest = Math.max(longest, run);
        staked += stake;
        nominalProfit -= stake;
      } else pushes++;
    }
    bankroll += delta;
    peak = Math.max(peak, bankroll);
    maxDd = Math.max(maxDd, (peak - bankroll) / peak);
    path.push({ t: d * DAY_MS, bankroll });
  }
  const decided = wins + losses;
  return {
    n: bets.length,
    wins,
    losses,
    pushes,
    hitRatePct: decided > 0 ? (wins / decided) * 100 : null,
    staked,
    profit: nominalProfit,
    roiPct: staked > 0 ? (nominalProfit / staked) * 100 : null,
    growthPct: ((bankroll - start) / start) * 100,
    finalBankroll: bankroll,
    longestLosingRun: longest,
    placed,
    busted,
    maxDrawdownPct: maxDd * 100,
    path,
  };
}

// ---- accuracy and calibration -------------------------------------------------------------

export interface Band {
  label: string;
  from: number;
  to: number;
  n: number;
  predicted: number | null;
  actual: number | null;
  gap: number | null; // actual - predicted, in points
}

export function calibration(items: { p: number; hit: boolean }[]): Band[] {
  const bands: Band[] = [];
  for (let i = 0; i < 10; i++) {
    const from = i / 10;
    const to = (i + 1) / 10;
    const rows = items.filter((x) => x.p >= from && (i === 9 ? x.p <= 1 : x.p < to));
    const n = rows.length;
    const predicted = n ? (rows.reduce((s, x) => s + x.p, 0) / n) * 100 : null;
    const actual = n ? (rows.filter((x) => x.hit).length / n) * 100 : null;
    bands.push({ label: `${i * 10}-${(i + 1) * 10}%`, from, to, n, predicted, actual, gap: predicted !== null && actual !== null ? actual - predicted : null });
  }
  return bands;
}

export interface CalVerdict {
  pass: boolean;
  testedBands: number;
  worstGap: number | null;
  detail: string;
}

/** Spec section 6: every band with 100+ items within 3 points. No band with 100+ items = cannot pass. */
export function calibrationVerdict(bands: Band[], minN = 100, tol = 3): CalVerdict {
  const tested = bands.filter((b) => b.n >= minN && b.gap !== null);
  if (tested.length === 0) return { pass: false, testedBands: 0, worstGap: null, detail: 'no band has 100+ items' };
  const worst = tested.reduce((w, b) => (Math.abs(b.gap as number) > Math.abs(w) ? (b.gap as number) : w), 0);
  const failed = tested.filter((b) => Math.abs(b.gap as number) > tol);
  return { pass: failed.length === 0, testedBands: tested.length, worstGap: worst, detail: failed.length ? `off in ${failed.map((b) => b.label).join(', ')}` : 'all tested bands within 3 points' };
}

// One item per match and market for the accuracy comparison. 1X2 is 3-way, OU 2.5 and AH main line 2-way.
export interface AccItem {
  match: Match;
  market: string;
  pFinal: number;
  pApex: number;
  pBookie: number;
  pPinnacle: number | null;
}

export function accuracyItems(records: LineRec[]): AccItem[] {
  const out: AccItem[] = [];
  const byMatch = new Map<string, LineRec[]>();
  for (const r of records) {
    if (r.pBookie === null || r.outcome === null || !(r.market === '1X2' || (r.market === 'OU' && r.line === 2.5) || r.market === 'AH' || r.market === 'DNB')) continue;
    const list = byMatch.get(r.match.id) ?? [];
    list.push(r);
    byMatch.set(r.match.id, list);
  }
  for (const list of byMatch.values()) {
    const m = list[0].match;
    const ps = pinnacleClosing(m);
    const pickOne = (sel: LineRec | undefined, key: string, market: string) => {
      if (!sel) return;
      out.push({ match: m, market, pFinal: sel.p, pApex: sel.pApex, pBookie: sel.pBookie as number, pPinnacle: ps.get(key)?.p ?? null });
    };
    // 1X2: score the probability given to what actually happened
    const x = list.filter((r) => r.market === '1X2');
    if (x.length === 3) {
      const win = x.find((r) => r.outcome === 'win');
      if (win) pickOne(win, lineKey('1X2', null, win.side), '1X2');
    }
    // OU 2.5 and the AH line: the "over" / "home" side is scored, the other is its mirror
    const ou = list.find((r) => r.market === 'OU' && r.side === 'over');
    if (ou && ou.outcome !== 'push') out.push({ match: m, market: 'OU2.5', pFinal: ou.outcome === 'win' ? ou.p : 1 - ou.p, pApex: ou.outcome === 'win' ? ou.pApex : 1 - ou.pApex, pBookie: ou.outcome === 'win' ? (ou.pBookie as number) : 1 - (ou.pBookie as number), pPinnacle: (() => { const q = ps.get(lineKey('OU', 2.5, 'over')); return q ? (ou.outcome === 'win' ? q.p : 1 - q.p) : null; })() });
    const ah = list.find((r) => (r.market === 'AH' || r.market === 'DNB') && r.side === 'home');
    if (ah && ah.outcome !== 'push') {
      const key = lineKey(ah.market, ah.market === 'DNB' ? null : ah.line, 'home');
      const q = ps.get(key);
      out.push({ match: m, market: 'AH', pFinal: ah.outcome === 'win' ? ah.p : 1 - ah.p, pApex: ah.outcome === 'win' ? ah.pApex : 1 - ah.pApex, pBookie: ah.outcome === 'win' ? (ah.pBookie as number) : 1 - (ah.pBookie as number), pPinnacle: q ? (ah.outcome === 'win' ? q.p : 1 - q.p) : null });
    }
  }
  return out;
}

export const meanLogLoss = (ps: number[]): number => (ps.length ? ps.reduce((s, p) => s - Math.log(clip(p)), 0) / ps.length : NaN);

export interface AccuracyResult {
  n: number;
  apexBlend: number;
  apexOnly: number;
  bookie: number;
  nPinnacle: number;
  pinnacle: number | null; // log loss of Pinnacle closing on the same items
  bookieOnPinnacleItems: number | null;
  blendOnPinnacleItems: number | null;
  byMarket: Record<string, { n: number; apexBlend: number; bookie: number }>;
}

export function accuracy(items: AccItem[]): AccuracyResult {
  const withPs = items.filter((i) => i.pPinnacle !== null);
  const byMarket: AccuracyResult['byMarket'] = {};
  for (const mk of ['1X2', 'OU2.5', 'AH']) {
    const sub = items.filter((i) => i.market === mk);
    byMarket[mk] = { n: sub.length, apexBlend: meanLogLoss(sub.map((i) => i.pFinal)), bookie: meanLogLoss(sub.map((i) => i.pBookie)) };
  }
  return {
    n: items.length,
    apexBlend: meanLogLoss(items.map((i) => i.pFinal)),
    apexOnly: meanLogLoss(items.map((i) => i.pApex)),
    bookie: meanLogLoss(items.map((i) => i.pBookie)),
    nPinnacle: withPs.length,
    pinnacle: withPs.length ? meanLogLoss(withPs.map((i) => i.pPinnacle as number)) : null,
    bookieOnPinnacleItems: withPs.length ? meanLogLoss(withPs.map((i) => i.pBookie)) : null,
    blendOnPinnacleItems: withPs.length ? meanLogLoss(withPs.map((i) => i.pFinal)) : null,
    byMarket,
  };
}

// ---- beating the closing price --------------------------------------------------------------

export interface CloseResult {
  n: number;
  avgPickOdds: number | null;
  avgCloseOdds: number | null;
  clvPct: number | null;
  beats: boolean;
}

export function closeComparison(bets: LineRec[]): CloseResult {
  const pairs = bets.map((b) => ({ odds: b.odds as number, close: closingOddsFor(b) })).filter((x): x is { odds: number; close: number } => x.close !== null);
  if (pairs.length === 0) return { n: 0, avgPickOdds: null, avgCloseOdds: null, clvPct: null, beats: false };
  const avgPick = pairs.reduce((s, x) => s + x.odds, 0) / pairs.length;
  const avgClose = pairs.reduce((s, x) => s + x.close, 0) / pairs.length;
  const clv = (pairs.reduce((s, x) => s + (x.odds / x.close - 1), 0) / pairs.length) * 100;
  return { n: pairs.length, avgPickOdds: avgPick, avgCloseOdds: avgClose, clvPct: clv, beats: avgPick > avgClose };
}

// ---- one season, all numbers -----------------------------------------------------------------

export interface SeasonResult {
  season: string;
  matches: number;
  picks: SimResult;
  alt: SimResult; // the other staking method
  pickCalibration: Band[];
  pickCalVerdict: CalVerdict;
  accuracy: AccuracyResult;
  close: CloseResult;
  corners: { bands: Band[]; verdict: CalVerdict };
  sot: { bands: Band[]; verdict: CalVerdict };
  lineCalibration: Band[]; // all priced lines, both sides
  byMarket: Record<string, { n: number; hitPct: number | null; roiPct: number | null; profit: number }>;
  byOdds: Record<string, { n: number; hitPct: number | null; roiPct: number | null; profit: number }>;
}

const ODDS_BANDS: [number, number, string][] = [[1.2, 1.45, '1.20-1.45'], [1.45, 1.75, '1.45-1.75'], [1.75, 2.0, '1.75-2.00'], [2.0, 2.5, '2.00-2.50'], [2.5, 99, '2.50+']];

function breakdown(bets: LineRec[], keyOf: (b: LineRec) => string | null) {
  const out: Record<string, { n: number; wins: number; losses: number; staked: number; profit: number }> = {};
  for (const b of bets) {
    const k = keyOf(b);
    if (!k) continue;
    const o = (out[k] = out[k] ?? { n: 0, wins: 0, losses: 0, staked: 0, profit: 0 });
    const odds = b.odds as number;
    o.n++;
    if (b.outcome === 'win') {
      o.wins++;
      o.staked += 2;
      o.profit += 2 * (odds - 1);
    } else if (b.outcome === 'loss') {
      o.losses++;
      o.staked += 2;
      o.profit -= 2;
    }
  }
  const res: Record<string, { n: number; hitPct: number | null; roiPct: number | null; profit: number }> = {};
  for (const [k, o] of Object.entries(out)) res[k] = { n: o.n, hitPct: o.wins + o.losses ? (o.wins / (o.wins + o.losses)) * 100 : null, roiPct: o.staked ? (o.profit / o.staked) * 100 : null, profit: o.profit };
  return res;
}

export function scoreSeason(season: string, records: LineRec[], cfg: EvalConfig): SeasonResult {
  const inSeason = records.filter((r) => r.match.season === season);
  const bets = selectBets(inSeason, cfg.pick);
  const picks = simulate(bets, cfg.staking);
  const alt = simulate(bets, cfg.staking === 'flat' ? 'kelly' : 'flat');
  const pickCal = calibration(bets.filter((b) => b.outcome !== 'push').map((b) => ({ p: b.p, hit: b.outcome === 'win' })));
  const stat = (prefix: string) => {
    // one side per line: the other side is its mirror image and would count the same event twice
    const rows = inSeason.filter((r) => r.market.startsWith(prefix) && (r.side === 'over' || r.side === 'home') && r.outcome !== null && r.outcome !== 'push');
    const bands = calibration(rows.map((r) => ({ p: r.p, hit: r.outcome === 'win' })));
    return { bands, verdict: calibrationVerdict(bands) };
  };
  const priced = inSeason.filter((r) => isBettable(r) && r.outcome !== null && r.outcome !== 'push');
  return {
    season,
    matches: new Set(inSeason.map((r) => r.match.id)).size,
    picks,
    alt,
    pickCalibration: pickCal,
    pickCalVerdict: calibrationVerdict(pickCal),
    accuracy: accuracy(accuracyItems(inSeason)),
    close: closeComparison(bets),
    corners: stat('CRN'),
    sot: stat('SOT'),
    lineCalibration: calibration(priced.map((r) => ({ p: r.p, hit: r.outcome === 'win' }))),
    byMarket: breakdown(bets, (b) => (b.market === 'DNB' ? 'AH' : b.market === 'OU' ? 'OU2.5' : b.market)),
    byOdds: breakdown(bets, (b) => ODDS_BANDS.find(([lo, hi]) => (b.odds as number) >= lo && (b.odds as number) < hi)?.[2] ?? null),
  };
}

// Seeded generator so any bootstrap gives the same numbers every run (spec section 3.7).
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type { PredLine };
