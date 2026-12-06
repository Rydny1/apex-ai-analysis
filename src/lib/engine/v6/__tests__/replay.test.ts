// Whole v6 pipeline on saved responses (tests/fixtures/). Free: no network, no AI, no save.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = path.resolve(__dirname, '../../../../../tests/fixtures');
const have = fs.existsSync(path.join(dir, 'football-data.json'));

describe.skipIf(!have)('v6 run on replayed fixtures', async () => {
  const { enableReplay } = await import('../../replay');
  const { runApex } = await import('../run');
  const { renderRunEmail } = await import('../email');
  const { formatReport } = await import('../report');
  const replay = enableReplay(dir);
  const report = await runApex({ trigger: 'manual', save: false, news: true, ai: true, now: new Date(replay.capturedAt) });

  it('scans fixtures, prices them from odds only, and never stakes a T1/T2 pick', () => {
    expect(report.counts.fixtures).toBeGreaterThanOrEqual(40);
    expect(report.counts.withOdds).toBeGreaterThan(10);
    for (const m of report.matches) {
      if (!m.pick) continue;
      if (m.pick.kind !== 'EDGE') expect(m.pick.stakePct).toBe(0);
      else expect(m.pick.stakePct).toBe(1);
    }
  });
  it('every real pick is 70%+ and beats break-even', () => {
    for (const m of report.matches) {
      if (!m.pick || m.info) continue;
      if (m.pick.kind === 'EDGE') continue;
      expect(m.pick.line.p).toBeGreaterThanOrEqual(0.7);
      expect(m.pick.line.p * m.pick.line.avgOdds).toBeGreaterThan(1);
    }
  });
  it('renders an email and a table without throwing', () => {
    expect(renderRunEmail(report).subject).toContain('APEX');
    expect(formatReport(report)).toContain('APEX v6 run');
  });
});
