// Turns one match's numbers and research into the plain-text DATA block the two
// Claude calls read. Facts and numbers only, compact, nothing the model could
// mistake for an instruction.
import type { FixtureInfo, LadderLine, ResearchResult, SoftFactors, StatKey, StatRow } from './apex-types';
import type { LeagueBaselines, MatchModel } from './stat-model';
import type { StandingRow } from '../data/football-data-org';

export function rigaTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/Riga', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const pct = (p: number) => `${(p * 100).toFixed(1)}%`;
const num = (n: number) => n.toFixed(2);

function tableLine(name: string, row: StandingRow | undefined): string {
  if (!row) return `${name}: no table data`;
  return `${name}: ${row.position}th, ${row.points} pts from ${row.playedGames}, goals ${row.goalsFor}-${row.goalsAgainst}`;
}

function formLine(name: string, rows: StatRow[]): string {
  if (rows.length === 0) return `${name}: no recent match rows`;
  const recent = rows.slice(0, 5).map((r) => {
    const g = r.values.goals;
    const c = r.values.corners;
    return `${r.date} ${r.venue ?? '?'} vs ${r.opponent} ${g ? `${g.for}-${g.against}` : '?'}${c ? ` corners ${c.for}-${c.against}` : ''}`;
  });
  return `${name} last ${Math.min(5, rows.length)} of ${rows.length}: ${recent.join('; ')}`;
}

export function modelBlock(model: MatchModel, baselines: LeagueBaselines): string {
  const rows = (Object.keys(model.lambda) as StatKey[]).map((stat) => {
    const l = model.lambda[stat];
    const b = baselines[stat];
    const n = model.nUsed[stat];
    return `${stat}: expected home ${num(l.home)} away ${num(l.away)} (league home ${num(b.homeMean)} away ${num(b.awayMean)}; matches behind it: home ${n.home}, away ${n.away})`;
  });
  return rows.join('\n');
}

export function researchBlock(research: ResearchResult | null): string {
  if (!research) return 'RESEARCH: none available for this match (no web research). Keep soft-factor scores near 0 and say so.';
  const inj = research.injuries.length === 0
    ? 'none found'
    : research.injuries.map((i) => `${i.team}: ${i.player}${i.role ? ` (${i.role})` : ''}, importance ${i.importance}${i.status ? `, ${i.status}` : ''}`).join('; ');
  const lines = [
    `Injuries and suspensions: ${inj}`,
    `Lineup news: ${research.lineupNews ?? 'none found'}`,
    `Manager: ${research.manager ?? 'none found'}`,
    `Morale: ${research.morale ?? 'none found'}`,
    `Motivation: ${research.motivation ?? 'none found'}`,
    `Congestion and rest: ${research.congestion ?? 'none found'}`,
    `Travel: ${research.travel ?? 'none found'}`,
    `Derby: ${research.derby ? 'yes' : 'no'}`,
    `Weather: ${research.weather ?? 'normal'}`,
    `Public betting: ${research.publicBetting ?? 'not published'}`,
  ];
  return `RESEARCH (from web search):\n${lines.join('\n')}`;
}

export function softFactorsDataBlock(params: {
  fixture: FixtureInfo;
  model: MatchModel;
  baselines: LeagueBaselines;
  research: ResearchResult | null;
  homeTable?: StandingRow;
  awayTable?: StandingRow;
}): string {
  const { fixture, model, baselines, research, homeTable, awayTable } = params;
  return [
    `MATCH: ${fixture.home.name} (home) vs ${fixture.away.name} (away) - ${fixture.leagueName} - ${rigaTime(fixture.kickoff)} Riga time`,
    '',
    'TABLES:',
    tableLine(fixture.home.name, homeTable),
    tableLine(fixture.away.name, awayTable),
    '',
    'CODE-COMPUTED EXPECTATIONS (before any soft factor):',
    modelBlock(model, baselines),
    '',
    research ? formLine(fixture.home.name, research.homeRows) : '',
    research ? formLine(fixture.away.name, research.awayRows) : '',
    '',
    researchBlock(research),
  ].join('\n');
}

function lineText(l: LadderLine, index: number): string {
  return `[${index}] ${l.label} | APEX ${pct(l.pApex)} | bookie ${l.pBookie === null ? 'n/a' : pct(l.pBookie)} | final ${pct(l.pFinal)} | odds ${l.odds === null ? 'check odds (no price)' : l.odds.toFixed(2)}${l.breakEven === null ? '' : ` | break-even ${pct(l.breakEven)}`} | tier ${l.tier}${l.labels.length ? ` | ${l.labels.join(', ')}` : ''}`;
}

export function verdictDataBlock(params: {
  fixture: FixtureInfo;
  softFactors: SoftFactors | null;
  research: ResearchResult | null;
  top: LadderLine[];
  labels: string[];
  dataConfidence: number;
}): string {
  const { fixture, softFactors, research, top, labels, dataConfidence } = params;
  const sf = softFactors
    ? [
        ...softFactors.home.map((f) => `${fixture.home.name} ${f.factor} ${f.score >= 0 ? '+' : ''}${f.score}: ${f.evidence}`),
        ...softFactors.away.map((f) => `${fixture.away.name} ${f.factor} ${f.score >= 0 ? '+' : ''}${f.score}: ${f.evidence}`),
        `Volatility ${softFactors.volatility.score}/3: ${softFactors.volatility.evidence}`,
      ].join('\n')
    : 'none (soft factors unavailable)';
  return [
    `MATCH: ${fixture.home.name} (home) vs ${fixture.away.name} (away) - ${fixture.leagueName} - ${rigaTime(fixture.kickoff)} Riga time`,
    `Data confidence: ${dataConfidence}/100. Labels: ${labels.length ? labels.join(', ') : 'none'}`,
    '',
    'TOP 3 LINES FROM THE CODE (best first):',
    ...top.map(lineText),
    '',
    'SOFT FACTOR SCORES:',
    sf,
    '',
    researchBlock(research),
  ].join('\n');
}
