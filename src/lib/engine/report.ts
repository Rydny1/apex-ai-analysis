// Plain-text table of a run, for the command line. Numbers first: the point is that
// % , odds and BET/SKIP are the easiest things to read.
import { rigaTime } from './evidence';
import type { LadderLine } from './apex-types';
import type { MatchReport, RunReport } from './run';

const pct = (p: number | null) => (p === null ? '  -  ' : `${(p * 100).toFixed(1).padStart(5)}%`);
const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length));

function verdictCell(m: MatchReport): string {
  if (!m.verdict) return 'not gated';
  return m.verdict.verdict === 'BET' ? `BET ${m.verdict.stake}u v${m.votes ?? 0}` : 'SKIP';
}

function chosenLine(m: MatchReport): LadderLine | null {
  return m.pickedLine ?? m.best;
}

export function formatReport(report: RunReport): string {
  const out: string[] = [];
  out.push('');
  out.push(`APEX run ${report.runId ?? '(not saved)'}  trigger=${report.trigger}  window ${report.window.from.toISOString().slice(0, 16)} to ${report.window.to.toISOString().slice(0, 16)} UTC`);
  out.push('');
  out.push(`${pad('KICKOFF (Riga)', 17)}${pad('MATCH', 38)}${pad('BEST LINE', 36)}${pad('APEX', 7)}${pad('BOOKIE', 7)}${pad('FINAL', 7)}${pad('ODDS', 6)}${pad('BE%', 7)}${pad('TIER', 8)}${pad('CALL', 10)}LABELS`);
  out.push('-'.repeat(170));
  for (const m of report.matches) {
    const l = chosenLine(m);
    out.push(
      pad(rigaTime(m.fixture.kickoff), 17) +
        pad(`${m.fixture.home.name} v ${m.fixture.away.name}`, 38) +
        pad(l ? l.label : 'no eligible line', 36) +
        pad(l ? pct(l.pApex) : '', 7) +
        pad(l ? pct(l.pBookie) : '', 7) +
        pad(l ? pct(l.pFinal) : '', 7) +
        pad(l?.odds ? l.odds.toFixed(2) : '-', 6) +
        pad(l?.breakEven ? pct(l.breakEven) : '-', 7) +
        pad(l ? l.tier : '', 8) +
        pad(verdictCell(m), 10) +
        [...m.labels, ...(l?.labels ?? [])].join(', '),
    );
  }

  const bets = report.matches.filter((m) => m.verdict?.verdict === 'BET');
  if (bets.length > 0) {
    out.push('');
    out.push('BET reasons:');
    for (const m of bets) {
      const l = chosenLine(m)!;
      const tags = [...m.trapTagsFound, ...(m.isEdge ? ['EDGE'] : [])];
      out.push(`  ${m.fixture.home.name} v ${m.fixture.away.name} - ${l.label} (${m.verdict!.stake} unit${m.verdict!.stake === 1 ? '' : 's'}, ${m.votes ?? 0} votes, confidence ${m.verdict!.confidence}${m.verdict!.source === 'code' ? ', code verdict' : ''}${tags.length ? `, ${tags.join(', ')}` : ''})`);
      m.verdict!.reasons.forEach((r) => out.push(`    + ${r}`));
      out.push(`    - against: ${m.verdict!.caseAgainst}`);
    }
  }

  const c = report.counts;
  out.push('');
  out.push(`Fixtures scanned ${c.fixtures} | modelled ${c.modelled} | with odds ${c.withOdds} | with research ${c.withResearch} | BET ${c.bets} | SKIP ${c.skips}`);
  const lineTotal = report.matches.reduce((s, m) => s + m.lines.length, 0);
  out.push(`Lines priced ${lineTotal} (${report.matches.length ? Math.round(lineTotal / report.matches.length) : 0} per match) | shown tiers T1 ${report.matches.reduce((s, m) => s + m.lines.filter((l) => l.tier === 'T1').length, 0)} T2 ${report.matches.reduce((s, m) => s + m.lines.filter((l) => l.tier === 'T2').length, 0)}`);
  out.push(`Cost (estimate): Gemini $${report.costs.gemini.toFixed(3)} (${report.calls.gemini} calls) + Claude $${report.costs.claude.toFixed(3)} (${report.calls.claude} calls) | odds credits left ${report.oddsCreditsLeft ?? 'unknown'}`);
  if (report.notes.length > 0) {
    out.push('');
    out.push('Notes (what was missing):');
    report.notes.forEach((n) => out.push(`  * ${n}`));
  }
  out.push('');
  return out.join('\n');
}
