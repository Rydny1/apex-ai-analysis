// More guard tests for the final run: header problems never burn the lock, the lock records header warnings and
// the settings hash, and a bug-fix re-run cannot change the frozen settings.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadTuningData, type Match } from '../src/data';
import { settingsFor } from '../src/experiments';
import { runFinal, FinalRefused, type Deps } from '../final';

const { tuning } = loadTuningData();
const YEAR = 365 * 86_400_000;
const locked = (): Match[] => tuning.filter((m) => m.season === '2425' && m.league === 'E0').map((m) => ({ ...m, id: 'L' + m.id, season: '2526', kickoffMs: m.kickoffMs + YEAR, availableAtMs: m.availableAtMs + YEAR }));

function setup() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'final-g-'));
  mkdirSync(path.join(root, 'results'));
  writeFileSync(path.join(root, 'results', 'experiments.json'), JSON.stringify([{ id: 2 }]));
  writeFileSync(path.join(root, 'FINAL_SETTINGS.md'), 'frozen');
  writeFileSync(path.join(root, 'FINAL_SETTINGS.json'), JSON.stringify({ note: 't', configs: [{ label: 'v5', experiment: 2, settings: settingsFor(2).settings }] }));
  let hash = 'h1';
  const deps: Deps = {
    root,
    loadLocked: locked,
    verifyLockedChecksums: () => [],
    checkLockedHeaders: () => ({ problems: [], warnings: ['2526_E0.csv: Pinnacle closing column PC>2.5 missing'] }),
    gitCommit: () => 'abc',
    gitDirty: () => [],
    codeHash: () => hash,
    now: () => '2026-12-03T00:00:00.000Z',
    log: () => undefined,
  };
  return { root, deps, setHash: (h: string) => (hash = h) };
}

describe('final run guards, part 2', () => {
  it('missing core columns refuse before the lock is written', () => {
    const t = setup();
    t.deps.checkLockedHeaders = () => ({ problems: ['2526_E0.csv: core column FTHG is missing'], warnings: [] });
    expect(() => runFinal([], t.deps)).toThrow(FinalRefused);
    expect(existsSync(path.join(t.root, 'FINAL_LOCK'))).toBe(false);
  });

  it('the lock records the header warnings, the settings hash and the commit', () => {
    const t = setup();
    runFinal([], t.deps);
    const lock = JSON.parse(readFileSync(path.join(t.root, 'FINAL_LOCK'), 'utf8')) as { headerWarnings: string[]; settingsHash: string; gitCommit: string };
    expect(lock.headerWarnings).toHaveLength(1);
    expect(lock.settingsHash).toMatch(/^[0-9a-f]{64}$/);
    expect(lock.gitCommit).toBe('abc');
  }, 120_000);

  it('a bug-fix re-run is refused if the frozen settings changed', () => {
    const t = setup();
    runFinal([], t.deps);
    // change the frozen settings file (still valid for the registry) and fix "the code"
    const f = JSON.parse(readFileSync(path.join(t.root, 'FINAL_SETTINGS.json'), 'utf8'));
    f.note = 'edited after the first run';
    writeFileSync(path.join(t.root, 'FINAL_SETTINGS.json'), JSON.stringify(f));
    t.setHash('h2');
    expect(() => runFinal(['--bugfix-rerun', 'fixed a settlement bug'], t.deps)).toThrow(/settings differ/);
  }, 120_000);
});
