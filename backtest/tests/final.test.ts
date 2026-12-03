// Tests for the guard around the final run (spec 3.4). They use a temporary folder and a stub loader, so the
// real locked CSV files are never opened.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadTuningData, type Match } from '../src/data';
import { settingsFor } from '../src/experiments';
import { runFinal, FinalRefused, type Deps } from '../final';

const { tuning } = loadTuningData();
const YEAR = 365 * 86_400_000;
// stand-in "locked" matches: 2024/25 matches moved one year on and labelled 2025/26
const fakeLocked = (): Match[] => tuning.filter((m) => m.season === '2425' && m.league === 'E0').map((m) => ({ ...m, id: 'L' + m.id, season: '2526', kickoffMs: m.kickoffMs + YEAR, availableAtMs: m.availableAtMs + YEAR }));

function setup(experiments = [2]) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'final-'));
  mkdirSync(path.join(root, 'results'));
  writeFileSync(path.join(root, 'results', 'experiments.json'), JSON.stringify(experiments.map((id) => ({ id }))));
  writeFileSync(path.join(root, 'FINAL_SETTINGS.md'), 'frozen');
  writeFileSync(path.join(root, 'FINAL_SETTINGS.json'), JSON.stringify({ note: 'test', configs: [{ label: 'v5', experiment: 2, settings: settingsFor(2).settings }] }));
  const calls: string[] = [];
  let hash = 'hash-1';
  const deps: Deps = {
    root,
    loadLocked: () => {
      calls.push(existsSync(path.join(root, 'FINAL_LOCK')) || existsSync(path.join(root, 'FINAL_RERUN_LOCK')) ? 'locked-before-load' : 'NOT-LOCKED');
      return fakeLocked();
    },
    verifyLockedChecksums: () => [],
    checkLockedHeaders: () => ({ problems: [], warnings: [] }),
    gitCommit: () => 'abc123',
    gitDirty: () => [],
    codeHash: () => hash,
    now: () => '2026-12-03T00:00:00.000Z',
    log: () => undefined,
  };
  return { root, deps, calls, setHash: (h: string) => (hash = h) };
}

describe('final run guard', () => {
  it('writes the lock before the locked data is loaded, runs, and writes the result', () => {
    const t = setup();
    const r = runFinal([], t.deps);
    expect(t.calls).toEqual(['locked-before-load']);
    expect(existsSync(path.join(t.root, 'FINAL_LOCK'))).toBe(true);
    const lock = JSON.parse(readFileSync(path.join(t.root, 'FINAL_LOCK'), 'utf8')) as { codeHash: string; gitCommit: string };
    expect(lock.codeHash).toBe('hash-1');
    expect(lock.gitCommit).toBe('abc123');
    expect(r.configs[0].seasons[0].season).toBe('2526');
    expect(existsSync(path.join(t.root, 'results', 'final.json'))).toBe(true);
  }, 120_000);

  it('refuses a second final run', () => {
    const t = setup();
    runFinal([], t.deps);
    expect(() => runFinal([], t.deps)).toThrow(FinalRefused);
    expect(t.calls).toHaveLength(1);
  }, 120_000);

  it('allows exactly one bug-fix re-run, with a reason and different code', () => {
    const t = setup();
    runFinal([], t.deps);
    expect(() => runFinal(['--bugfix-rerun'], t.deps)).toThrow(/what the bug was/);
    expect(() => runFinal(['--bugfix-rerun', 'fixed the staking maths'], t.deps)).toThrow(/identical/);
    t.setHash('hash-2');
    runFinal(['--bugfix-rerun', 'fixed the staking maths'], t.deps);
    expect(existsSync(path.join(t.root, 'results', 'final-rerun.json'))).toBe(true);
    expect(() => runFinal(['--bugfix-rerun', 'fixed it again'], t.deps)).toThrow(/already been used/);
  }, 240_000);

  it('refuses a re-run before any first run', () => {
    const t = setup();
    expect(() => runFinal(['--bugfix-rerun', 'a long enough reason'], t.deps)).toThrow(/after a first final run/);
  });

  it('refuses a dirty git tree and never touches the locked loader', () => {
    const t = setup();
    t.deps.gitDirty = () => [' M backtest/src/model.ts'];
    expect(() => runFinal([], t.deps)).toThrow(/not clean/);
    expect(t.calls).toHaveLength(0);
    expect(existsSync(path.join(t.root, 'FINAL_LOCK'))).toBe(false);
  });

  it('refuses without frozen settings, with an unlogged experiment, or with settings that differ from the registry', () => {
    const a = setup();
    writeFileSync(path.join(a.root, 'FINAL_SETTINGS.md'), '');
    const noJson = setup();
    noJson.deps.root = path.join(noJson.root, 'nowhere');
    expect(() => runFinal([], noJson.deps)).toThrow(/FINAL_SETTINGS/);
    const b = setup([1]);
    expect(() => runFinal([], b.deps)).toThrow(/not in the experiment log/);
    const c = setup();
    const f = JSON.parse(readFileSync(path.join(c.root, 'FINAL_SETTINGS.json'), 'utf8'));
    f.configs[0].settings.eval.pick.rule = 'c';
    writeFileSync(path.join(c.root, 'FINAL_SETTINGS.json'), JSON.stringify(f));
    expect(() => runFinal([], c.deps)).toThrow(/does not match the registry/);
    expect(c.calls).toHaveLength(0);
  });

  it('refuses when the locked files do not match the download checksums, without burning the lock', () => {
    const t = setup();
    t.deps.verifyLockedChecksums = () => ['2526_E0.csv: checksum differs'];
    expect(() => runFinal([], t.deps)).toThrow(/does not match the download/);
    expect(existsSync(path.join(t.root, 'FINAL_LOCK'))).toBe(false);
    expect(t.calls).toHaveLength(0);
  });
});
