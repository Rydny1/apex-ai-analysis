// Settles finished matches' ladder lines in the `lines` table (spec section 4).
// Goals markets only, from football-data.org final scores. Stat markets stay open (null):
// the score does not contain corners, shots, cards or fouls, and a guess is never recorded.
// Postponed or cancelled matches are voided. Runs from GitHub Actions (scripts/settle.ts),
// because 60 matches at football-data's 10 requests a minute do not fit in a web request.
import 'server-only';
import { createAdminClient } from '../supabase/admin';
import { fetchMatchResult } from '../data/football-data-org';
import { settleGoalLine, type LineResult } from './settle-goals';

export interface SettleReport {
  fixturesChecked: number;
  fixturesSettled: number;
  linesSettled: number;
  linesVoided: number;
  notFinished: number;
  errors: string[];
}

const SHOWN_OR_CALLED = 'tier.in.(T1,T2),verdict.not.is.null';

export async function settleFinishedLines(opts: { maxFixtures?: number; log?: (m: string) => void } = {}): Promise<SettleReport> {
  const log = opts.log ?? (() => undefined);
  const db = createAdminClient();
  const report: SettleReport = { fixturesChecked: 0, fixturesSettled: 0, linesSettled: 0, linesVoided: 0, notFinished: 0, errors: [] };
  const now = Date.now();
  const cutoff = new Date(now - 2.5 * 3600 * 1000).toISOString(); // comfortably past full time
  const floor = new Date(now - 30 * 24 * 3600 * 1000).toISOString();

  const { data: matches, error } = await db.from('matches').select('id, external_fixture_id').gte('kickoff', floor).lte('kickoff', cutoff);
  if (error) throw new Error(`could not list matches: ${error.message}`);

  // the same fixture can sit in several runs (a manual run and a cron run): settle them together
  const byFixture = new Map<string, string[]>();
  for (const m of matches ?? []) byFixture.set(m.external_fixture_id as string, [...(byFixture.get(m.external_fixture_id as string) ?? []), m.id as string]);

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
    report.linesSettled += n;
    report.linesVoided += buckets.void.length;
    report.fixturesSettled += 1;
    log(`  settled fixture ${fixtureId}: ${final.homeGoals}-${final.awayGoals}, ${n} lines${buckets.void.length ? `, ${buckets.void.length} voided` : ''}`);
  }
  return report;
}
