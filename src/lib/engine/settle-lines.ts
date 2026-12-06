// Settles finished matches' ladder lines in the `lines` table (spec section 4).
// Goals markets only, from football-data.org final scores. Stat markets stay open (null):
// the score does not contain corners or shots, and a guess is never recorded.
// Postponed or cancelled matches are voided. Runs from GitHub Actions (scripts/settle.ts),
// because 60 matches at football-data's 10 requests a minute do not fit in a web request.
import 'server-only';
import { createAdminClient } from '../supabase/admin';
import { fetchMatchResult } from '../data/football-data-org';
import { settleGoalLine, type LineResult } from './settle-goals';
import { pageAll } from '../supabase/page-all';

export interface SettleReport {
  fixturesChecked: number;
  fixturesSettled: number;
  linesSettled: number;
  linesVoided: number;
  notFinished: number;
  errors: string[];
}

const SHOWN_OR_CALLED = 'tier.in.(T1,T2),verdict.not.is.null,is_pick.eq.true';

export async function settleFinishedLines(opts: { maxFixtures?: number; log?: (m: string) => void } = {}): Promise<SettleReport> {
  const log = opts.log ?? (() => undefined);
  const db = createAdminClient();
  const report: SettleReport = { fixturesChecked: 0, fixturesSettled: 0, linesSettled: 0, linesVoided: 0, notFinished: 0, errors: [] };
  const now = Date.now();
  const cutoff = new Date(now - 2.5 * 3600 * 1000).toISOString(); // comfortably past full time
  const floor = new Date(now - 30 * 24 * 3600 * 1000).toISOString();

  // Only real runs (GitHub Actions) are settled and published. Runs made while building are flagged
  // is_test and would otherwise pollute the public record and spend football-data requests.
  const { data: realRuns } = await db.from('runs').select('id').eq('status', 'completed').eq('is_test', false);
  const realRunIds = (realRuns ?? []).map((r) => r.id as string);
  if (realRunIds.length === 0) return report;
  const matches = await pageAll((from, to) =>
    db.from('matches').select('id, external_fixture_id, created_at').in('run_id', realRunIds).gte('kickoff', floor).lte('kickoff', cutoff).order('id').range(from, to),
  );

  // the same fixture can sit in several runs (a manual run and a cron run): settle them together
  const byFixture = new Map<string, string[]>();
  const newestMatch = new Map<string, { id: string; at: string }>(); // the run whose BET counts for the public record
  for (const m of matches) {
    const fid = m.external_fixture_id as string;
    byFixture.set(fid, [...(byFixture.get(fid) ?? []), m.id as string]);
    const seen = newestMatch.get(fid);
    if (!seen || (m.created_at as string) > seen.at) newestMatch.set(fid, { id: m.id as string, at: m.created_at as string });
  }

  let checked = 0;
  for (const [fixtureId, matchIds] of byFixture) {
    if (opts.maxFixtures && checked >= opts.maxFixtures) break;
    const { count } = await db.from('lines').select('id', { count: 'exact', head: true }).in('match_id', matchIds).is('result', null).or(SHOWN_OR_CALLED);
    if (!count) continue;

    checked += 1;
    report.fixturesChecked += 1;
    let final: { status: string; homeGoals: number | null; awayGoals: number | null };
    try {
      final = await fetchMatchResult(fixtureId);
    } catch (e) {
      report.errors.push(`fixture ${fixtureId}: ${e instanceof Error ? e.message : e}`);
      continue;
    }

    const void_ = final.status === 'POSTPONED' || final.status === 'CANCELLED' || final.status === 'SUSPENDED';
    const finished = final.status === 'FINISHED' && final.homeGoals !== null && final.awayGoals !== null;
    if (!finished && !void_) {
      report.notFinished += 1;
      continue;
    }

    const buckets: Record<LineResult | 'void', string[]> = { win: [], loss: [], push: [], void: [] };
    for (let from = 0; ; from += 1000) {
      const { data: lines, error: lineError } = await db
        .from('lines')
        .select('id, market, line, side')
        .in('match_id', matchIds)
        .is('result', null)
        .or(SHOWN_OR_CALLED)
        .range(from, from + 999);
      if (lineError) {
        report.errors.push(`fixture ${fixtureId}: ${lineError.message}`);
        break;
      }
      for (const l of lines ?? []) {
        if (void_) {
          buckets.void.push(l.id as string);
          continue;
        }
        const r = settleGoalLine({ market: l.market as string, line: l.line === null ? null : Number(l.line), side: l.side as string }, { home: final.homeGoals!, away: final.awayGoals! });
        if (r) buckets[r].push(l.id as string);
      }
      if ((lines ?? []).length < 1000) break;
    }

    const settledAt = new Date().toISOString();
    for (const result of ['win', 'loss', 'push', 'void'] as const) {
      for (let i = 0; i < buckets[result].length; i += 200) {
        const { error: updateError } = await db.from('lines').update({ result, settled_at: settledAt }).in('id', buckets[result].slice(i, i + 200));
        if (updateError) report.errors.push(`fixture ${fixtureId}: ${updateError.message}`);
      }
    }
    const n = buckets.win.length + buckets.loss.length + buckets.push.length;
    await publishBets(db, newestMatch.get(fixtureId)!.id, settledAt, report);
    report.linesSettled += n;
    report.linesVoided += buckets.void.length;
    report.fixturesSettled += 1;
    log(`  settled fixture ${fixtureId}: ${final.homeGoals}-${final.awayGoals}, ${n} lines${buckets.void.length ? `, ${buckets.void.length} voided` : ''}`);
  }
  return report;
}

// Settled BET lines go into the shared public track record (global_track_record), once each
// (unique on line_id). roi_pct is profit per 100 staked; null when no bookmaker price was recorded.
async function publishBets(db: ReturnType<typeof createAdminClient>, matchId: string, settledAt: string, report: SettleReport) {
  const { data: match } = await db.from('matches').select('competition, home_team, away_team').eq('id', matchId).maybeSingle();
  // matchId always comes from a real (non-test) run, see the runs filter in settleFinishedLines
  const { data: bets } = await db.from('lines').select('id, label, tier, odds, stake, result').eq('match_id', matchId).eq('verdict', 'BET').in('result', ['win', 'loss', 'push']);
  if (!match || !bets || bets.length === 0) return;
  const rows = bets.map((b) => {
    const odds = b.odds === null ? null : Number(b.odds);
    const roi = b.result === 'push' ? 0 : b.result === 'loss' ? -100 : odds === null ? null : (odds - 1) * 100;
    return {
      line_id: b.id as string,
      settled_at: settledAt,
      competition: match.competition as string,
      match_label: `${match.home_team} vs ${match.away_team}`,
      market: b.label as string,
      tier: (b.tier as string) ?? 'T2',
      result: b.result as string,
      roi_pct: roi,
      clv_pct: null,
      stake_pct: Number(b.stake ?? 0),
    };
  });
  const { error } = await db.from('global_track_record').upsert(rows, { onConflict: 'line_id', ignoreDuplicates: true });
  if (error) report.errors.push(`public track record: ${error.message}`);
}
