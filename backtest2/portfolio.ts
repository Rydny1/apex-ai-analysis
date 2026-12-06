// Slips and staking simulator (DECISIONS.md D5 and D6).
import { Line, windowKey, longestLosingRun } from './lib';

export interface Cand { l: Line; edge: boolean; tier: "T1" | "T2" | "E"; pOverride?: number }
export interface SimOut { growth: number; maxDD: number; runBets: number; runWindows: number; bets: number; windows: number; skipped: number; finalBank: number; hit: number; roiOnStaked: number; curve: { w: string; bank: number }[] }

const stakeFlat = (c: Cand) => (c.edge ? 0.02 : c.tier === 'T1' ? 0.015 : 0.01);
const stakeKelly = (c: Cand) => { const p = c.pOverride ?? c.l.pc ?? c.l.p, o = c.l.odds; const k = (0.25 * (p * o - 1)) / (o - 1); return k < 0.0025 ? 0 : Math.min(0.02, k); };

export function simulate(cands: Cand[], mode: 'flat' | 'kelly', opts: { cap?: number; stopDD?: number } = {}): SimOut {
  const cap = opts.cap ?? 0.06, stopDD = opts.stopDD ?? 0.1;
  const byW = new Map<string, Cand[]>();
  for (const c of cands) { const w = windowKey(c.l.m); (byW.get(w) ?? byW.set(w, []).get(w)!).push(c); }
  const keys = [...byW.keys()].sort((a, b) => parseInt(a) - parseInt(b) || (a.endsWith('T') ? -1 : 1));
  let bank = 100, high = 100, maxDD = 0, weekOpen = 100, weekAnchor = -1;
  let bets = 0, windows = 0, skipped = 0, hits = 0, dec = 0, staked = 0, pnl = 0; const curve: SimOut['curve'] = [];
  const winPnl: { profit: number }[] = []; const betSeq: { profit: number }[] = [];
  for (const w of keys) {
    const anchor = parseInt(w); const isT = w.endsWith('T');
    const monday = isT ? anchor : anchor - 3; // week = Tue-Mon, T window anchor is Tuesday
    if (monday !== weekAnchor) { weekAnchor = monday; weekOpen = bank; }
    if (!isT && bank < weekOpen * (1 - stopDD)) { skipped++; continue; }
    const open = bank; let ddBank = bank;
    const ranked = [...byW.get(w)!].sort((a, b) => (a.edge === b.edge ? (b.l.pc ?? b.l.p) - (a.l.pc ?? a.l.p) : a.edge ? -1 : 1));
    let used = 0, wp = 0; const taken: { c: Cand; f: number }[] = [];
    for (const c of ranked) { const f = mode === 'flat' ? stakeFlat(c) : stakeKelly(c); if (f <= 0) continue; if (used + f > cap + 1e-12) break; used += f; taken.push({ c, f }); }
    for (const { c, f } of taken.sort((a, b) => a.c.l.m.ms - b.c.l.m.ms)) {
      const s = open * f; const p = s * c.l.profit; wp += p; staked += s; bets++; betSeq.push({ profit: c.l.profit }); ddBank += p; high = Math.max(high, ddBank); maxDD = Math.max(maxDD, (high - ddBank) / high);
      if (c.l.win !== null) { dec++; if (c.l.win === 1) hits++; }
    }
    if (taken.length) { windows++; winPnl.push({ profit: wp }); }
    bank += wp; pnl += wp; curve.push({ w, bank });
  }
  return { growth: bank / 100 - 1, maxDD, runBets: longestLosingRun(betSeq), runWindows: longestLosingRun(winPnl), bets, windows, skipped, finalBank: bank, hit: dec ? hits / dec : NaN, roiOnStaked: staked ? pnl / staked : NaN, curve };
}
