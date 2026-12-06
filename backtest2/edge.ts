// EDGE list candidates (BACKTEST_2_SPEC section 5) with the bars fixed in DECISIONS.md D2.
import { Line, Match, Era, loadAll, linesOf, stat, pct, f2, TUNE, VALID, SEEN, windowKey, longestLosingRun } from './lib';
import { save } from './engine';

export const BIG3 = ['Benfica', 'Porto', 'Sp Lisbon'];
export const BANDS: [number, number][] = [[1.0, 1.3], [1.3, 1.45], [1.45, 1.65], [1.65, 2.0], [2.0, 3.0]];
export const bandOf = (o: number) => BANDS.findIndex(([a, b]) => o > a && o <= b);

/** The bet each scan type places in a match. */
export function scanBets(m: Match): { type: string; l: Line }[] {
  const ls = linesOf(m); const out: { type: string; l: Line }[] = [];
  const h = ls.find((l) => l.mkt === 'H'), a = ls.find((l) => l.mkt === 'A');
  if (h && a) out.push({ type: 'fav1X2', l: h.odds <= a.odds ? h : a });
  const o = ls.find((l) => l.mkt === 'O'), u = ls.find((l) => l.mkt === 'U');
  if (o) out.push({ type: 'over25', l: o }); if (u) out.push({ type: 'under25', l: u });
  const ah = ls.find((l) => l.mkt === 'AH'), aa = ls.find((l) => l.mkt === 'AA');
  if (ah && aa) out.push({ type: 'favAH', l: (ah.line as number) <= 0 ? ah : aa }); // side giving the handicap (or level line: home)
  return out;
}

export interface Cell { key: string; lg: string; type: string; band: string; tune: ReturnType<typeof stat>; valid: ReturnType<typeof stat>; seen: ReturnType<typeof stat>; tuneSeasonsPos: number; validSeasonsPos: number; pass: boolean }
const seasonPos = (ls: Line[], seasons: string[]) => seasons.filter((s) => { const x = ls.filter((l) => l.m.season === s); return x.length > 0 && stat(x).roi > 0; }).length;
export function evalCell(ls: Line[]): Omit<Cell, 'key' | 'lg' | 'type' | 'band'> {
  const t = ls.filter((l) => l.m.era === 'tune'), v = ls.filter((l) => l.m.era === 'valid'), s = ls.filter((l) => l.m.era === 'seen');
  const tu = stat(t), va = stat(v);
  const tp = seasonPos(t, TUNE), vp = seasonPos(v, VALID);
  const pass = tu.n >= 150 && tu.roi > 0 && tu.z >= 3.0 && va.n >= 60 && va.roi > 0 && va.z >= 1.0 && tp >= 3 && vp >= 2;
  return { tune: tu, valid: va, seen: stat(s), tuneSeasonsPos: tp, validSeasonsPos: vp, pass };
}

export function scan(matches: Match[]): Cell[] {
  const buckets = new Map<string, Line[]>();
  for (const m of matches) for (const { type, l } of scanBets(m)) {
    const b = bandOf(l.odds); if (b < 0) continue;
    const key = `${m.league}|${type}|${b}`; (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(l);
  }
  const cells: Cell[] = [];
  for (const [key, ls] of buckets) {
    const [lg, type, b] = key.split('|'); const [lo, hi] = BANDS[Number(b)];
    cells.push({ key, lg, type, band: `${lo}-${hi}`, ...evalCell(ls) });
  }
  return cells;
}

/** Portugal big 3 as favourites at 1X2 odds <= 1.45 (D2: the named hypothesis, plain bar). */
export function big3Picks(matches: Match[]): Line[] {
  const out: Line[] = [];
  for (const m of matches) {
    if (m.league !== 'P1' || !m.x12) continue;
    const ls = linesOf(m);
    const h = ls.find((l) => l.mkt === 'H')!, a = ls.find((l) => l.mkt === 'A')!;
    if (BIG3.includes(m.home) && h.odds <= 1.45 && h.odds <= a.odds) out.push(h);
    else if (BIG3.includes(m.away) && a.odds <= 1.45 && a.odds <= h.odds) out.push(a);
  }
  return out;
}

export function slipStats(picks: Line[], k: number, useCorr = false) {
  const byW = new Map<string, Line[]>();
  for (const l of picks) { const w = windowKey(l.m); (byW.get(w) ?? byW.set(w, []).get(w)!).push(l); }
  let n = 0, wins = 0, profit = 0, singlesProfit = 0, singlesHits = 0, legs = 0; const prof: { profit: number; era: Era }[] = [];
  for (const [, ls] of byW) {
    const sorted = [...ls].sort((a, b) => (useCorr ? (b.pc ?? b.p) - (a.pc ?? a.p) : b.p - a.p));
    const chosen: Line[] = []; const used = new Set<string>();
    for (const l of sorted) { if (used.has(l.m.id)) continue; used.add(l.m.id); chosen.push(l); if (chosen.length === k) break; }
    if (chosen.length < k) continue;
    n++; const win = chosen.every((l) => l.win === 1); const void_ = chosen.some((l) => l.win === null);
    const odds = chosen.reduce((a, l) => a * (l.win === null ? 1 : l.odds), 1);
    const pr = win ? odds - 1 : chosen.some((l) => l.win === 0) ? -1 : 0; void void_;
    profit += pr; if (win) wins++; prof.push({ profit: pr, era: chosen[0].m.era });
    for (const l of chosen) { singlesProfit += l.profit / k; legs++; if (l.win === 1) singlesHits++; }
  }
  return { slips: n, hitSlip: n ? wins / n : NaN, roiSlip: n ? profit / n : NaN, roiSingles: n ? singlesProfit / n : NaN, legHit: legs ? singlesHits / legs : NaN, run: longestLosingRun(prof) };
}

if (require.main === module) {
  const matches = loadAll();
  // ---- Portugal big 3 ----
  const b3 = big3Picks(matches);
  console.log('PORTUGAL BIG 3 favourites at odds <= 1.45 (market average price)');
  const rep: Record<string, unknown> = {};
  for (const [era, seasons] of [['tune', TUNE], ['valid', VALID], ['seen', SEEN]] as [Era, string[]][]) {
    for (const s of seasons) { const x = b3.filter((l) => l.m.season === s); const st = stat(x, (l) => l.p); console.log(` ${era} ${s}  n ${String(st.n).padStart(3)}  fair ${pct(st.stated)}  hit ${pct(st.hit)}  odds ${f2(st.avgOdds)}  ROI ${pct(st.roi)}`); }
    const x = b3.filter((l) => l.m.era === era); const st = stat(x, (l) => l.p);
    console.log(`>${era.padEnd(5)} TOTAL n ${st.n}  fair ${pct(st.stated)}  hit ${pct(st.hit)}  odds ${f2(st.avgOdds)}  ROI ${pct(st.roi)}  z ${f2(st.z, 1)}  seasons positive ${era === 'seen' ? '-' : seasonPos(x, seasons)}/${seasons.length}`);
    rep[`big3|${era}`] = st;
  }
  const tuneB = stat(b3.filter((l) => l.m.era === 'tune')), valB = stat(b3.filter((l) => l.m.era === 'valid'));
  const tp = seasonPos(b3.filter((l) => l.m.era === 'tune'), TUNE), vp = seasonPos(b3.filter((l) => l.m.era === 'valid'), VALID);
  const passB3 = tuneB.roi > 0 && valB.roi > 0 && tuneB.n + valB.n >= 100 && tp >= 3 && vp >= 2;
  console.log('BIG 3 named-hypothesis verdict:', passB3 ? 'PASS' : 'FAIL', { tuneROI: tuneB.roi, valROI: valB.roi, n: tuneB.n + valB.n, tp, vp });
  rep.big3Verdict = { pass: passB3, tuneB, valB, tp, vp };
  console.log('\nBig 3 singles vs doubles vs trebles (same window, top-k by chance, equal total stake)');
  for (const k of [2, 3]) for (const era of ['tune', 'valid', 'seen'] as Era[]) {
    const r = slipStats(b3.filter((l) => l.m.era === era), k); console.log(` k=${k} ${era}`.padEnd(14), `slips ${r.slips} slip-hit ${pct(r.hitSlip)} slip ROI ${pct(r.roiSlip)} | same legs as singles: leg-hit ${pct(r.legHit)} ROI ${pct(r.roiSingles)}`);
    rep[`big3slip|${k}|${era}`] = r;
  }
  // ---- scan ----
  const cells = scan(matches);
  const passed = cells.filter((c) => c.pass);
  console.log(`\nSCAN: ${cells.length} cells, ${passed.length} pass the D2 bar`);
  for (const c of passed.sort((a, b) => b.tune.z - a.tune.z)) console.log(` PASS ${c.lg} ${c.type} ${c.band}  tune n ${c.tune.n} hit ${pct(c.tune.hit)} ROI ${pct(c.tune.roi)} z ${f2(c.tune.z, 1)} | valid n ${c.valid.n} hit ${pct(c.valid.hit)} ROI ${pct(c.valid.roi)} z ${f2(c.valid.z, 1)} | seen n ${c.seen.n} ROI ${pct(c.seen.roi)}`);
  console.log('\nTop 12 by tuning z (near misses, shows what luck looks like)');
  for (const c of [...cells].filter((c) => c.tune.n >= 150).sort((a, b) => b.tune.z - a.tune.z).slice(0, 12)) console.log(` ${c.pass ? 'PASS' : 'fail'} ${c.lg} ${c.type} ${c.band}  tune n ${c.tune.n} ROI ${pct(c.tune.roi)} z ${f2(c.tune.z, 1)} | valid n ${c.valid.n} ROI ${pct(c.valid.roi)} z ${f2(c.valid.z, 1)}  seasons+ ${c.tuneSeasonsPos}/${c.validSeasonsPos}`);
  rep.scan = { cells: cells.length, passed: passed.map((c) => ({ ...c })) };
  rep.scanTop = [...cells].filter((c) => c.tune.n >= 150).sort((a, b) => b.tune.z - a.tune.z).slice(0, 25);
  // expected lucky cells: how many cells have tune z>=3 at all
  console.log('cells with tune n>=150 and tune z>=3:', cells.filter((c) => c.tune.n >= 150 && c.tune.z >= 3).length, ' valid ROI>0 among them:', cells.filter((c) => c.tune.n >= 150 && c.tune.z >= 3 && c.valid.roi > 0).length);
  save('edge.json', rep);
}
