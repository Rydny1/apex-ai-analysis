// Report data + charts for docs/BACKTEST_2_REPORT.md (reads only saved results and the data; no tuning here).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { Era, Line, stat, pct, f2, TUNE, VALID, SEEN, powerDevig, linesOf } from './lib';
import { build, picksOf, tierOf } from './engine';
import { big3Picks } from './edge';
import { simulate } from './portfolio';
import { calibrationChart, barChart, lineChart, savePng, SERIES_COLORS } from '../backtest/charts';

const IMG = path.join(__dirname, '..', 'docs', 'images', 'backtest2'); const DASH = path.join(__dirname, 'results', 'dashboard');
mkdirSync(IMG, { recursive: true }); mkdirSync(DASH, { recursive: true });
const dump = (n: string, o: unknown) => writeFileSync(path.join(DASH, n), JSON.stringify(o, null, 1));
const B = build(); const out: string[] = [];
const log = (s: string) => { out.push(s); console.log(s); };

(async () => {
  // 1) per-season table for pick rules (top and lower)
  const seasons = [...TUNE, ...VALID, ...SEEN];
  const perSeason: Record<string, unknown> = {};
  for (const g of ['top', 'lower'] as const) for (const [lab, o] of [['A', { minP: 0.7, breakEven: true, useCorrected: true }], ['B', { minP: 0.7, breakEven: false, useCorrected: true }]] as const) {
    log(`\nPER SEASON ${g} rule ${lab}`);
    for (const s of seasons) {
      const pk = picksOf(B.lines.filter((l) => l.m.group === g && l.m.season === s), o); const st = stat(pk);
      log(` ${s} n ${String(st.n).padStart(4)} stated ${pct(st.stated)} real ${pct(st.hit)} odds ${f2(st.avgOdds)} ROI ${pct(st.roi)}`);
      perSeason[`${g}|${lab}|${s}`] = { n: st.n, stated: st.stated, hit: st.hit, odds: st.avgOdds, roi: st.roi };
    }
  }
  dump('pick_rules_per_season.json', perSeason);
  // 2) value of the correction: log loss of fair vs corrected on validation, per group
  const ll = (ls: Line[], f: (l: Line) => number) => ls.reduce((a, l) => a - (l.win === 1 ? Math.log(f(l)) : Math.log(1 - f(l))), 0) / ls.length;
  const llOut: Record<string, unknown> = {};
  for (const g of ['top', 'lower'] as const) for (const k of ['res', 'resD', 'ou', 'ah'] as const) for (const era of ['tune', 'valid', 'seen'] as Era[]) {
    const ls = B.lines.filter((l) => l.m.group === g && l.group === k && l.m.era === era && l.win !== null && !(k === 'ah' && l.line !== null && Math.abs((l.line * 4) % 2) === 1));
    const a = ll(ls, (l) => l.p), b = ll(ls, (l) => l.pc!); log(`LOGLOSS ${g} ${k} ${era} n ${ls.length} fair ${a.toFixed(5)} corrected ${b.toFixed(5)} gain ${(a - b).toFixed(5)}`);
    llOut[`${g}|${k}|${era}`] = { n: ls.length, fair: a, corrected: b };
  }
  dump('logloss_correction.json', llOut);
  // 3) calibration by 10-point band of the corrected chance (top group, all non-quarter lines)
  const bands = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]; const cal: Record<string, { band: string; n: number; stated: number; real: number }[]> = {};
  for (const era of ['tune', 'valid'] as Era[]) {
    cal[era] = [];
    for (let i = 0; i < bands.length - 1; i++) {
      const ls = B.lines.filter((l) => l.m.group === 'top' && l.m.era === era && l.win !== null && !(l.group === 'ah' && l.line !== null && Math.abs((l.line * 4) % 2) === 1) && l.pc! >= bands[i] && l.pc! < bands[i + 1]);
      if (ls.length) { cal[era].push({ band: `${bands[i] * 100}-${bands[i + 1] * 100}%`, n: ls.length, stated: ls.reduce((a, l) => a + l.pc!, 0) / ls.length, real: ls.filter((l) => l.win === 1).length / ls.length }); }
    }
    log(`CALIBRATION top ${era}: ` + cal[era].map((c) => `${c.band} n${c.n} stated ${pct(c.stated)} real ${pct(c.real)}`).join(' | '));
  }
  dump('calibration_bands.json', cal);
  await savePng(calibrationChart('Stated chance vs real hit rate (top leagues)', 'corrected chance by band, every line. Tuning vs validation seasons.', [
    { name: 'Tuning 16/17-21/22', color: SERIES_COLORS[0], points: cal.tune.map((c) => ({ x: c.stated * 100, y: c.real * 100, n: c.n })) },
    { name: 'Validation 22/23-24/25', color: SERIES_COLORS[1], points: cal.valid.map((c) => ({ x: c.stated * 100, y: c.real * 100, n: c.n })) }]), path.join(IMG, 'calibration.png'));
  // 4) Pinnacle closing benchmark for Portugal big 3 and for rule A/B picks
  const b3 = big3Picks(B.matches).map((l) => B.lines.find((q) => q.m.id === l.m.id && q.mkt === l.mkt)!);
  const closeOdds = (l: Line): number | null => { const c = l.m.c12; if (!c) return null; return l.mkt === 'H' ? c.h : l.mkt === 'D' ? c.d : l.mkt === 'A' ? c.a : null; };
  const bench = (ls: Line[]) => { const x = ls.map((l) => ({ o: l.odds, c: closeOdds(l) })).filter((v) => v.c !== null) as { o: number; c: number }[]; return { n: x.length, ours: x.reduce((a, v) => a + v.o, 0) / (x.length || 1), pin: x.reduce((a, v) => a + v.c, 0) / (x.length || 1) }; };
  for (const era of ['tune', 'valid', 'seen'] as Era[]) { const r = bench(b3.filter((l) => l.m.era === era)); log(`PINNACLE benchmark big3 ${era}: picks with close ${r.n}, our avg odds ${f2(r.ours, 3)}, Pinnacle close ${f2(r.pin, 3)}`); }
  const rB = picksOf(B.lines.filter((l) => l.m.group === 'top'), { minP: 0.7, breakEven: true, useCorrected: true }).filter((l) => ['H', 'A'].includes(l.mkt));
  for (const era of ['tune', 'valid'] as Era[]) { const r = bench(rB.filter((l) => l.m.era === era)); log(`PINNACLE benchmark rule A 1X2 picks ${era}: with close ${r.n}, our ${f2(r.ours, 3)}, Pinnacle ${f2(r.pin, 3)}`); }
  // 5) Portugal big 3 per season chart + staking curves
  const per = seasons.map((s) => { const x = b3.filter((l) => l.m.season === s); const st = stat(x, (l) => l.p); return { s, n: st.n, fair: st.stated, hit: st.hit, roi: st.roi }; });
  dump('big3_per_season.json', per);
  await savePng(barChart('Portugal big 3 favourites at <= 1.45: hit rate vs fair chance', 'per season; dark = fair chance from the odds, light = real hit rate (percent)', per.map((p) => ({ label: p.s, values: [{ name: 'fair chance', color: SERIES_COLORS[4], value: p.fair * 100 - 70, n: p.n }, { name: 'real hit rate', color: SERIES_COLORS[0], value: p.hit * 100 - 70, n: p.n }] })), 'percent above 70'), path.join(IMG, 'big3.png'));
  const mkC = (era: Era, mode: 'flat' | 'kelly') => simulate(b3.filter((l) => l.m.era === era).map((l) => ({ l, edge: true, tier: 'E' as const, pOverride: (l.pc ?? l.p) + 0.0308 })), mode);
  const curves: Record<string, unknown> = {};
  for (const era of ['tune', 'valid', 'seen'] as Era[]) for (const mode of ['flat', 'kelly'] as const) { const r = mkC(era, mode); curves[`${era}|${mode}`] = r.curve; }
  dump('big3_bankroll_curves.json', curves);
  await savePng(lineChart('Bankroll on the EDGE picks (Portugal big 3), 100 at start', 'flat 2% vs quarter Kelly (cap 2%), 6% cap per run, validation seasons 22/23-24/25', ['flat', 'kelly'].map((m, i) => ({ name: m === 'flat' ? 'flat 2%' : 'quarter Kelly', color: SERIES_COLORS[i], points: (curves[`valid|${m}`] as { bank: number }[]).map((c, k) => ({ x: k, y: c.bank })) })), 'run window', 'bankroll', 100), path.join(IMG, 'bankroll.png'));
  // 6) tags chart
  const tg = JSON.parse(readFileSync(path.join(__dirname, 'results', 'tags.json'), 'utf8')).results.filter((r: { group: string }) => r.group === 'top');
  dump('tags_summary.json', tg);
  await savePng(barChart('Soft-factor tags: ROI edge of the tag bet vs untagged', 'top leagues, percent ROI points. none passed the pre-registered rule', tg.map((r: { tag: string; tune: { edge: number; nBet: number }; valid: { edge: number; nBet: number } }) => ({ label: r.tag.replace(/_/g, ' ').slice(0, 12), values: [{ name: 'tuning', color: SERIES_COLORS[0], value: r.tune.edge * 100, n: r.tune.nBet }, { name: 'validation', color: SERIES_COLORS[1], value: r.valid.edge * 100, n: r.valid.nBet }] })), 'ROI points'), path.join(IMG, 'tags.png'));
  // 7) lab chart from LAB_FULL
  const full = readFileSync(path.join(__dirname, 'LAB_FULL.md'), 'utf8'); const ideas = [...full.matchAll(/## Idea (\d+): (.*)\n[\s\S]*?- Tune: n (\d+) .*?ROI (-?[\d.]+|n\/a)%?.*\n- Valid: n (\d+) .*?ROI (-?[\d.]+|n\/a)%?/g)];
  const lab = ideas.map((m) => ({ id: Number(m[1]), name: m[2], nTune: Number(m[3]), roiTune: Number(m[4]) || 0, nValid: Number(m[5]), roiValid: Number(m[6]) || 0 }));
  dump('lab_ideas.json', lab);
  await savePng(barChart('Lab ideas: profit per euro in tuning vs validation', 'percent ROI; ideas that looked good in tuning did not hold', lab.map((l) => ({ label: '#' + l.id, values: [{ name: 'tuning', color: SERIES_COLORS[0], value: l.roiTune, n: l.nTune }, { name: 'validation', color: SERIES_COLORS[1], value: l.roiValid, n: l.nValid }] })), 'ROI %'), path.join(IMG, 'lab.png'));
  writeFileSync(path.join(__dirname, 'results', 'final.txt'), out.join('\n'));
})();
