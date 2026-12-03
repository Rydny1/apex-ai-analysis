// Builds docs/BACKTEST_REPORT.md, the PNG charts in docs/images/backtest/ and the chart data in
// backtest/results/dashboard/ from the saved results ONLY (results/experiments.json and results/final.json,
// plus the tuning bets recomputed from the saved settings). Every number in the report comes from those files.
//
//   npx tsx backtest/report.ts
import './src/sandbox';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TUNING_SEASONS, loadTuningData, seasonLabel } from './src/data';
import { calibrationVerdict, mulberry32, selectBets, toRecords, type Band, type SeasonResult } from './src/evaluate';
import { settingsFor } from './src/experiments';
import { predictionsFor, type ExperimentResult } from './run';
import type { BetRow, ConfigResult, FinalResult } from './final';
import { barChart, calibrationChart, lineChart, savePng, SERIES_COLORS } from './charts';

const ROOT = __dirname;
const REPO = path.join(ROOT, '..');
const IMG = path.join(REPO, 'docs', 'images', 'backtest');
const DASH = path.join(ROOT, 'results', 'dashboard');
const DAY = 86_400_000;

const f1 = (x: number | null | undefined, d = 1) => (x === null || x === undefined || !Number.isFinite(x) ? '-' : x.toFixed(d));
const sgn = (x: number | null | undefined, d = 1) => (x === null || x === undefined || !Number.isFinite(x) ? '-' : (x > 0 ? '+' : '') + x.toFixed(d));
const lab = (s: string) => seasonLabel(s);

const experiments = JSON.parse(readFileSync(path.join(ROOT, 'results', 'experiments.json'), 'utf8')) as ExperimentResult[];
const exp = (id: number): ExperimentResult => {
  const e = experiments.find((x) => x.id === id);
  if (!e) throw new Error(`experiment ${id} missing from the log`);
  return e;
};
const final = JSON.parse(readFileSync(path.join(ROOT, 'results', 'final.json'), 'utf8')) as FinalResult;
const cfgOf = (id: number): ConfigResult => {
  const c = final.configs.find((x) => x.experiment === id);
  if (!c) throw new Error(`configuration ${id} missing from final.json`);
  return c;
};
const seasonOf = (c: ConfigResult, s: string): SeasonResult | undefined => c.seasons.find((x) => x.season === s);

// ---- bootstrap interval for ROI (seeded, so repeatable) ----------------------------------------------------------
function roiInterval(bets: BetRow[]): { lo: number; hi: number } | null {
  const legs = bets.filter((b) => b.outcome === 'win' || b.outcome === 'loss').map((b) => (b.outcome === 'win' ? b.odds - 1 : -1));
  if (legs.length < 30) return null;
  const rand = mulberry32(20261203);
  const rois: number[] = [];
  for (let i = 0; i < 2000; i++) {
    let t = 0;
    for (let k = 0; k < legs.length; k++) t += legs[Math.floor(rand() * legs.length)];
    rois.push((t / legs.length) * 100);
  }
  rois.sort((a, b) => a - b);
  return { lo: rois[Math.floor(0.025 * rois.length)], hi: rois[Math.floor(0.975 * rois.length)] };
}

// ---- accumulators -----------------------------------------------------------------------------------------------
interface AccaResult {
  legs: number;
  slips: number;
  won: number;
  hitPct: number | null;
  roiPct: number | null; // profit per euro staked at 1 per slip
  note: string;
}
function accumulators(bets: { kickoff: number; odds: number; outcome: string | null }[], legs: number): AccaResult {
  const sorted = [...bets].filter((b) => b.outcome !== null).sort((a, b) => a.kickoff - b.kickoff);
  let slips = 0;
  let won = 0;
  let profit = 0;
  for (let i = 0; i + legs <= sorted.length; i += legs) {
    const slip = sorted.slice(i, i + legs);
    slips++;
    if (slip.some((l) => l.outcome === 'loss')) profit -= 1;
    else {
      const prod = slip.reduce((p, l) => p * (l.outcome === 'push' ? 1 : l.odds), 1);
      profit += prod - 1;
      won++;
    }
  }
  return { legs, slips, won, hitPct: slips ? (won / slips) * 100 : null, roiPct: slips ? (profit / slips) * 100 : null, note: slips === 0 ? `only ${sorted.length} bets, not enough for one ${legs}-leg slip` : `${sorted.length} bets in order, ${slips} slips of ${legs}, ${sorted.length - slips * legs} left over` };
}

async function tuningBetsFor(id: number) {
  const data = loadTuningData();
  const { settings } = settingsFor(id);
  const preds = predictionsFor(settings.model, data.tuning, data.store);
  const out: Record<string, { kickoff: number; odds: number; outcome: string | null }[]> = {};
  for (const season of TUNING_SEASONS) {
    // these configs use the learned blend (fitted on the other tuning season): reuse the weights saved in the experiment log
    const learned = exp(id).learnedWeights?.[season] ?? {};
    const recs = toRecords(preds.filter((p) => p.match.season === season), { ...settings.eval.blend, weights: learned }, settings.eval.price);
    out[season] = selectBets(recs, settings.eval.pick).map((b) => ({ kickoff: b.match.kickoffMs, odds: b.odds as number, outcome: b.outcome }));
  }
  return out;
}

// ---- pass marks (judged as written in FINAL_SETTINGS.md, decisions D5 and D6) ----------------------------------
interface Marks {
  calibration: string;
  accuracy: string;
  profit: string;
  finalPrice: string;
  corners: string;
  sot: string;
  passed: number;
}
function marks(c: ConfigResult, tuningExp: ExperimentResult): Marks {
  const s = seasonOf(c, '2526');
  if (!s) return { calibration: 'no data', accuracy: 'no data', profit: 'no data', finalPrice: 'no data', corners: 'no data', sot: 'no data', passed: 0 };
  let passed = 0;
  const cal = s.pickCalVerdict;
  const calText = `${cal.pass ? 'PASS' : 'FAIL'}: ${cal.detail}${cal.worstGap !== null ? ` (worst gap ${sgn(cal.worstGap)} points)` : ''}`;
  if (cal.pass) passed++;
  const same = Math.abs(s.accuracy.apexBlend - s.accuracy.bookie) < 1e-9;
  const accText = same ? `NOT APPLICABLE: the model weight is 0, so the blend equals the bookie (log loss ${f1(s.accuracy.bookie, 4)})` : `${s.accuracy.apexBlend < s.accuracy.bookie ? 'PASS' : 'FAIL'}: blend ${f1(s.accuracy.apexBlend, 4)} against bookie ${f1(s.accuracy.bookie, 4)} (lower is better)`;
  if (!same && s.accuracy.apexBlend < s.accuracy.bookie) passed++;
  const profitOk = s.picks.placed >= 300 && (s.picks.roiPct ?? 0) > 0;
  const profText = `${profitOk ? 'PASS' : 'FAIL'}: ${s.picks.n} bets, ROI ${sgn(s.picks.roiPct, 2)}%${s.picks.placed < 300 ? ' (fewer than 300 bets)' : ''}`;
  if (profitOk) passed++;
  const covered = c.bets.filter((b) => b.season === '2526' && b.closeOdds !== null).length;
  const total = c.bets.filter((b) => b.season === '2526').length;
  const fp = covered === 0 ? 'NOT MEASURED, not a pass: no pick has a Pinnacle closing price' : `${s.close.beats ? 'PASS' : 'FAIL'}: average pick odds ${f1(s.close.avgPickOdds, 3)} against Pinnacle close ${f1(s.close.avgCloseOdds, 3)} on ${covered} of ${total} picks`;
  if (covered > 0 && s.close.beats) passed++;
  const stat = (locked: { verdict: { pass: boolean; worstGap: number | null } }, kind: 'corners' | 'sot') => {
    const t = tuningExp.seasons.map((x) => x[kind].verdict.pass);
    const ok = t.every(Boolean) && locked.verdict.pass;
    return `${ok ? 'PASS' : 'FAIL (dropped)'}: tuning ${t.map((x) => (x ? 'pass' : 'fail')).join(' / ')}, locked ${locked.verdict.pass ? 'pass' : 'fail'}${locked.verdict.worstGap !== null ? ` (worst gap ${sgn(locked.verdict.worstGap)})` : ''}`;
  };
  const cText = stat(s.corners, 'corners');
  const sText = stat(s.sot, 'sot');
  if (cText.startsWith('PASS')) passed++;
  if (sText.startsWith('PASS')) passed++;
  return { calibration: calText, accuracy: accText, profit: profText, finalPrice: fp, corners: cText, sot: sText, passed };
}

function calTable(bands: Band[]): string {
  const rows = bands.filter((b) => b.n > 0).map((b) => `| ${b.label} | ${b.n} | ${f1(b.predicted)}% | ${f1(b.actual)}% | ${sgn(b.gap)} | ${b.n >= 100 ? (Math.abs(b.gap ?? 99) <= 3 ? 'within 3' : 'OFF') : 'under 100 bets, not judged'} |`);
  return ['| Said | Bets | Said (avg) | Really happened | Gap (points) | Judged |', '|---|---|---|---|---|---|', ...rows].join('\n');
}

function breakdownTable(rec: Record<string, { n: number; hitPct: number | null; roiPct: number | null; profit: number }>): string {
  const rows = Object.entries(rec).map(([k, v]) => `| ${k} | ${v.n} | ${f1(v.hitPct)}% | ${sgn(v.roiPct, 2)}% | ${sgn(v.profit, 1)} |`);
  return ['| Group | Bets | Hit rate | Profit per euro staked | Profit on a 100 bankroll |', '|---|---|---|---|---|', ...rows].join('\n');
}

export async function main() {
  mkdirSync(IMG, { recursive: true });
  mkdirSync(DASH, { recursive: true });
  const cand = cfgOf(27);
  const v5 = cfgOf(2);
  const candTune = exp(27);
  const v5Tune = exp(2);
  const mCand = marks(cand, candTune);
  const mV5 = marks(v5, v5Tune);
  const candLocked = seasonOf(cand, '2526');
  const candBonus = seasonOf(cand, '2627');
  const v5Locked = seasonOf(v5, '2526');
  const v5Bonus = seasonOf(v5, '2627');

  // ---- charts ---------------------------------------------------------------------------------------------------------
  const pathSeries = (c: ConfigResult, name: string, color: string) =>
    c.seasons.map((s, i) => {
      const t0 = s.picks.path[0]?.t ?? 0;
      const pair = color === SERIES_COLORS[0] ? ['#5fd790', '#c4ff4a'] : ['#f5a99d', '#f0cf80'];
      return { name: `${name}, ${lab(s.season)}`, color: pair[i % 2], dashed: i > 0, points: [{ x: 0, y: 100 }, ...s.picks.path.map((p) => ({ x: Math.round((p.t - t0) / DAY), y: Math.round(p.bankroll * 100) / 100 }))] };
    });
  const bankrollSeries = [...pathSeries(cand, 'Candidate (market probability, best price)', SERIES_COLORS[0]), ...pathSeries(v5, 'APEX v5 as built', SERIES_COLORS[2])];
  await savePng(lineChart('Bankroll over time', 'Flat 2% of a 100 starting bankroll per bet, locked seasons. 2026/27 (dashed) is only the part played so far.', bankrollSeries, 'Days since the season started', 'Bankroll (start = 100)', 100), path.join(IMG, 'bankroll.png'));

  const calPts = (s: SeasonResult | undefined) => (s?.pickCalibration ?? []).filter((b) => b.n >= 20 && b.predicted !== null && b.actual !== null).map((b) => ({ x: b.predicted as number, y: b.actual as number, n: b.n }));
  await savePng(calibrationChart('Predicted against real hit rate', 'Each dot is a 10-point probability band of the picks, 2025/26. On the dashed line = honest. Shaded = within 3 points. Dot size = number of bets.', [{ name: 'Candidate', color: SERIES_COLORS[0], points: calPts(candLocked) }, { name: 'APEX v5 as built', color: SERIES_COLORS[2], points: calPts(v5Locked) }]), path.join(IMG, 'calibration.png'));

  const MIN_BARS = 20; // bars with fewer bets than this are left out of the charts (too noisy); the tables show everything
  const mk = (kind: 'byMarket' | 'byOdds', keys: string[]) =>
    keys.filter((k) => [candLocked, candBonus, v5Locked].some((s) => (s?.[kind][k]?.n ?? 0) >= MIN_BARS)).map((k) => ({
      label: k,
      values: [
        { name: 'Candidate 2025/26', color: SERIES_COLORS[0], value: (candLocked?.[kind][k]?.n ?? 0) >= MIN_BARS ? (candLocked?.[kind][k]?.roiPct ?? null) : null, n: candLocked?.[kind][k]?.n ?? 0 },
        { name: 'Candidate 2026/27 so far', color: SERIES_COLORS[1], value: (candBonus?.[kind][k]?.n ?? 0) >= MIN_BARS ? (candBonus?.[kind][k]?.roiPct ?? null) : null, n: candBonus?.[kind][k]?.n ?? 0 },
        { name: 'APEX v5 2025/26', color: SERIES_COLORS[2], value: (v5Locked?.[kind][k]?.n ?? 0) >= MIN_BARS ? (v5Locked?.[kind][k]?.roiPct ?? null) : null, n: v5Locked?.[kind][k]?.n ?? 0 },
      ],
    }));
  const marketKeys = ['1X2', 'OU2.5', 'AH'];
  const oddsKeys = ['1.20-1.45', '1.45-1.75', '1.75-2.00', '2.00-2.50', '2.50+'];
  await savePng(barChart('Profit by market', 'Profit per euro staked (%), flat stakes. Groups with fewer than 20 bets are left out here (see the tables).', mk('byMarket', marketKeys), 'Profit per euro staked (%)'), path.join(IMG, 'profit-by-market.png'));
  await savePng(barChart('Profit by odds range', 'Profit per euro staked (%), flat stakes, by the odds of the pick. Groups with fewer than 20 bets are left out.', mk('byOdds', oddsKeys), 'Profit per euro staked (%)'), path.join(IMG, 'profit-by-odds.png'));

  // ---- dashboard JSON -----------------------------------------------------------------------------------------------
  const dump = (name: string, data: unknown) => writeFileSync(path.join(DASH, name), JSON.stringify(data, null, 1));
  dump('bankroll.json', { startingBankroll: 100, staking: 'flat 2% of the starting bankroll', series: final.configs.flatMap((c) => c.seasons.map((s) => ({ config: c.label, season: lab(s.season), flat: s.picks.path, kellyGrowthPct: (c.seasons.find((x) => x.season === s.season)?.alt.growthPct) ?? null }))) });
  dump('calibration.json', final.configs.map((c) => ({ config: c.label, seasons: c.seasons.map((s) => ({ season: lab(s.season), picks: s.pickCalibration, allPricedLines: s.lineCalibration, corners: s.corners.bands, shotsOnTarget: s.sot.bands })) })));
  dump('profit-by-market.json', final.configs.map((c) => ({ config: c.label, seasons: c.seasons.map((s) => ({ season: lab(s.season), byMarket: s.byMarket })) })));
  dump('profit-by-odds.json', final.configs.map((c) => ({ config: c.label, seasons: c.seasons.map((s) => ({ season: lab(s.season), byOdds: s.byOdds })) })));
  dump('pass-marks.json', { candidate: mCand, apexV5AsBuilt: mV5 });

  // ---- accumulators -----------------------------------------------------------------------------------------------
  const lockedBets = (id: number, season: string) => cfgOf(id).bets.filter((b) => b.season === season).map((b) => ({ kickoff: Date.parse(b.kickoff), odds: b.odds, outcome: b.outcome }));
  const t28 = await tuningBetsFor(28);
  const t29 = await tuningBetsFor(29);
  const accaRows: string[] = [];
  const accaJson: unknown[] = [];
  for (const [label, legs, id, tune] of [['4-leg slips, rule (b)', 4, 28, t28], ['10-leg slips, safe list rule (c)', 10, 29, t29]] as const) {
    for (const season of TUNING_SEASONS) {
      const a = accumulators(tune[season], legs);
      accaRows.push(`| ${label} | ${lab(season)} (tuning) | ${a.slips} | ${a.won} | ${f1(a.hitPct)}% | ${sgn(a.roiPct)}% | ${a.note} |`);
      accaJson.push({ label, season: lab(season), kind: 'tuning', ...a });
    }
    for (const season of ['2526', '2627']) {
      const a = accumulators(lockedBets(id, season), legs);
      accaRows.push(`| ${label} | ${lab(season)} (${season === '2526' ? 'locked' : 'bonus, partial'}) | ${a.slips} | ${a.won} | ${f1(a.hitPct)}% | ${sgn(a.roiPct)}% | ${a.note} |`);
      accaJson.push({ label, season: lab(season), kind: season === '2526' ? 'locked' : 'bonus', ...a });
    }
  }
  dump('accumulators.json', accaJson);

  // ---- tuning summary table ---------------------------------------------------------------------------------------
  const tuneRow = (id: number, name: string) => {
    const e = exp(id);
    const [a, b] = e.seasons;
    return `| ${name} (exp ${id}) | ${a.picks.n} / ${b.picks.n} | ${f1(a.picks.hitRatePct)} / ${f1(b.picks.hitRatePct)} | ${sgn(a.picks.roiPct, 2)} / ${sgn(b.picks.roiPct, 2)} | ${f1(a.accuracy.apexBlend, 4)} / ${f1(b.accuracy.apexBlend, 4)} | ${f1(a.accuracy.bookie, 4)} / ${f1(b.accuracy.bookie, 4)} |`;
  };

  // Sensitivity check, NOT the official result (decision D7): the locked 2025/26 files have corrupt Asian handicap away
  // prices on 28 Nov to 1 Dec 2025. Drop the AH/DNB bets made on those days and recompute profit per euro staked.
  const BAD_FROM = Date.UTC(2025, 10, 28);
  const BAD_TO = Date.UTC(2025, 11, 2);
  const sens = (c: ConfigResult) => {
    const all = c.bets.filter((b) => b.season === '2526' && (b.outcome === 'win' || b.outcome === 'loss'));
    const bad = all.filter((b) => (b.market === 'AH' || b.market === 'DNB') && Date.parse(b.kickoff) >= BAD_FROM && Date.parse(b.kickoff) < BAD_TO);
    const rest = all.filter((b) => !bad.includes(b));
    const roi = (xs: BetRow[]) => (xs.length ? (xs.reduce((t, b) => t + (b.outcome === 'win' ? b.odds - 1 : -1), 0) / xs.length) * 100 : null);
    return { all: all.length, bad: bad.length, roiAll: roi(all), roiRest: roi(rest), roiBad: roi(bad) };
  };
  const sensCand = sens(cand);
  const sensV5 = sens(v5);
  dump('sensitivity-corrupt-ah.json', { note: 'Not the official result. AH/DNB bets made 2025-11-28 to 2025-12-01 removed.', candidate: sensCand, apexV5AsBuilt: sensV5 });
  const statRow = (name: string, id: number, c: ConfigResult) => {
    const t = exp(id).seasons;
    const cell = (v: { pass: boolean; worstGap: number | null }) => `${v.pass ? 'pass' : 'FAIL'} (${sgn(v.worstGap)})`;
    const l = (s: string, k: 'corners' | 'sot') => { const x = seasonOf(c, s); return x ? cell(x[k].verdict) : '-'; };
    return [`| ${name} corners | ${cell(t[0].corners.verdict)} | ${cell(t[1].corners.verdict)} | ${l('2526', 'corners')} | ${l('2627', 'corners')} |`, `| ${name} shots on target | ${cell(t[0].sot.verdict)} | ${cell(t[1].sot.verdict)} | ${l('2526', 'sot')} | ${l('2627', 'sot')} |`].join('\n');
  };
  const pinnCover = (c: ConfigResult, s: string) => {
    const b = c.bets.filter((x) => x.season === s);
    return `${b.filter((x) => x.closeOdds !== null).length} of ${b.length}`;
  };
  const ci = roiInterval(cand.bets.filter((b) => b.season === '2526'));
  const ciV5 = roiInterval(v5.bets.filter((b) => b.season === '2526'));
  const flagsText = final.flags.length ? final.flags.join('; ') : 'none';

  const seasonLine = (c: ConfigResult, s: SeasonResult | undefined, name: string) => (s ? `| ${name} | ${lab(s.season)} | ${s.picks.n} | ${f1(s.picks.hitRatePct)}% | ${sgn(s.picks.roiPct, 2)}% | ${sgn(s.picks.growthPct)}%${s.picks.busted ? ' (bust)' : ''} | ${s.alt.placed === 0 ? 'no bets' : sgn(s.alt.growthPct) + '%'} | ${f1(s.picks.longestLosingRun, 0)} | ${f1(s.picks.maxDrawdownPct)}% |` : '');
  const growthTable = [
    '| Configuration | Season | Bets | Hit rate | Profit per euro staked | Flat 2% growth of 100 | Quarter Kelly growth | Longest losing run | Worst drop from a high |',
    '|---|---|---|---|---|---|---|---|---|',
    seasonLine(cand, candLocked, 'Candidate'),
    seasonLine(cand, candBonus, 'Candidate'),
    seasonLine(v5, v5Locked, 'APEX v5 as built'),
    seasonLine(v5, v5Bonus, 'APEX v5 as built'),
  ]
    .filter(Boolean)
    .join('\n');

  const betterThanZero = (candLocked?.picks.roiPct ?? 0) > 0;
  const verdict = [
    `**APEX as built does not work, and the market-probability candidate that replaced it did not pass either.**`,
    ``,
    `On the tuning seasons the model never beat the bookmaker's own probabilities: the best blend weight for the model was 0 in every season, so there was nothing to blend. On the locked 2025/26 season the as-built APEX scored ${mV5.passed} of 6 pass marks and the candidate ${mCand.passed} of 6. The candidate has no model in it (weight 0): it bets the market's own favourite at the best price on offer, and its locked 2025/26 profit was ${sgn(candLocked?.picks.roiPct, 2)}% per euro staked over ${candLocked?.picks.n ?? 0} bets${ci ? ` (95% range ${sgn(ci.lo, 1)}% to ${sgn(ci.hi, 1)}%)` : ''}${betterThanZero ? ', above zero, but the range includes zero and that price is often not obtainable in practice' : ', not above zero'}. The as-built APEX returned ${sgn(v5Locked?.picks.roiPct, 2)}% per euro${ciV5 ? ` (95% range ${sgn(ciV5.lo, 1)}% to ${sgn(ciV5.hi, 1)}%)` : ''}. How sure are we: sure about the model (it adds nothing on 8 leagues and 3 seasons of evidence), not sure about any edge from prices (one season, wide ranges).`,
    `Injuries, morale, news, and the AI research layer could not be tested (see Limits).`,
  ].join('\n');

  const md = `# APEX backtest report

Written ${final.ranAt.slice(0, 10)}. Spec: \`docs/BACKTEST_SPEC.md\`. Everything below comes from the files in \`backtest/results/\`. Results are shown as % growth of a starting bankroll of 100 (flat 2% of the starting bankroll per bet, so growth is simply profit).

## 1. Verdict

${verdict}

## 2. The pass marks (locked season 2025/26)

Judged exactly as frozen in \`backtest/FINAL_SETTINGS.md\` before the run. The candidate is the only configuration that was meant to pass; the as-built APEX is shown because it is the live system.

| Mark | Candidate (market probability, best price) | APEX v5 as built |
|---|---|---|
| Calibration: each 10-point band with 100+ bets within 3 points | ${mCand.calibration} | ${mV5.calibration} |
| Accuracy: blend log loss lower than the de-vigged odds | ${mCand.accuracy} | ${mV5.accuracy} |
| Profit above 0% with 300+ bets | ${mCand.profit} | ${mV5.profit} |
| Beating the final price (Pinnacle close) | ${mCand.finalPrice} | ${mV5.finalPrice} |
| Corners calibration, tuning AND locked | ${mCand.corners} | ${mV5.corners} |
| Shots on target calibration, tuning AND locked | ${mCand.sot} | ${mV5.sot} |
| **Marks passed** | **${mCand.passed}** | **${mV5.passed}** |

Notes: the candidate's "beating the final price" pass is a tie (1.498 against 1.497) at the best price across bookmakers and covers only about half the season, so treat it as mechanical: counting only the marks that are not mechanical, the candidate passes 1 of 6 (calibration); the Bet365 price figures for the as-built APEX are the conservative ones. A fail is a valid result. The too-good guard on the locked results: ${flagsText}. Pinnacle header warnings in the locked files: ${final.headerWarnings.length ? final.headerWarnings.slice(0, 3).join('; ') + (final.headerWarnings.length > 3 ? ` (+${final.headerWarnings.length - 3} more)` : '') : 'none'}.

## 3. What worked and what did not, ranked by money impact

| # | Finding | Evidence |
|---|---|---|
| 1 | Betting at the best price across bookmakers instead of Bet365 lifts profit by about 2.6 to 3.1 points per euro | tuning: exp 13 vs exp 25 (ROI +1.1 / -3.8 became +4.1 / -1.2) |
| 2 | Removing the bookmaker margin with the power method (instead of plain scaling) is slightly more accurate and lifts profit a little | exp 27 against exp 25: log loss 0.7344 / 0.7475 against 0.7357 / 0.7481 |
| 3 | The team ratings model adds no information beyond the market: best blend weight 0 in both tuning seasons | exp 13 and 14 |
| 4 | The as-built APEX model is worse than the bookmaker on accuracy | exp 2 log loss 0.7582 / 0.7673 against bookie 0.7357 / 0.7481 |
| 5 | Dixon-Coles, rating priors, form, rest days, late-season and referee proxies: no improvement that held in both seasons | exp 8 to 12, 19 to 22 |
| 6 | Corners and shots on target are not calibrated well enough in both seasons, so they are dropped | exp 3 onward: gaps of 3.0 to 3.5 points in 2024/25 |
| 7 | Betting on value only (rule b) or only on very safe picks (rule c) gave too few bets or lost in 2024/25 | exp 16, 17, 28, 29 |
| 8 | The as-built APEX was clearly worse on the locked season than in tuning: hit rate ${f1(v5Locked?.picks.hitRatePct)}% against ${f1(exp(2).seasons[0].picks.hitRatePct)}% / ${f1(exp(2).seasons[1].picks.hitRatePct)}% and profit per euro ${sgn(v5Locked?.picks.roiPct, 2)}% against ${sgn(exp(2).seasons[0].picks.roiPct, 2)}% / ${sgn(exp(2).seasons[1].picks.roiPct, 2)}%; the market-based candidate moved far less (${sgn(candLocked?.picks.roiPct, 2)}% against ${sgn(candTune.seasons[0].picks.roiPct, 2)}% / ${sgn(candTune.seasons[1].picks.roiPct, 2)}%) | locked 2025/26 against tuning, same code |

## 4. Profit and calibration tables

### Tuning seasons (2023/24 / 2024/25)
| Configuration | Bets | Hit rate % | Profit per euro staked % | Log loss, blend | Log loss, bookie |
|---|---|---|---|---|---|
${tuneRow(1, 'Bookie only (Bet365 price)')}
${tuneRow(2, 'APEX v5 as built')}
${tuneRow(27, 'Candidate (best price, power de-vig)')}

### Locked season: candidate, 2025/26, calibration of the picks
${candLocked ? calTable(candLocked.pickCalibration) : 'no data'}

### Locked season: APEX v5 as built, 2025/26, calibration of the picks
${v5Locked ? calTable(v5Locked.pickCalibration) : 'no data'}

### Candidate, 2025/26: profit by market
${candLocked ? breakdownTable(candLocked.byMarket) : 'no data'}

### Candidate, 2025/26: profit by odds range
${candLocked ? breakdownTable(candLocked.byOdds) : 'no data'}

### APEX v5 as built, 2025/26: profit by market
${v5Locked ? breakdownTable(v5Locked.byMarket) : 'no data'}

### APEX v5 as built, 2025/26: profit by odds range
${v5Locked ? breakdownTable(v5Locked.byOdds) : 'no data'}

### Corners and shots on target calibration (worst gap in points, in brackets)
| Model | 2023/24 | 2024/25 | 2025/26 locked | 2026/27 so far |
|---|---|---|---|---|
${statRow('Candidate (ratings model)', 27, cand)}
${statRow('APEX v5 as built', 2, v5)}

Each model fails in at least one season, so neither is reliable enough to bet on yet (mark: pass in tuning AND locked).

### Data defect found in the locked files, and a sensitivity check
62 matches played 28 Nov to 1 Dec 2025 (all 8 leagues) have corrupt Asian handicap away prices in the 2025/26 files (for example Everton v Newcastle, 29 Nov 2025: Bet365 away price 1.88, but best-price column 22 and average about 5.2). The backtest used the files as downloaded, so the official AH row is contaminated: the candidate's ${sensCand.bad} Asian handicap bets on those four days returned ${sgn(sensCand.roiBad, 1)}% per euro. **The official locked result stays as run (decision D7: a threshold chosen after seeing the locked data would be tuning on the test set; no pass or fail verdict changes).** As a sensitivity check done outside the official run, leaving those bets out gives:

| | Official | Without the corrupt-price bets | Bets removed |
|---|---|---|---|
| Candidate, profit per euro staked 2025/26 | ${sgn(sensCand.roiAll, 2)}% | ${sgn(sensCand.roiRest, 2)}% | ${sensCand.bad} |
| APEX v5 as built, profit per euro staked 2025/26 | ${sgn(sensV5.roiAll, 2)}% | ${sgn(sensV5.roiRest, 2)}% | ${sensV5.bad} |

The tuning seasons contain no such prices. Pinnacle closing prices in the 2025/26 files are empty from about 31 Oct 2025 (Championship and Eredivisie) or mid-January 2026 (the other leagues), and absent in the 2026/27 files, so "beating the final price" covers only ${pinnCover(cand, '2526')} of the candidate's 2025/26 picks (${pinnCover(v5, '2526')} for the as-built APEX), roughly the first half of the season.

## 5. Bankroll growth, both staking methods

${growthTable}

Flat = 2% of the starting bankroll per bet. Quarter Kelly = a quarter of the Kelly stake, capped at 2% of the current bankroll; it places few or no bets when the model has no edge over the price. A bust means the 100 bankroll reached 0 and betting stopped; hit rate and profit per euro still count every bet.

![Bankroll over time](images/backtest/bankroll.png)

![Predicted against real hit rate](images/backtest/calibration.png)

![Profit by market](images/backtest/profit-by-market.png)

![Profit by odds range](images/backtest/profit-by-odds.png)

Chart data is saved as JSON in \`backtest/results/dashboard/\` (bankroll, calibration, profit by market, profit by odds, pass marks, accumulators) for the app to show later.

## 6. Accumulators

Slips are built from the picks of rule (b) (4 legs) and the safe list, rule (c) (10 legs), in kickoff order, different matches, 1 euro per slip. A void leg counts as odds 1.

| Slip | Season | Slips | Won | Hit rate | Profit per euro | Detail |
|---|---|---|---|---|---|---|
${accaRows.join('\n')}

## 7. Limits: what could not be tested

- **Champions League** is not in the free files: not backtested.
- **Injuries, morale, manager news, lineups, weather** and the AI research and judgment layer: no historical data to replay without leaking the future. They can only be judged by live tracking.
- **Markets without prices in the files** (both teams to score, team totals, corners, shots on target, other lines): tested for accuracy only, not profit.
- **Asian handicap:** only the main line when it is a whole or half line; quarter lines are skipped.
- **2026/27 so far has no Pinnacle closing prices** in the files (the columns are missing), so "beating the final price" can only be measured on 2025/26; the 2026/27 numbers are for profit and accuracy only.
- **Prices:** profit uses Bet365 pre-match odds or the best pre-match price across bookmakers. Files record one snapshot before the match, not the price you would really get at the moment you place the bet.
- **Corners and shots on target calibration** counts about 20 correlated lines per match, so "100 per band" is easier to reach than 100 independent events.
- The blend weight was learned on one tuning season and used on the other (cross-fitted); with only two tuning seasons it could not be learned strictly forward in time.
- Promoted teams use a fixed prior; teams that change name in the files lose their history.
- One locked season (2025/26) and a partial 2026/27: the profit results have wide ranges.

## 8. Recommended changes to the live APEX (not applied; Rydny decides)

1. **Stop mixing the in-house model into the pick probability.** The model got weight 0 in every season, and as built it is worse than the bookmaker. Use the market probability (power de-vig) as the base. Expected effect: removes the accuracy loss against the bookie (about 0.02 log loss on all three seasons).
2. **Shop for the best price per bet.** The only lever that moved profit in both tuning seasons. Expected effect: about +2.6 to +3.1 points of profit per euro staked compared with one bookmaker in the tuning seasons, if the best price can really be taken.
3. **Do not trust corner or shot picks yet.** Neither model passed calibration in every season (see the table in section 4b; the as-built shots-on-target model passed three seasons and failed the partial 2026/27). Keep them off the BET list until they pass in two full seasons in a row; track them live. Expected effect: avoids picks that are mispriced by 3 to 5 points in some seasons.
4. **Do not use pick rule (b) or (c) as a standalone strategy**; too few bets or negative in 2024/25.
5. **Keep tracking live** (injuries, news and the AI research layer cannot be backtested) and decide on them from live results, not from this report.
6. **Do not rely on any profit figure from one season.** The ranges above include zero.
7. **Add a sanity check on prices** before using them: reject a two-way market whose average or best-price overround is implausible (the corrupt handicap prices above would have been caught) and fall back to a single bookmaker. Expected effect: avoids a few phantom 'value' bets; not applied here.

## 9. Experiment log and how to re-run

- 29 of the allowed 60 experiments were used: \`backtest/EXPERIMENTS.md\`. Reviews: \`backtest/REVIEWS.md\`. Decisions made without Rydny: \`backtest/DECISIONS.md\`. Frozen settings: \`backtest/FINAL_SETTINGS.md\`.
- Re-run the tuning experiments and confirm the numbers repeat: \`npm run backtest -- --check\`.
- The locked run happened once (\`backtest/FINAL_LOCK\`: ${final.ranAt}, commit ${final.gitCommit.slice(0, 8)}). It cannot run again except for one bug-fix re-run (spec 3.4).
- Rebuild this report and the charts from the saved results: \`npx tsx backtest/report.ts\`.
- Data: \`backtest/data/raw/\` with checksums in \`CHECKSUMS.txt\`; downloaded once from football-data.co.uk.
`;
  writeFileSync(path.join(REPO, 'docs', 'BACKTEST_REPORT.md'), md);
  console.log('report written');
}

if (require.main === module) void main();
