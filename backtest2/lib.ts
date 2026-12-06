// Backtest 2 library: data loader, de-vig, recalibration, settlement, stats.
// Sandbox rules (docs/BACKTEST_SPEC.md section 3): no network, no keys. Reads only backtest2/data/raw.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

export const TOP = ['E0', 'E1', 'SP1', 'I1', 'D1', 'F1', 'N1', 'P1'] as const;
export const LOWER = ['E2', 'E3', 'SC0', 'SC1', 'D2', 'I2', 'SP2', 'F2', 'B1', 'G1', 'T1'] as const;
export const TUNE = ['1617', '1718', '1819', '2122'];
export const VALID = ['2223', '2324', '2425'];
export const SEEN = ['2526', '2627'];
export type Era = 'tune' | 'valid' | 'seen';
export const eraOf = (s: string): Era => { if (TUNE.includes(s)) return 'tune'; if (VALID.includes(s)) return 'valid'; if (SEEN.includes(s)) return 'seen'; throw new Error('unknown season ' + s); };
const RAW = path.join(__dirname, 'data', 'raw');

export interface Triple { h: number; d: number; a: number }
export interface Pair { o: number; u: number }
export interface Match {
  id: string; season: string; era: Era; league: string; group: 'top' | 'lower';
  day: number; // days since epoch (UTC)
  ms: number; home: string; away: string; hg: number; ag: number;
  x12?: Triple; x12max?: Triple; ou?: Pair; oumax?: Pair;
  ah?: { line: number; h: number; a: number };
  c12?: Triple; // Pinnacle closing 1X2 (benchmark only)
  cou?: Pair; // Pinnacle closing over/under (benchmark only)
}

const num = (v: string | undefined) => { if (v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const od = (v: string | undefined) => { const n = num(v); return n !== null && n > 1 ? n : null; };

export function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lines.length) return [];
  const head = lines[0].split(',');
  return lines.slice(1).map((l) => { const c = l.split(','); const r: Record<string, string> = {}; head.forEach((h, i) => (r[h] = c[i] ?? '')); return r; });
}

function pickTriple(r: Record<string, string>, sets: string[][]): Triple | undefined {
  for (const s of sets) { const h = od(r[s[0]]), d = od(r[s[1]]), a = od(r[s[2]]); if (h && d && a) { const ov = 1 / h + 1 / d + 1 / a; if (ov >= 1.0 && ov <= 1.2) return { h, d, a }; } }
  return undefined;
}
function pickPair(r: Record<string, string>, sets: string[][], maxOv = 1.15): Pair | undefined {
  for (const s of sets) { const o = od(r[s[0]]), u = od(r[s[1]]); if (o && u) { const ov = 1 / o + 1 / u; if (ov >= 1.0 && ov <= maxOv) return { o, u }; } }
  return undefined;
}

export function loadAll(): Match[] {
  const out: Match[] = [];
  for (const f of readdirSync(RAW).filter((x) => x.endsWith('.csv')).sort()) {
    const [season, lg] = f.replace('.csv', '').split('_');
    if (!/^\d{4}$/.test(season)) continue;
    const buf = readFileSync(path.join(RAW, f));
    let text = buf.toString('utf8');
    if (text.includes('�')) text = buf.toString('latin1');
    const rows = parseCsv(text);
    rows.forEach((r, i) => {
      const dm = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(r.Date ?? '');
      if (!dm || !r.HomeTeam || !r.AwayTeam) return;
      const hg = num(r.FTHG), ag = num(r.FTAG);
      if (hg === null || ag === null) return;
      const year = dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3]);
      const t = /^(\d{1,2}):(\d{2})$/.exec(r.Time ?? '');
      const dayMs = Date.UTC(year, Number(dm[2]) - 1, Number(dm[1]));
      const ms = dayMs + (t ? Number(t[1]) * 3600000 + Number(t[2]) * 60000 : 12 * 3600000);
      const m: Match = {
        id: `${season}_${lg}_${i}`, season, era: eraOf(season), league: lg, group: (TOP as readonly string[]).includes(lg) ? 'top' : 'lower',
        day: Math.floor(dayMs / 86400000), ms, home: r.HomeTeam.trim(), away: r.AwayTeam.trim(), hg, ag,
      };
      // price = market average pre-match (new files AvgH, old files BbAvH), fall back to Bet365
      m.x12 = pickTriple(r, [['AvgH', 'AvgD', 'AvgA'], ['BbAvH', 'BbAvD', 'BbAvA'], ['B365H', 'B365D', 'B365A']]);
      m.x12max = pickTriple(r, [['MaxH', 'MaxD', 'MaxA'], ['BbMxH', 'BbMxD', 'BbMxA'], ['B365H', 'B365D', 'B365A']]);
      m.ou = pickPair(r, [['Avg>2.5', 'Avg<2.5'], ['BbAv>2.5', 'BbAv<2.5'], ['B365>2.5', 'B365<2.5']]);
      m.oumax = pickPair(r, [['Max>2.5', 'Max<2.5'], ['BbMx>2.5', 'BbMx<2.5'], ['B365>2.5', 'B365<2.5']]);
      const line = num(r.AHh) ?? num(r.BbAHh);
      const ahp = pickPair(r, [['AvgAHH', 'AvgAHA'], ['BbAvAHH', 'BbAvAHA'], ['B365AHH', 'B365AHA']]);
      if (line !== null && ahp && (line * 4) % 1 === 0) m.ah = { line, h: ahp.o, a: ahp.u };
      m.c12 = pickTriple(r, [['PSCH', 'PSCD', 'PSCA']]);
      m.cou = pickPair(r, [['PC>2.5', 'PC<2.5']]);
      out.push(m);
    });
  }
  out.sort((a, b) => a.ms - b.ms || (a.id < b.id ? -1 : 1));
  return out;
}

// ---------- de-vig (power method) ----------
export function powerDevig(odds: number[]): number[] {
  const r = odds.map((o) => 1 / o);
  const s = r.reduce((a, b) => a + b, 0);
  if (s <= 1 + 1e-12) return r.map((x) => x / s);
  let lo = 1, hi = 30;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; const v = r.reduce((a, x) => a + Math.pow(x, mid), 0); if (v > 1) lo = mid; else hi = mid; }
  const k = (lo + hi) / 2; const p = r.map((x) => Math.pow(x, k)); const t = p.reduce((a, b) => a + b, 0);
  return p.map((x) => x / t);
}
export const propDevig = (odds: number[]) => { const r = odds.map((o) => 1 / o); const s = r.reduce((a, b) => a + b, 0); return r.map((x) => x / s); };

// ---------- lines ----------
export type Mkt = 'H' | 'D' | 'A' | 'O' | 'U' | 'AH' | 'AA'; // AH = Asian handicap home, AA = away
export interface Line {
  m: Match; mkt: Mkt; side: string; line: number | null; odds: number; oddsMax: number; p: number; // p = fair de-vigged (power)
  pr: number; // proportional de-vig
  group: 'res' | 'resD' | 'ou' | 'ah';
  profit: number; // profit per 1 staked at `odds` (average price); pushes 0
  win: 0 | 1 | null; // null = push / void (AH whole line), for half lines never null; quarter lines: profit>0
  pc?: number; // corrected probability, filled by recalibration
}
const ahProfit = (diff: number, line: number, odds: number): number => {
  // diff = goals of the backed side minus opponent; backed side handicap = line. one stake. quarter lines split in two halves.
  const one = (L: number) => { const x = diff + L; return x > 1e-9 ? odds - 1 : x < -1e-9 ? -1 : 0; };
  const f = line * 4;
  if (Math.abs(f % 2) === 1) return (one(line - 0.25) + one(line + 0.25)) / 2; // quarter line
  return one(line);
};

export function linesOf(m: Match): Line[] {
  const res: Line[] = [];
  const mk = (mkt: Mkt, side: string, line: number | null, odds: number, oddsMax: number, p: number, pr: number, group: Line['group'], profit: number): Line => ({
    m, mkt, side, line, odds, oddsMax, p, pr, group, profit, win: profit > 1e-9 ? 1 : profit < -1e-9 ? 0 : null,
  });
  if (m.x12) {
    const o = [m.x12.h, m.x12.d, m.x12.a]; const pw = powerDevig(o), pp = propDevig(o); const mx = m.x12max ?? m.x12;
    const mo = [mx.h, mx.d, mx.a];
    const out = m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2;
    (['H', 'D', 'A'] as Mkt[]).forEach((k, i) => res.push(mk(k, k, null, o[i], Math.max(o[i], mo[i]), pw[i], pp[i], i === 1 ? 'resD' : 'res', out === i ? o[i] - 1 : -1)));
  }
  if (m.ou) {
    const o = [m.ou.o, m.ou.u]; const pw = powerDevig(o), pp = propDevig(o); const mx = m.oumax ?? m.ou;
    const over = m.hg + m.ag > 2.5;
    res.push(mk('O', 'over', 2.5, o[0], Math.max(o[0], mx.o), pw[0], pp[0], 'ou', over ? o[0] - 1 : -1));
    res.push(mk('U', 'under', 2.5, o[1], Math.max(o[1], mx.u), pw[1], pp[1], 'ou', over ? -1 : o[1] - 1));
  }
  if (m.ah) {
    const o = [m.ah.h, m.ah.a]; const pw = powerDevig(o), pp = propDevig(o);
    const isQ = Math.abs((m.ah.line * 4) % 2) === 1;
    const gd = m.hg - m.ag;
    const lh = mk('AH', 'home', m.ah.line, o[0], o[0], pw[0], pp[0], 'ah', ahProfit(gd, m.ah.line, o[0]));
    const la = mk('AA', 'away', -m.ah.line, o[1], o[1], pw[1], pp[1], 'ah', ahProfit(-gd, -m.ah.line, o[1]));
    // for calibration, quarter-line AH is flagged (win is "profit > 0")
    if (isQ) { (lh as Line & { q?: boolean }).q = true; (la as Line & { q?: boolean }).q = true; }
    res.push(lh, la);
  }
  return res;
}
export const isQuarter = (l: Line) => l.line !== null && Math.abs((l.line * 4) % 2) === 1;

// ---------- recalibration: logit(p_true) = a + b * logit(p_fair), fitted by Newton on log loss ----------
export const logit = (p: number) => Math.log(p / (1 - p));
export const sig = (x: number) => 1 / (1 + Math.exp(-x));
export interface Calib { a: number; b: number; n: number }
export function fitCalib(x: number[], y: number[]): Calib {
  let a = 0, b = 1;
  for (let it = 0; it < 50; it++) {
    let g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
    for (let i = 0; i < x.length; i++) {
      const z = a + b * x[i]; const p = sig(z); const e = p - y[i]; const w = p * (1 - p);
      g0 += e; g1 += e * x[i]; h00 += w; h01 += w * x[i]; h11 += w * x[i] * x[i];
    }
    const det = h00 * h11 - h01 * h01; if (Math.abs(det) < 1e-12) break;
    const da = (h11 * g0 - h01 * g1) / det, db = (-h01 * g0 + h00 * g1) / det;
    a -= da; b -= db; if (Math.abs(da) + Math.abs(db) < 1e-9) break;
  }
  return { a, b, n: x.length };
}
export const applyCalib = (c: Calib, p: number) => sig(c.a + c.b * logit(Math.min(0.999, Math.max(0.001, p))));

export type CalibSet = Record<Line['group'], Calib>;
/** Learn corrections from the given lines (tuning only). Quarter-line AH is not used for fitting. */
export function learnCalib(lines: Line[]): CalibSet {
  const out = {} as CalibSet;
  for (const g of ['res', 'resD', 'ou', 'ah'] as const) {
    const ls = lines.filter((l) => l.group === g && l.win !== null && !(g === 'ah' && isQuarter(l)));
    out[g] = fitCalib(ls.map((l) => logit(l.p)), ls.map((l) => l.win as number));
  }
  return out;
}
export function applyAll(lines: Line[], c: CalibSet) { for (const l of lines) l.pc = applyCalib(c[l.group], l.p); }

// ---------- stats ----------
export interface Stat { n: number; hit: number; roi: number; se: number; z: number; avgOdds: number; stated: number; profit: number }
export function stat(ls: Line[], pf: (l: Line) => number = (l) => l.pc ?? l.p, priceF: (l: Line) => number = (l) => l.profit): Stat {
  const n = ls.length;
  if (!n) return { n: 0, hit: NaN, roi: NaN, se: NaN, z: NaN, avgOdds: NaN, stated: NaN, profit: 0 };
  const pr = ls.map(priceF); const mean = pr.reduce((a, b) => a + b, 0) / n;
  const v = pr.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1); const se = Math.sqrt(v / n);
  const dec = ls.filter((l) => l.win !== null);
  return {
    n, hit: dec.length ? dec.filter((l) => l.win === 1).length / dec.length : NaN, roi: mean, se, z: se > 0 ? mean / se : 0,
    avgOdds: ls.reduce((a, l) => a + l.odds, 0) / n, stated: ls.reduce((a, l) => a + pf(l), 0) / n, profit: pr.reduce((a, b) => a + b, 0),
  };
}
export const pct = (x: number, d = 1) => (Number.isFinite(x) ? (x * 100).toFixed(d) + '%' : 'n/a');
export const f2 = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : 'n/a');
export function longestLosingRun(ls: { profit: number }[]): number { let best = 0, cur = 0; for (const l of ls) { if (l.profit < -1e-9) { cur++; best = Math.max(best, cur); } else if (l.profit > 1e-9) cur = 0; } return best; }
export function eraLines(lines: Line[], era: Era) { return lines.filter((l) => l.m.era === era); }

// ---------- run windows: Tuesday window = kickoffs Tue-Thu, Friday window = Fri-Mon ----------
export function windowKey(m: Match): string {
  const d = new Date(m.day * 86400000); const dow = d.getUTCDay(); // 0 Sun
  // Tue(2),Wed(3),Thu(4) -> T window; Fri(5),Sat(6),Sun(0),Mon(1) -> F window
  const T = dow >= 2 && dow <= 4;
  const anchor = T ? m.day - (dow - 2) : dow === 5 ? m.day : dow === 6 ? m.day - 1 : dow === 0 ? m.day - 2 : m.day - 3;
  return `${anchor}${T ? 'T' : 'F'}`;
}
export function seedRng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
