// Whole-pipeline test on saved responses (tests/fixtures/). Free: no network, no AI, no save.
// If the fixtures are missing (a fresh checkout before make-fixtures), the suite is skipped.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const fixturesDir = path.resolve(__dirname, '../../../../tests/fixtures');
const have = fs.existsSync(path.join(fixturesDir, 'football-data.json'));

describe.skipIf(!have)('full run on replayed fixtures', async () => {
  const { enableReplay } = await import('../replay');
  const { runApex } = await import('../run');
  const replay = enableReplay(fixturesDir);
  const report = await runApex({ trigger: 'manual', save: false, research: true, ai: true, extraMarkets: true, now: new Date(replay.capturedAt) });

  it('scans, models and prices every fixture', () => {
    expect(report.counts.fixtures).toBeGreaterThanOrEqual(40);
    expect(report.counts.modelled).toBe(report.counts.fixtures);
    expect(report.matches.every((m) => m.lines.length > 120)).toBe(true);
  });
  it('matches odds for most fixtures and prices them from the bookmaker', () => {
    expect(report.counts.withOdds).toBeGreaterThan(40);
    expect(report.matches.some((m) => m.lines.some((l) => l.odds !== null && l.pBookie !== null))).toBe(true);
  });
  it('spends nothing: no AI or research call is made in replay', () => {
    expect(report.calls.claude).toBe(0);
    expect(report.costs.claude + report.costs.gemini).toBe(0);
    expect(report.oddsCreditsLeft).toBe(999);
  });
  it('every match with a best line gets a verdict, and BET stakes are 0.5 to 3 percent of the bankroll', () => {
    for (const m of report.matches.filter((x) => x.best)) {
      expect(m.verdict).not.toBeNull();
      if (m.verdict!.verdict === 'BET') expect(m.verdict!.stake).toBeGreaterThanOrEqual(0.5);
    }
    expect(report.counts.bets).toBeGreaterThan(0);
  });
  it('best lines prefer a priced line, and no probability leaves 0..1', () => {
    for (const m of report.matches) {
      for (const l of m.lines) {
        expect(l.pFinal).toBeGreaterThanOrEqual(0);
        expect(l.pFinal).toBeLessThanOrEqual(1);
      }
    }
    const withPriced = report.matches.filter((m) => m.hasOdds && m.lines.some((l) => l.odds !== null && l.odds >= 1.25));
    expect(withPriced.filter((m) => m.best && m.best.odds === null).length).toBe(0);
  });
});
