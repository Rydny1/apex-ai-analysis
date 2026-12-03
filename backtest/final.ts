// THE FINAL RUN (docs/BACKTEST_SPEC.md sections 3.4 and 5): the only code that loads 2025/26 and 2026/27.
//
//   npm run backtest -- --final            (the only way in; run.ts calls runFinal)
//
// What it does, in this order:
//   1. refuses unless the frozen settings exist (FINAL_SETTINGS.json + .md), every frozen experiment is in the
//      log, and the git working tree is clean (so the code that ran is a reviewable commit);
//   2. checks the 16 locked files against CHECKSUMS.txt (bytes only), then creates backtest/FINAL_LOCK atomically (flag 'wx': the create IS the guard) holding the time, the git
//      commit and a hash of the code, the settings, the lockfile and the data checksums;
//   3. only then parses the locked CSV files;
//   4. scores every frozen configuration in this one invocation and saves backtest/results/final.json.
// A second --final is refused. The one exception (spec 3.4, approved by Rydny 2026-12-03): a bug found after the
// final run is fixed and the run repeated once with  --final --bugfix-rerun "<what the bug was>". The code hash
// must differ from the first run (a fix was made). Both results are kept side by side.
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { LOCKED_SEASONS, loadLockedSeasons, loadTuningData, DataStore, type Match } from './src/data';
import { closingOddsFor, scoreSeason, selectBets, toRecords, type LineRec, type SeasonResult } from './src/evaluate';
import { settingsFor, type Settings } from './src/experiments';
import { learnWeights } from './src/learn';
import { Predictor } from './src/model';

const ROOT = __dirname;
const REPO = path.join(ROOT, '..');

export interface FrozenConfig {
  label: string;
  experiment: number;
  settings: Settings;
}
export interface FinalFile {
  note: string;
  configs: FrozenConfig[];
}

export interface BetRow {
  season: string;
  league: string;
  kickoff: string;
  home: string;
  away: string;
  market: string;
  line: number | null;
  side: string;
  p: number;
  pApex: number;
  pBookie: number | null;
  odds: number;
  outcome: string | null;
  closeOdds: number | null;
}
export interface ConfigResult {
  label: string;
  experiment: number;
  blendWeights: Record<string, number> | null;
  seasons: SeasonResult[];
  bets: BetRow[];
}
export interface FinalResult {
  ranAt: string;
  gitCommit: string;
  codeHash: string;
  run: 'first' | 'bugfix-rerun';
  bugfixReason: string | null;
  configs: ConfigResult[];
}

// Everything the run touches from outside, so tests can stub it without reading the locked files.
export interface Deps {
  root: string;
  loadLocked: () => Match[];
  verifyLockedChecksums: () => string[]; // returns the problems found (empty = fine)
  gitCommit: () => string;
  gitDirty: () => string[]; // changed or untracked files that matter (empty = clean)
  codeHash: () => string;
  now: () => string;
  log: (s: string) => void;
}

function filesUnder(dir: string, keep: (f: string) => boolean): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === 'node_modules' || name === 'results' || name === 'scratch') continue;
      out.push(...filesUnder(full, keep));
    } else if (keep(full)) out.push(full);
  }
  return out;
}

export function realCodeHash(): string {
  const files = [
    ...filesUnder(path.join(ROOT, 'src'), (f) => f.endsWith('.ts')),
    ...filesUnder(path.join(ROOT, 'tests'), (f) => f.endsWith('.ts')),
    path.join(ROOT, 'run.ts'),
    path.join(ROOT, 'final.ts'),
    path.join(ROOT, 'FINAL_SETTINGS.json'),
    path.join(ROOT, 'FINAL_SETTINGS.md'),
    path.join(ROOT, 'data', 'raw', 'CHECKSUMS.txt'),
    path.join(REPO, 'package.json'),
    path.join(REPO, 'package-lock.json'),
    ...filesUnder(path.join(REPO, 'src', 'lib', 'engine'), (f) => f.endsWith('.ts') && !f.includes('__tests__')),
  ];
  const h = createHash('sha256');
  for (const f of files) {
    h.update(path.relative(REPO, f));
    h.update(readFileSync(f));
  }
  return h.digest('hex');
}

function realVerifyLockedChecksums(): string[] {
  const lines = readFileSync(path.join(ROOT, 'data', 'raw', 'CHECKSUMS.txt'), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  const problems: string[] = [];
  let seen = 0;
  for (const line of lines) {
    const [sum, name] = line.split(/\s+/);
    if (!LOCKED_SEASONS.some((s) => name.startsWith(s + '_'))) continue;
    seen++;
    const actual = createHash('sha256').update(readFileSync(path.join(ROOT, 'data', 'raw', name))).digest('hex');
    if (actual !== sum) problems.push(`${name}: checksum differs from the one saved at download`);
  }
  if (seen !== LOCKED_SEASONS.length * 8) problems.push(`expected ${LOCKED_SEASONS.length * 8} locked files in CHECKSUMS.txt, found ${seen}`);
  return problems;
}

function git(cmd: string): string {
  return execSync(`git ${cmd}`, { cwd: REPO, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
}

export const REAL_DEPS: Deps = {
  root: ROOT,
  loadLocked: loadLockedSeasons,
  verifyLockedChecksums: realVerifyLockedChecksums,
  gitCommit: () => git('rev-parse HEAD'),
  gitDirty: () => {
    const tracked = git('status --porcelain -uno').split('\n').filter(Boolean);
    const untracked = git('status --porcelain -unormal -- backtest/src backtest/tests backtest/run.ts backtest/final.ts backtest/FINAL_SETTINGS.json backtest/FINAL_SETTINGS.md src/lib/engine package.json package-lock.json')
      .split('\n')
      .filter((l) => l.startsWith('??'));
    return [...tracked, ...untracked];
  },
  codeHash: realCodeHash,
  now: () => new Date().toISOString(),
  log: (s) => console.log(s),
};

export class FinalRefused extends Error {}

export function runFinal(args: string[], deps: Deps = REAL_DEPS): FinalResult {
  const lockPath = path.join(deps.root, 'FINAL_LOCK');
  const rerunPath = path.join(deps.root, 'FINAL_RERUN_LOCK');
  const rerun = args.includes('--bugfix-rerun');
  const reason = rerun ? (args[args.indexOf('--bugfix-rerun') + 1] ?? '') : '';
  const refuse = (m: string): never => {
    throw new FinalRefused('REFUSED: ' + m);
  };

  if (existsSync(lockPath) && !rerun) refuse('backtest/FINAL_LOCK exists, so the final run has already happened (spec 3.4).');
  if (rerun) {
    if (!existsSync(lockPath)) refuse('--bugfix-rerun only applies after a first final run.');
    if (existsSync(rerunPath)) refuse('the one allowed bug-fix re-run has already been used.');
    if (reason.length < 10) refuse('say what the bug was: --final --bugfix-rerun "<description>".');
  }
  const settingsJson = path.join(deps.root, 'FINAL_SETTINGS.json');
  if (!existsSync(settingsJson) || !existsSync(path.join(deps.root, 'FINAL_SETTINGS.md'))) refuse('write backtest/FINAL_SETTINGS.json and FINAL_SETTINGS.md first (spec section 5).');
  const frozen = JSON.parse(readFileSync(settingsJson, 'utf8')) as FinalFile;
  if (!frozen.configs?.length) refuse('FINAL_SETTINGS.json has no configurations.');
  const logPath = path.join(deps.root, 'results', 'experiments.json');
  const logged = existsSync(logPath) ? (JSON.parse(readFileSync(logPath, 'utf8')) as { id: number }[]).map((r) => r.id) : [];
  for (const c of frozen.configs) {
    if (!logged.includes(c.experiment)) refuse(`experiment ${c.experiment} is not in the experiment log.`);
    if (JSON.stringify(settingsFor(c.experiment).settings) !== JSON.stringify(c.settings)) refuse(`FINAL_SETTINGS.json does not match the registry for experiment ${c.experiment}.`);
  }
  const dirty = deps.gitDirty();
  if (dirty.length > 0) refuse(`the git working tree is not clean (commit first so the code is reviewable): ${dirty.slice(0, 5).join('; ')}`);

  const hash = deps.codeHash();
  if (rerun) {
    const first = JSON.parse(readFileSync(lockPath, 'utf8')) as { codeHash: string };
    if (first.codeHash === hash) refuse('the code is identical to the first final run, so no bug was fixed.');
  }
  // the locked files are hashed (bytes only, nothing is parsed) BEFORE the lock, so a bad copy does not burn the one run
  const problems = deps.verifyLockedChecksums();
  if (problems.length > 0) refuse('locked data does not match the download: ' + problems.join('; '));
  const stamp = deps.now();
  // the atomic create is the guard: two runs at once cannot both get past this line
  try {
    writeFileSync(rerun ? rerunPath : lockPath, JSON.stringify({ at: stamp, gitCommit: deps.gitCommit(), codeHash: hash, reason: reason || null }, null, 1), { flag: 'wx' });
  } catch {
    refuse('the lock file could not be created (another final run?).');
  }

  // only now are the locked files opened (parsed)
  const tuning = loadTuningData();
  const locked = deps.loadLocked();
  const store = new DataStore([...tuning.warmup, ...tuning.tuning, ...locked]);

  const configs: ConfigResult[] = [];
  for (const cfg of frozen.configs) {
    const settings = cfg.settings;
    let blend = settings.eval.blend;
    let weights: Record<string, number> | null = null;
    if (settings.eval.learnBlend) {
      // learned on BOTH tuning seasons together, then frozen
      const tp = new Predictor(tuning.store, settings.model);
      const recs = toRecords(tuning.tuning.map((m) => tp.predict(m)), { ...blend, weights: {}, defaultWeight: 1 }, settings.eval.price);
      weights = learnWeights(recs, blend.mode);
      blend = { ...blend, weights };
    }
    const predictor = new Predictor(store, settings.model);
    const records = toRecords(locked.map((m) => predictor.predict(m)), blend, settings.eval.price);
    const evalCfg = { ...settings.eval, blend };
    const seasons: SeasonResult[] = [];
    const bets: BetRow[] = [];
    for (const season of LOCKED_SEASONS) {
      const inSeason = records.filter((r) => r.match.season === season);
      if (inSeason.length === 0) continue;
      seasons.push(scoreSeason(season, records, evalCfg));
      for (const b of selectBets(inSeason, evalCfg.pick)) bets.push(betRow(season, b));
    }
    configs.push({ label: cfg.label, experiment: cfg.experiment, blendWeights: weights, seasons, bets });
    for (const s of seasons) deps.log(`[${cfg.label}] ${s.season}: ${s.matches} matches, ${s.picks.n} picks, hit ${s.picks.hitRatePct?.toFixed(1)}%, ROI ${s.picks.roiPct?.toFixed(2)}%, log loss blend ${s.accuracy.apexBlend.toFixed(4)} vs bookie ${s.accuracy.bookie.toFixed(4)}`);
  }
  const result: FinalResult = { ranAt: stamp, gitCommit: deps.gitCommit(), codeHash: hash, run: rerun ? 'bugfix-rerun' : 'first', bugfixReason: reason || null, configs };
  const out = path.join(deps.root, 'results', rerun ? 'final-rerun.json' : 'final.json');
  writeFileSync(out + '.tmp', JSON.stringify(result, null, 1));
  renameSync(out + '.tmp', out);
  return result;
}

function betRow(season: string, b: LineRec): BetRow {
  return { season, league: b.match.league, kickoff: new Date(b.match.kickoffMs).toISOString(), home: b.match.home, away: b.match.away, market: b.market, line: b.line, side: b.side, p: b.p, pApex: b.pApex, pBookie: b.pBookie, odds: b.odds as number, outcome: b.outcome, closeOdds: closingOddsFor(b) };
}
