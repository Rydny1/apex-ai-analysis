import { describe, expect, it } from 'vitest';
import type { LadderLine } from '../apex-types';
import { betsOf, esc, renderFailureEmail, renderRunEmail, subjectFor } from '../email';
import type { MatchReport, RunReport } from '../run';

const line = (over: Partial<LadderLine>): LadderLine => ({ market: 'OU', line: 2.5, side: 'over', label: 'Over 2.5 goals', pApex: 0.85, pBookie: 0.72, pFinal: 0.8, odds: 1.32, book: 'x', breakEven: 0.76, tier: 'T1', labels: [], ...over });

function match(home: string, l: LadderLine, verdict: 'BET' | 'SKIP', stake = 1): MatchReport {
  return {
    fixture: { fixtureId: home, leagueCode: 'PL', home: { id: 1, name: home }, away: { id: 2, name: 'Away <FC>' }, kickoff: '2026-12-02T19:45:00Z' },
    oddsEventId: null,
    hasOdds: true,
    labels: ['no research'],
    dataConfidence: 50,
    research: null,
    softFactors: null,
    model: null,
    lines: [l],
    best: l,
    top: [l],
    verdict: { verdict, stake, reasons: ['Top line by final probability.'], caseAgainst: 'No research.', confidence: 60, skipReason: verdict === 'SKIP' ? 'Price too short.' : null, lineIndex: 0, source: 'ai' },
    consensus: new Map(),
  } as unknown as MatchReport;
}

const report = (matches: MatchReport[]): RunReport => ({
  runId: 'run-1',
  trigger: 'cron',
  window: { from: new Date('2026-12-01T06:00:00Z'), to: new Date('2026-12-04T06:00:00Z') },
  matches,
  notes: ['research off: quota'],
  costs: { gemini: 0, claude: 0.16 },
  calls: { gemini: 0, claude: 15 },
  oddsCreditsLeft: 300,
  counts: { fixtures: 3, modelled: 3, withOdds: 3, withResearch: 0, bets: 2, skips: 1 },
});

describe('run email', () => {
  const r = report([match('Low', line({ pFinal: 0.7, tier: 'T2' }), 'BET', 0.5), match('High', line({ pFinal: 0.82 }), 'BET', 1.5), match('Skip', line({}), 'SKIP')]);

  it('puts BET picks first, best final probability on top', () => {
    expect(betsOf(r).map((m) => m.fixture.home.name)).toEqual(['High', 'Low']);
    const { html } = renderRunEmail(r, { appUrl: 'https://apex.example/' });
    expect(html.indexOf('High')).toBeLessThan(html.indexOf('Low'));
  });
  it('subject counts BETs and T1s', () => {
    expect(subjectFor(r, new Date('2026-12-04T08:00:00Z'))).toBe('APEX - Fri 4 Dec - 2 BETs (1 T1)');
  });
  it('shows odds, break-even, stake, labels, skip reason, notes and the run link', () => {
    const { html, text } = renderRunEmail(r, { appUrl: 'https://apex.example/' });
    expect(html).toContain('1.32');
    expect(html).toContain('76.0%');
    expect(html).toContain('€1.50 (1.5%)');
    expect(html).not.toMatch(/\d u|\du</);
    expect(renderRunEmail(r, { bankroll: 500 }).html).toContain('€7.50 (1.5%)');
    expect(html).toContain('no research');
    expect(html).toContain('Price too short.');
    expect(html).toContain('research off: quota');
    expect(html).toContain('https://apex.example/results/run-1');
    expect(text).toContain('Over 2.5 goals');
  });
  it('escapes team names', () => {
    expect(renderRunEmail(r).html).toContain('Away &lt;FC&gt;');
    expect(esc('a&b')).toBe('a&amp;b');
  });
  it('says plainly when there is no BET', () => {
    const none = renderRunEmail(report([match('Skip', line({}), 'SKIP')]));
    expect(none.subject).toMatch(/0 BETs$/);
    expect(none.html).toContain('No BET this run');
  });
  it('failure email names the stage and the error', () => {
    const f = renderFailureEmail('S2 fetching odds', 'boom <x>');
    expect(f.subject).toBe('APEX run failed');
    expect(f.html).toContain('S2 fetching odds');
    expect(f.html).toContain('boom &lt;x&gt;');
  });
});
