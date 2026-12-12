// Server-side reads for the run pages. Callers must have checked the admin role first:
// these use the service-role client, which bypasses row-level security.
import 'server-only';
import { createAdminClient } from './supabase/admin';
import type { SettledLine } from './line-stats';
import { pageAll } from './supabase/page-all';

export interface LineView {
  id: string;
  market: string;
  line: number | null;
  side: string;
  label: string;
  pApex: number;
  pBookie: number | null;
  pFinal: number;
  odds: number | null;
  book: string | null;
  breakeven: number | null;
  isBest: boolean;
  rank: number | null;
  tier: string | null;
  verdict: 'BET' | 'SKIP' | null;
  stake: number | null;
  reasons: { reasons: string[]; case_against: string; confidence: number; skip_reason: string | null; source: string; risk?: string; kind?: 'EDGE' | 'T1' | 'T2' | 'INFO'; best_odds?: number; best_book?: string; stake_pct?: number } | null;
  labels: string[];
  result: string | null;
  isPick: boolean;
  isEdge: boolean;
  votes: number | null;
  trapTags: string[];
}

export interface MatchView {
  id: string;
  fixtureId: string;
  league: string | null;
  competition: string;
  home: string;
  away: string;
  kickoff: string;
  labels: string[];
  dataConfidence: number | null;
  research: Record<string, unknown> | null;
  soft: { home: { factor: string; score: number; evidence: string }[]; away: { factor: string; score: number; evidence: string }[]; volatility: { score: number; evidence: string } } | null;
  lines: LineView[];
  chosen: LineView | null;
  best: LineView | null;
}

export interface RunView {
  id: string;
  status: string;
  trigger: string;
  startedAt: string;
  completedAt: string | null;
  costUsd: number;
  error: string | null;
  engine: string;
  summary: { engine?: string; counts?: Record<string, number>; notes?: string[]; usage?: Record<string, unknown> } | null;
  matches: MatchView[];
}

type Row = Record<string, unknown>;

const toLine = (r: Row): LineView => ({
  id: r.id as string,
  market: r.market as string,
  line: r.line === null ? null : Number(r.line),
  side: r.side as string,
  label: r.label as string,
  pApex: Number(r.p_apex),
  pBookie: r.p_bookie === null ? null : Number(r.p_bookie),
  pFinal: Number(r.p_final),
  odds: r.odds === null ? null : Number(r.odds),
  book: (r.book as string) ?? null,
  breakeven: r.breakeven === null ? null : Number(r.breakeven),
  isBest: Boolean(r.is_best),
  rank: (r.rank_in_match as number) ?? null,
  tier: (r.tier as string) ?? null,
  verdict: (r.verdict as 'BET' | 'SKIP') ?? null,
  stake: r.stake === null ? null : Number(r.stake),
  reasons: (r.reasons as LineView['reasons']) ?? null,
  labels: (r.labels as string[]) ?? [],
  result: (r.result as string) ?? null,
  isPick: Boolean(r.is_pick),
  isEdge: Boolean(r.is_edge),
  votes: r.votes === null || r.votes === undefined ? null : Number(r.votes),
  trapTags: (r.trap_tags as string[]) ?? [],
});

const LINE_COLUMNS = 'id, match_id, market, line, side, label, p_apex, p_bookie, p_final, odds, book, breakeven, is_best, rank_in_match, tier, verdict, stake, reasons, labels, result, is_pick, is_edge, votes, trap_tags';

// Top 12 lines of every match (by final probability) plus any chosen line: enough for the
// results page without shipping all ~10,000 lines of a run. The full ladder has its own page.
export async function getRunView(runId: string): Promise<RunView | null> {
  const db = createAdminClient();
  const { data: run } = await db.from('runs').select('*').eq('id', runId).maybeSingle();
  if (!run) return null;
  const [matches, topLines, chosenLines] = await Promise.all([
    pageAll((from, to) => db.from('matches').select('*').eq('run_id', runId).order('kickoff', { ascending: true }).order('id').range(from, to)),
    pageAll((from, to) => db.from('lines').select(LINE_COLUMNS).eq('run_id', runId).lte('rank_in_match', 8).order('id').range(from, to)),
    pageAll((from, to) => db.from('lines').select(LINE_COLUMNS).eq('run_id', runId).or('reasons.not.is.null,is_pick.eq.true').order('id').range(from, to)),
  ]);

  const linesByMatch = new Map<string, Map<string, LineView>>();
  for (const r of [...topLines, ...chosenLines] as Row[]) {
    const mid = r.match_id as string;
    const bucket = linesByMatch.get(mid) ?? new Map<string, LineView>();
    bucket.set(r.id as string, toLine(r));
    linesByMatch.set(mid, bucket);
  }

  return {
    id: run.id as string,
    status: run.status as string,
    trigger: run.trigger as string,
    startedAt: run.started_at as string,
    completedAt: (run.completed_at as string) ?? null,
    costUsd: Number(run.cost_usd ?? 0),
    error: (run.error as string) ?? null,
    engine: (run.engine as string) ?? 'v5',
    summary: (run.summary as RunView['summary']) ?? null,
    matches: (matches as Row[]).map((m: Row) => {
      const lines = [...(linesByMatch.get(m.id as string)?.values() ?? [])].sort((a, b) => b.pFinal - a.pFinal);
      return {
        id: m.id as string,
        fixtureId: m.external_fixture_id as string,
        league: (m.league as string) ?? null,
        competition: m.competition as string,
        home: m.home_team as string,
        away: m.away_team as string,
        kickoff: m.kickoff as string,
        labels: (m.volatility_labels as string[]) ?? [],
        dataConfidence: m.data_confidence === null ? null : Number(m.data_confidence),
        research: (m.research as Record<string, unknown>) ?? null,
        soft: (m.soft_factors as MatchView['soft']) ?? null,
        lines,
        chosen: lines.find((l) => l.isPick) ?? lines.find((l) => l.reasons) ?? null,
        best: lines.find((l) => l.isBest) ?? null,
      };
    }),
  };
}

export async function getMatchLadder(runId: string, matchId: string): Promise<{ match: Row; lines: LineView[] } | null> {
  const db = createAdminClient();
  const { data: match } = await db.from('matches').select('*').eq('id', matchId).eq('run_id', runId).maybeSingle();
  if (!match) return null;
  const { data: lines } = await db.from('lines').select(LINE_COLUMNS).eq('match_id', matchId).order('p_final', { ascending: false }).limit(1000);
  return { match: match as Row, lines: ((lines ?? []) as Row[]).map(toLine) };
}

// Every logged gated line of every run, for the track record. Paged because the API returns
// 1000 rows at most.
export async function getSettledLines(): Promise<SettledLine[]> {
  const db = createAdminClient();
  const { data: runs } = await db.from('runs').select('id, started_at').eq('status', 'completed').eq('is_test', false).eq('engine', 'v7');
  const startedAt = new Map((runs ?? []).map((r) => [r.id as string, r.started_at as string]));
  const out: SettledLine[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await db
      .from('lines')
      .select('run_id, market, line, side, tier, verdict, stake, odds, p_final, result, is_pick, is_edge, votes, trap_tags, label, matches!inner(external_fixture_id, home_team, away_team, kickoff)')
      .eq('is_pick', true)
      .not('result', 'is', null)
      .order('id')
      .range(from, from + 999);
    for (const r of (data ?? []) as unknown as (Row & { matches: { external_fixture_id: string; home_team: string; away_team: string; kickoff: string } })[]) {
      const run = startedAt.get(r.run_id as string);
      if (!run) continue;
      out.push({
        key: `${r.matches.external_fixture_id}|${r.market}|${r.line}|${r.side}`,
        runStartedAt: run,
        market: r.market as string,
        tier: (r.tier as string) ?? null,
        verdict: (r.verdict as 'BET' | 'SKIP') ?? null,
        stake: r.stake === null ? null : Number(r.stake),
        odds: r.odds === null ? null : Number(r.odds),
        pFinal: Number(r.p_final),
        result: r.result as SettledLine['result'],
        isEdge: Boolean(r.is_edge),
        votes: r.votes === null || r.votes === undefined ? null : Number(r.votes),
        trapTags: (r.trap_tags as string[]) ?? [],
        label: r.label as string,
        match: `${r.matches.home_team} v ${r.matches.away_team}`,
        kickoff: r.matches.kickoff,
      });
    }
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

export async function getRunList(limit = 50) {
  const db = createAdminClient();
  const { data } = await db.from('runs').select('id, started_at, status, trigger, entered_count, cost_usd, summary, error').order('started_at', { ascending: false }).limit(limit);
  return data ?? [];
}

// v7: BET picks only, most votes first, then the shortest price (highest market chance) first.
export function sortBets(matches: MatchView[]): MatchView[] {
  return [...matches]
    .filter((m) => m.chosen?.verdict === 'BET')
    .sort((a, b) => (b.chosen!.votes ?? 0) - (a.chosen!.votes ?? 0) || b.chosen!.pFinal - a.chosen!.pFinal);
}
