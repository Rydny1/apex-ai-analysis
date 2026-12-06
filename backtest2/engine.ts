// The engine under test (BACKTEST_2_SPEC section 3): power de-vig -> learned favourite correction (tuning seasons only)
// -> tiers T1 80%+ / T2 70-80% -> one pick per match (most likely line that beats break-even).
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { Line, Match, Era, CalibSet, loadAll, linesOf, learnCalib, applyAll, applyCalib, isQuarter, stat, pct, f2, longestLosingRun, eraLines, TUNE, VALID, SEEN } from './lib';

export interface Built { matches: Match[]; lines: Line[]; calib: Record<'top' | 'lower', CalibSet> }
export function build(): Built {
  const matches = loadAll();
  const lines = matches.flatMap(linesOf);
  const calib = {} as Built['calib'];
  for (const g of ['top', 'lower'] as const) {
    calib[g] = learnCalib(lines.filter((l) => l.m.group === g && l.m.era === 'tune'));
    applyAll(lines.filter((l) => l.m.group === g), calib[g]);
  }
  return { matches, lines, calib };
}
export const RES_DIR = path.join(__dirname, 'results');
export const save = (name: string, obj: unknown) => { mkdirSync(RES_DIR, { recursive: true }); writeFileSync(path.join(RES_DIR, name), JSON.stringify(obj, null, 1)); };

export interface PickOpts { minP: number; breakEven: boolean; useCorrected: boolean }
/** One pick per match: the most likely eligible line (quarter AH excluded). */
export function picksOf(lines: Line[], o: PickOpts): Line[] {
  const byMatch = new Map<string, Line[]>();
  for (const l of lines) { if (isQuarter(l)) continue; (byMatch.get(l.m.id) ?? byMatch.set(l.m.id, []).get(l.m.id)!).push(l); }
  const out: Line[] = [];
  for (const ls of byMatch.values()) {
    let best: Line | null = null; let bp = -1;
    for (const l of ls) {
      const p = o.useCorrected ? (l.pc ?? l.p) : l.p;
      if (p < o.minP) continue;
      if (o.breakEven && p * l.odds <= 1) continue;
      if (p > bp) { bp = p; best = l; }
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => a.m.ms - b.m.ms);
}
export const tierOf = (p: number) => (p >= 0.8 ? 'T1' : p >= 0.7 ? 'T2' : '-');

function row(name: string, ls: Line[], weeks: number, pf?: (l: Line) => number) {
  const s = stat(ls, pf);
  return { name, n: s.n, perWeek: s.n / weeks, stated: s.stated, hit: s.hit, odds: s.avgOdds, roi: s.roi, z: s.z, run: longestLosingRun(ls) };
}
// POST-REVIEW FIX (milestone 2): count the real calendar weeks that have matches in the era, not 38 per season.
let _wk: Record<string, number> | null = null;
const eraWeeks = (era: Era) => {
  if (!_wk) { const sets: Record<string, Set<number>> = { tune: new Set(), valid: new Set(), seen: new Set() }; for (const m of loadAll()) if (sets[m.era]) sets[m.era].add(Math.floor(m.day / 7)); _wk = { tune: sets.tune.size, valid: sets.valid.size, seen: sets.seen.size }; }
  return Math.max(1, _wk[era] ?? 1);
};

if (require.main === module) {
  const B = build();
  const rep: Record<string, unknown> = {};
  console.log('CALIBRATION (logit p_true = a + b*logit p_fair), learned on tuning only');
  for (const g of ['top', 'lower'] as const) {
    for (const k of ['res', 'resD', 'ou', 'ah'] as const) {
      const c = B.calib[g][k];
      const at = [0.5, 0.7, 0.8, 0.9].map((p) => `${pct(p, 0)}->${pct(applyCalib(c, p))}`).join('  ');
      console.log(g.padEnd(6), k.padEnd(5), `a=${f2(c.a, 3)} b=${f2(c.b, 3)} n=${c.n}`.padEnd(30), at);
    }
  }
  rep.calib = B.calib;
  for (const g of ['top', 'lower'] as const) {
    const gl = B.lines.filter((l) => l.m.group === g);
    for (const [label, o] of [
      ['A literal: corrected chance >= 70% AND beats break-even', { minP: 0.7, breakEven: true, useCorrected: true }],
      ['B no break-even filter: corrected chance >= 70%', { minP: 0.7, breakEven: false, useCorrected: true }],
      ['C bookie only (no correction, power de-vig) >= 70%, no filter', { minP: 0.7, breakEven: false, useCorrected: false }],
    ] as [string, PickOpts][]) {
      console.log(`\n== ${g.toUpperCase()}  ${label}`);
      for (const era of ['tune', 'valid', 'seen'] as Era[]) {
        const picks = picksOf(eraLines(gl, era), o);
        const pf = (l: Line) => (o.useCorrected ? l.pc ?? l.p : l.p);
        for (const t of ['T1', 'T2', 'ALL']) {
          const sel = picks.filter((l) => (t === 'ALL' ? true : tierOf(pf(l)) === t));
          const r = row(`${era} ${t}`, sel, eraWeeks(era), pf);
          console.log(`${r.name.padEnd(11)} picks ${String(r.n).padStart(5)} (${f2(r.perWeek, 1).padStart(5)}/wk) stated ${pct(r.stated).padStart(6)} real ${pct(r.hit).padStart(6)} odds ${f2(r.odds)} ROI ${pct(r.roi).padStart(7)} z ${f2(r.z, 1).padStart(5)} longest losing run ${r.run}`);
          (rep[`${g}|${label[0]}|${era}|${t}`] = r);
        }
      }
    }
  }
  save('engine.json', rep);
}
