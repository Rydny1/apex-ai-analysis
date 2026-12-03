// THE FINAL RUN (docs/BACKTEST_SPEC.md sections 3.4 and 5): the only code that loads 2025/26 and 2026/27.
//
//   npm run backtest -- --final
//
// It runs ONCE. Before it opens the locked files it writes backtest/FINAL_LOCK (timestamp + a hash of
// the code and of FINAL_SETTINGS.json). A second --final is refused. The one exception (spec 3.4,
// approved by Rydny 2026-12-03): a bug found after the final run is fixed and the final run is repeated
// once with --final --bugfix-rerun "<what the bug was>". Both results are kept side by side.
import './src/sandbox'; // first import: no keys, no network
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { LOCKED_SEASONS, loadLockedSeasons, loadTuningData, TUNING_SEASONS, type Match } from './src/data';
import { DataStore } from './src/data';
import { scoreSeason, toRecords, type SeasonResult } from './src/evaluate';
import { settingsFor, type Settings } from './src/experiments';
import { learnWeights } from './src/learn';
import { Predictor } from './src/model';

const ROOT = __dirname;
const REPO = path.join(ROOT, '..');
const LOCK = path.join(ROOT, 'FINAL_LOCK');
const RERUN_LOCK = path.join(ROOT, 'FINAL_RERUN_LOCK');
const SETTINGS_JSON = path.join(ROOT, 'FINAL_SETTINGS.json');

function filesUnder(dir: string, keep: (f: string) => boolean): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === '__tests__' || name === 'node_modules') continue;
      out.push(...filesUnder(full, keep));
    } else if (keep(full)) out.push(full);
  }
  return out;
}

export function codeHash(): string {
  const files = [
    ...filesUnder(path.join(ROOT, 'src'), (f) => f.endsWith('.ts')),
    path.join(ROOT, 'run.ts'),
    path.join(ROOT, 'final.ts'),
    SETTINGS_JSON,
    ...filesUnder(path.join(REPO, 'src', 'lib', 'engine'), (f) => f.endsWith('.ts')),
  ];
  const h = createHash('sha256');
  for (const f of files) {
    h.update(path.relative(REPO, f));
    h.update(readFileSync(f));
  }
  return h.digest('hex');
}

export interface FinalFile {
  experiment: number;
  settings: Settings;
  note: string;
}

export interface FinalResult {
  ranAt: string;
  codeHash: string;
  run: 'first' | 'bugfix-rerun';
  bugfixReason: string | null;
  experiment: number;
  blendWeights: Record<string, number> | null;
  seasons: SeasonResult[];
  bets: { season: string; league: string; kickoff: string; home: string; away: string; market: string; line: number | null; side: string; p: number; pApex: number; pBookie: number | null; odds: number; outcome: string | null; closeOdds: number | null }[];
}

export function runFinal(args: string[]): void {
  const rerun = args.includes('--bugfix-rerun');
  const reason = rerun ? (args[args.indexOf('--bugfix-rerun') + 1] ?? '') : '';
  if (existsSync(LOCK) && !rerun) {
    console.error('REFUSED: backtest/FINAL_LOCK exists, so the final run has already happened (spec 3.4).');
    process.exit(6);
  }
  if (rerun) {
    if (!existsSync(LOCK)) {
      console.error('REFUSED: --bugfix-rerun only applies after a first final run.');
      process.exit(6);
    }
    if (existsSync(RERUN_LOCK)) {
      console.error('REFUSED: the one allowed bug-fix re-run has already been used.');
      process.exit(6);
    }
    if (reason.length < 10) {
      console.error('REFUSED: say what the bug was: --final --bugfix-rerun "<description>".');
      process.exit(6);
    }
  }
  if (!existsSync(SETTINGS_JSON)) {
    console.error('REFUSED: write backtest/FINAL_SETTINGS.json (and FINAL_SETTINGS.md) first (spec section 5).');
    process.exit(6);
  }
  const frozen = JSON.parse(readFileSync(SETTINGS_JSON, 'utf8')) as FinalFile;
  const registry = settingsFor(frozen.experiment).settings;
  if (JSON.stringify(registry) !== JSON.stringify(frozen.settings)) {
    console.error('REFUSED: FINAL_SETTINGS.json does not match the experiment registry.');
    process.exit(6);
  }

  // 1. lock first, 2. only then open the locked files
  const hash = codeHash();
  const stamp = new Date().toISOString();
  writeFileSync(rerun ? RERUN_LOCK : LOCK, JSON.stringify({ at: stamp, codeHash: hash, reason: reason || null }, null, 1));

  const tuning = loadTuningData();
  const locked: Match[] = loadLockedSeasons();
  const store = new DataStore([...tuning.warmup, ...tuning.tuning, ...locked]);
  const settings = frozen.settings;

  // blend weights: learned on BOTH tuning seasons together, then frozen
  let weights: Record<string, number> | null = null;
  let blend = settings.eval.blend;
  if (settings.eval.learnBlend) {
    const tp = new Predictor(tuning.store, settings.model);
    const recs = toRecords(tuning.tuning.map((m) => tp.predict(m)), { ...blend, weights: {}, defaultWeight: 1 });
    weights = learnWeights(recs, blend.mode);
    blend = { ...blend, weights };
  }

  const predictor = new Predictor(store, settings.model);
  const preds = locked.map((m) => predictor.predict(m));
  const records = toRecords(preds, blend, settings.eval.price);
  const seasons: SeasonResult[] = [];
  const bets: FinalResult['bets'] = [];
  const evalCfg = { ...settings.eval, blend };
  void TUNING_SEASONS;
  for (const season of LOCKED_SEASONS) {
    const inSeason = records.filter((r) => r.match.season === season);
    if (inSeason.length === 0) continue;
    seasons.push(scoreSeason(season, records, evalCfg));
  }
  void bets;

  const result: FinalResult = { ranAt: stamp, codeHash: hash, run: rerun ? 'bugfix-rerun' : 'first', bugfixReason: reason || null, experiment: frozen.experiment, blendWeights: weights, seasons, bets: finalBets(records, evalCfg) };
  writeFileSync(path.join(ROOT, 'results', rerun ? 'final-rerun.json' : 'final.json'), JSON.stringify(result, null, 1));
  for (const s of seasons) {
    console.log(`${s.season}: ${s.matches} matches, ${s.picks.n} picks, hit ${s.picks.hitRatePct?.toFixed(1)}%, ROI ${s.picks.roiPct?.toFixed(2)}%, growth ${s.picks.growthPct.toFixed(1)}%, log loss blend ${s.accuracy.apexBlend.toFixed(4)} vs bookie ${s.accuracy.bookie.toFixed(4)}`);
  }
}

import { closingOddsFor, selectBets, type EvalConfig, type LineRec } from './src/evaluate';
function finalBets(records: LineRec[], cfg: EvalConfig): FinalResult['bets'] {
  const out: FinalResult['bets'] = [];
  for (const season of LOCKED_SEASONS) {
    for (const b of selectBets(records.filter((r) => r.match.season === season), cfg.pick)) {
      out.push({ season, league: b.match.league, kickoff: new Date(b.match.kickoffMs).toISOString(), home: b.match.home, away: b.match.away, market: b.market, line: b.line, side: b.side, p: b.p, pApex: b.pApex, pBookie: b.pBookie, odds: b.odds as number, outcome: b.outcome, closeOdds: closingOddsFor(b) });
    }
  }
  return out;
}

if (require.main === module) runFinal(process.argv.slice(2));
