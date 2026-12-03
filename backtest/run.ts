// Backtest runner for the TUNING seasons. The locked seasons are never loaded here (see final.ts).
//
//   npm run backtest -- --exp 3          run (or re-check) experiment 3 and log it
//   npm run backtest -- --list           show the registry
//   npm run backtest -- --check          re-run every logged experiment and confirm the numbers repeat
//   npm run backtest -- --final          run ONCE on 2025/26 + 2026/27 (see final.ts)
import './src/sandbox'; // must stay the first import: clears secrets, switches the network off
import { appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { loadTuningData, TUNING_SEASONS, seasonLabel } from './src/data';
import { EXPERIMENTS, MAX_EXPERIMENTS, settingsFor, type Settings } from './src/experiments';
import { scoreSeason, toRecords, type BlendConfig, type LineRec, type SeasonResult } from './src/evaluate';
import { Predictor, type Prediction } from './src/model';
import { learnWeights } from './src/learn';
import { FinalRefused, runFinal } from './final';

const ROOT = __dirname;
const RESULTS = path.join(ROOT, 'results');
const LOG_MD = path.join(ROOT, 'EXPERIMENTS.md');
const LOG_JSON = path.join(RESULTS, 'experiments.json');
const TOO_GOOD = path.join(ROOT, 'TOO_GOOD.flag');

export interface ExperimentResult {
  id: number;
  date: string;
  parent: number | null;
  change: string;
  changedSettings: string[];
  settings: Settings;
  learnedWeights: Record<string, Record<string, number>> | null; // per evaluated season
  seasons: SeasonResult[];
  flags: string[];
  codeVersion: string; // git commit the numbers were produced with
}

function gitHead(): string {
  try {
    const head = execSync('git rev-parse --short HEAD', { cwd: path.join(ROOT, '..'), stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const dirty = execSync('git status --porcelain -- backtest/src backtest/run.ts backtest/final.ts src/lib/engine', { cwd: path.join(ROOT, '..'), stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return dirty ? head + '+uncommitted' : head;
  } catch {
    return 'unknown';
  }
}

const predCache = new Map<string, Prediction[]>();
export function predictionsFor(model: Settings['model'], matches: ReturnType<typeof loadTuningData>['tuning'], store: ReturnType<typeof loadTuningData>['store']): Prediction[] {
  const key = JSON.stringify(model);
  const hit = predCache.get(key);
  if (hit) return hit;
  const predictor = new Predictor(store, model);
  const preds = matches.map((m) => predictor.predict(m));
  predCache.set(key, preds);
  return preds;
}

export function evaluateSettings(settings: Settings, preds: Prediction[]): { seasons: SeasonResult[]; learned: Record<string, Record<string, number>> | null } {
  const bySeason = (s: string) => preds.filter((p) => p.match.season === s);
  const seasons: SeasonResult[] = [];
  const learned: Record<string, Record<string, number>> = {};
  for (const season of TUNING_SEASONS) {
    let blend: BlendConfig = settings.eval.blend;
    if (settings.eval.learnBlend) {
      // cross-fit: the weights used on this season were learned on the OTHER tuning season
      const other = TUNING_SEASONS.filter((s) => s !== season);
      const otherRecs: LineRec[] = toRecords(preds.filter((p) => other.includes(p.match.season as (typeof TUNING_SEASONS)[number])), { ...blend, weights: {}, defaultWeight: 1 });
      const w = learnWeights(otherRecs, blend.mode);
      learned[season] = w;
      blend = { ...blend, weights: w };
    }
    const recs = toRecords(bySeason(season), blend, settings.eval.price);
    seasons.push(scoreSeason(season, recs, { ...settings.eval, blend }));
  }
  return { seasons, learned: settings.eval.learnBlend ? learned : null };
}

const f1 = (x: number | null | undefined, d = 1) => (x === null || x === undefined || !Number.isFinite(x) ? '-' : x.toFixed(d));
const pair = (f: (s: SeasonResult) => string, r: SeasonResult[]) => r.map(f).join(' / ');

export function flagsFor(seasons: SeasonResult[]): string[] {
  const flags: string[] = [];
  for (const s of seasons) {
    const a = s.accuracy;
    if (a.pinnacle !== null && a.blendOnPinnacleItems !== null && a.blendOnPinnacleItems < a.pinnacle - 0.002) flags.push(`TOO GOOD ${seasonLabel(s.season)}: blend log loss ${a.blendOnPinnacleItems.toFixed(4)} beats Pinnacle closing ${a.pinnacle.toFixed(4)} by more than 0.002`);
    if (s.picks.placed >= 300 && (s.picks.roiPct ?? 0) > 10) flags.push(`TOO GOOD ${seasonLabel(s.season)}: ${s.picks.n} bets, ROI ${f1(s.picks.roiPct)}%`);
  }
  return flags;
}

export function rowFor(r: ExperimentResult): string {
  const flat = (s: SeasonResult) => (r.settings.eval.staking === 'flat' ? s.picks : s.alt);
  const kelly = (s: SeasonResult) => (r.settings.eval.staking === 'flat' ? s.alt : s.picks);
  const growth = (x: SeasonResult['picks']) => (x.placed === 0 ? 'no bets' : x.busted ? `${f1(x.growthPct)} (bust)` : f1(x.growthPct));
  const ss = r.seasons;
  const ll = (s: SeasonResult) => `${f1(s.accuracy.apexBlend, 4)}:${f1(s.accuracy.bookie, 4)}`;
  const llPs = (s: SeasonResult) => `${f1(s.accuracy.blendOnPinnacleItems, 4)}:${f1(s.accuracy.bookieOnPinnacleItems, 4)}:${f1(s.accuracy.pinnacle, 4)}`;
  const cal = (s: SeasonResult) => (s.pickCalVerdict.pass ? 'pass' : `fail(${f1(s.pickCalVerdict.worstGap)})`);
  const close = (s: SeasonResult) => `${f1(s.close.avgPickOdds, 3)}v${f1(s.close.avgCloseOdds, 3)}`;
  const stat = (v: { verdict: { pass: boolean; worstGap: number | null } }) => (v.verdict.pass ? 'pass' : `fail(${f1(v.verdict.worstGap)})`);
  return `| ${r.id} | ${r.date} | ${r.parent ?? '-'} | ${r.change} | ${pair((s) => String(s.picks.n), ss)} | ${pair((s) => f1(s.picks.hitRatePct), ss)} | ${pair((s) => f1(s.picks.roiPct), ss)} | ${pair((s) => growth(flat(s)), ss)} | ${pair((s) => growth(kelly(s)), ss)} | ${pair(ll, ss)} | ${pair(llPs, ss)} | ${pair(cal, ss)} | ${pair(close, ss)} | ${pair((s) => stat(s.corners), ss)} | ${pair((s) => stat(s.sot), ss)} | ${r.flags.length ? r.flags.join('; ') : '-'} |`;
}

const HEADER = `# Experiment log

One row per experiment, appended by \`npm run backtest -- --exp N\`. Rules (docs/BACKTEST_SPEC.md section 3.5):
one change per experiment, at most ${MAX_EXPERIMENTS}, tuning seasons only (2023/24 and 2024/25), every result must hold in both.
Columns with two numbers read **2023/24 / 2024/25**. "Growth" is % growth of a 100 bankroll. "LL" is log loss
(lower is better): APEX blend and the bookie (de-vigged market average) on all priced items, then the same
items that also have a Pinnacle closing price, with Pinnacle closing as a third number.
"Odds v close" is the average odds of the picks against the average Pinnacle closing odds of the same picks.
Corners and SOT columns are the calibration pass mark (10-point bands with 100+ lines within 3 points).

Guard wording (spec section 3.6, fixed 2026-12-03, approved by Rydny): "too good" means ROI (profit per euro staked) above +10%
over 300+ bets, or beating Pinnacle closing log loss by more than 0.002. Growth of a 100 bankroll is reported but is not a trigger.

Engine change logged here (spec section 3.1): \`generateLadder()\` in src/lib/engine/ladder.ts gained an optional
\`goalGrid\` argument so the Dixon-Coles score grid can be used. Default behaviour is unchanged and tested.

| # | Date | Parent | The one change | Picks | Hit % | ROI % | Growth % flat | Growth % Kelly | LL blend:bookie | LL on Pinnacle items blend:bookie:Pinnacle | Pick calibration | Odds v close | Corners cal | SOT cal | Flags |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
`;

function loadLog(): ExperimentResult[] {
  return existsSync(LOG_JSON) ? (JSON.parse(readFileSync(LOG_JSON, 'utf8')) as ExperimentResult[]) : [];
}

const LOCK = path.join(RESULTS, 'run.lock');
function takeLock() {
  // the lock holds the pid of the run; a lock whose process is gone is stale and is taken over
  if (existsSync(LOCK)) {
    const pid = Number(readFileSync(LOCK, 'utf8').trim());
    let alive = false;
    try {
      process.kill(pid, 0);
      alive = Number.isInteger(pid) && pid > 0;
    } catch {
      alive = false;
    }
    if (alive) {
      console.error(`Another backtest run is in progress (pid ${pid}, backtest/results/run.lock). Wait for it.`);
      process.exit(5);
    }
    unlinkSync(LOCK);
  }
  try {
    writeFileSync(LOCK, String(process.pid), { flag: 'wx' });
  } catch {
    console.error('Another backtest run just started (backtest/results/run.lock).');
    process.exit(5);
  }
  const drop = () => {
    try {
      unlinkSync(LOCK);
    } catch {
      /* already gone */
    }
  };
  process.on('exit', drop);
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => process.exit(130));
}

export function runExperiment(id: number, data = loadTuningData()): ExperimentResult {
  const { settings, changed, parent } = settingsFor(id);
  const exp = EXPERIMENTS.find((e) => e.id === id)!;
  if (parent === null ? changed.length > 1 : changed.length !== 1) throw new Error(`Experiment ${id} changes ${changed.length} settings (${changed.join(', ') || 'none'}). One change per experiment.`);
  const preds = predictionsFor(settings.model, data.tuning, data.store);
  const { seasons, learned } = evaluateSettings(settings, preds);
  return { id, date: new Date().toISOString().slice(0, 10), parent, change: exp.change, changedSettings: changed, settings, learnedWeights: learned, seasons, flags: flagsFor(seasons), codeVersion: gitHead() };
}

function main() {
  const args = process.argv.slice(2);
  mkdirSync(RESULTS, { recursive: true });
  if (!args.includes('--list')) takeLock();
  if (args.includes('--rebuild')) {
    // same experiments, re-run with the current code, log rewritten from scratch (used after a code fix)
    for (const f of [LOG_MD, LOG_JSON]) if (existsSync(f)) unlinkSync(f);
    const data = loadTuningData();
    for (const e of EXPERIMENTS) if (!one(e.id, data, [])) return;
    return;
  }
  if (args.includes('--list')) {
    for (const e of EXPERIMENTS) console.log(`${e.id}\tparent ${e.parent ?? '-'}\t${e.change}`);
    return;
  }
  if (args.includes('--final')) {
    try {
      runFinal(args);
    } catch (e) {
      if (e instanceof FinalRefused) {
        console.error(e.message);
        process.exit(6);
      }
      throw e;
    }
    return;
  }
  const log = loadLog();
  if (args.includes('--check')) {
    const data = loadTuningData();
    let bad = 0;
    for (const old of log) {
      const again = runExperiment(old.id, data);
      const same = JSON.stringify(again.seasons) === JSON.stringify(old.seasons);
      console.log(`experiment ${old.id}: ${same ? 'same numbers' : 'DIFFERENT NUMBERS'}`);
      if (!same) bad++;
    }
    process.exit(bad ? 1 : 0);
  }
  const i = args.indexOf('--exp');
  if (i < 0) {
    console.log('usage: --exp N[,M,...] | --list | --check');
    return;
  }
  const data = loadTuningData();
  for (const id of args[i + 1].split(',').map(Number)) if (!one(id, data, log)) return;
}

function one(id: number, data: ReturnType<typeof loadTuningData>, log: ExperimentResult[]): boolean {
  if (existsSync(TOO_GOOD)) {
    console.error('A TOO GOOD flag is open (backtest/TOO_GOOD.flag). Find the leak, write what you found in EXPERIMENTS.md, delete the flag, then continue (spec section 3.6).');
    process.exit(3);
  }
  const done = log.find((r) => r.id === id) ?? loadLog().find((r) => r.id === id);
  const result = runExperiment(id, data);
  if (done) {
    const same = JSON.stringify(done.seasons) === JSON.stringify(result.seasons);
    console.log(`Experiment ${id} was already logged. Re-run gives ${same ? 'the same numbers (reproducible).' : 'DIFFERENT numbers: something is not deterministic.'}`);
    if (!same) process.exit(1);
  } else {
    if (loadLog().length >= MAX_EXPERIMENTS) {
      console.error(`Experiment cap (${MAX_EXPERIMENTS}) reached. Stop and report (spec section 3.5).`);
      process.exit(4);
    }
    if (!existsSync(LOG_MD)) writeFileSync(LOG_MD, HEADER);
    appendFileSync(LOG_MD, rowFor(result) + '\n');
    writeFileSync(LOG_JSON, JSON.stringify([...loadLog(), result], null, 1));
    writeFileSync(path.join(RESULTS, `exp-${id}.json`), JSON.stringify(result, null, 1));
    console.log(`logged experiment ${id}`);
  }
  console.log(rowFor(result));
  if (result.flags.length) {
    writeFileSync(TOO_GOOD, result.flags.join('\n') + '\n');
    console.error('\nSTOP: ' + result.flags.join('\n'));
    process.exit(3);
  }
  return true;
}

if (require.main === module) main();
