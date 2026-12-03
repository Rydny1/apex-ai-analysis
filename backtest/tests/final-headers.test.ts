// Header check for the locked files (column names only) and a dry run of the REAL frozen settings on stub data.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadTuningData, type Match } from '../src/data';
import { headerReport, runFinal, type Deps } from '../final';

const full = ['Date', 'HomeTeam', 'AwayTeam', 'FTHG', 'FTAG', 'B365H', 'B365D', 'B365A', 'AvgH', 'AvgD', 'AvgA', 'B365>2.5', 'B365<2.5', 'Avg>2.5', 'Avg<2.5', 'AHh', 'B365AHH', 'B365AHA', 'PSCH', 'PSCD', 'PSCA', 'PC>2.5', 'PC<2.5', 'AHCh', 'PCAHH', 'PCAHA'];

describe('locked file header check', () => {
  it('a complete header has no problem and no warning', () => {
    const r = headerReport(full, 'x.csv');
    expect(r.problems).toEqual([]);
    expect(r.warnings).toEqual([]);
  });
  it('the alternative Pinnacle names are accepted', () => {
    const alias: Record<string, string> = { PSCH: 'PCH', PSCD: 'PCD', PSCA: 'PCA' };
    expect(headerReport(full.map((c) => alias[c] ?? c), 'x.csv').warnings).toEqual([]);
  });
  it('missing Pinnacle closing columns are a warning, not a refusal', () => {
    const r = headerReport(full.filter((c) => !c.startsWith('PS') && !c.startsWith('PC')), 'x.csv');
    expect(r.problems).toEqual([]);
    expect(r.warnings.length).toBeGreaterThan(0);
  });
  it('a missing core column is a refusal', () => {
    expect(headerReport(full.filter((c) => c !== 'FTHG'), 'x.csv').problems.length).toBe(1);
  });
});

describe('the real frozen settings run end to end on stub data', () => {
  it('every frozen configuration runs through runFinal without error', () => {
    const realPath = path.join(__dirname, '..', 'FINAL_SETTINGS.json');
    const real = JSON.parse(readFileSync(realPath, 'utf8')) as { configs: { experiment: number }[] };
    const root = mkdtempSync(path.join(os.tmpdir(), 'final-real-'));
    mkdirSync(path.join(root, 'results'));
    writeFileSync(path.join(root, 'results', 'experiments.json'), JSON.stringify(real.configs.map((c) => ({ id: c.experiment }))));
    writeFileSync(path.join(root, 'FINAL_SETTINGS.md'), 'frozen');
    writeFileSync(path.join(root, 'FINAL_SETTINGS.json'), readFileSync(realPath));
    const { tuning } = loadTuningData();
    const YEAR = 365 * 86_400_000;
    const locked: Match[] = tuning.filter((m) => m.season === '2425' && m.league === 'E0').map((m) => ({ ...m, id: 'L' + m.id, season: '2526', kickoffMs: m.kickoffMs + YEAR, availableAtMs: m.availableAtMs + YEAR }));
    const deps: Deps = {
      root,
      loadLocked: () => locked,
      verifyLockedChecksums: () => [],
      checkLockedHeaders: () => ({ problems: [], warnings: [] }),
      gitCommit: () => 'abc',
      gitDirty: () => [],
      codeHash: () => 'h',
      now: () => '2026-12-03T00:00:00.000Z',
      log: () => undefined,
    };
    const r = runFinal([], deps);
    expect(r.configs.length).toBe(real.configs.length);
    expect(r.configs.every((c) => c.seasons.length === 1)).toBe(true);
    expect(Array.isArray(r.flags)).toBe(true);
  }, 900_000);
});
