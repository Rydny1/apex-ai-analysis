// The picks of one v6 run, grouped by what they mean: EDGE (staked), T1/T2 (no edge, no stake),
// information picks (shown because few cleared the bar). Short cards, details under the arrow.
import Link from 'next/link';
import { BetCard } from './BetCard';
import { kindOf, sortPicks, type MatchView, type RunView } from '@/lib/run-data';

function Group({ title, note, matches, runId, bankroll, limit }: { title: string; note: string; matches: MatchView[]; runId: string; bankroll: number; limit?: number }) {
  if (matches.length === 0) return null;
  const shown = limit ? matches.slice(0, limit) : matches;
  return (
    <section className="mt-8 first:mt-0" aria-label={title}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[11px] uppercase tracking-wide text-ink-muted">
          {title} <span className="tabular font-mono text-ink-secondary">{matches.length}</span>
        </h2>
        <p className="text-[12px] text-ink-muted">{note}</p>
      </div>
      <div className="space-y-2.5">
        {shown.map((m) => (
          <BetCard key={m.id} match={m} line={m.chosen!} href={`/results/${runId}/match/${m.id}`} bankroll={bankroll} />
        ))}
      </div>
      {limit && matches.length > limit ? (
        <Link href={`/results/${runId}`} className="mt-2 inline-flex min-h-[44px] items-center text-[13px] text-accent hover:underline">
          {matches.length - limit} more in the full run
        </Link>
      ) : null}
    </section>
  );
}

export function PickSections({ run, bankroll, limit }: { run: RunView; bankroll: number; limit?: number }) {
  const picks = sortPicks(run.matches);
  const edge = picks.filter((m) => kindOf(m.chosen) === 'EDGE');
  const tiers = picks.filter((m) => kindOf(m.chosen) === 'T1' || kindOf(m.chosen) === 'T2');
  const info = picks.filter((m) => kindOf(m.chosen) === 'INFO');
  if (picks.length === 0) {
    return <p className="rounded-lg border border-hair bg-elevated px-5 py-4 text-[13px] text-ink-muted">No pick cleared the bar in this run. That is a valid result: no line was both likely and priced above break-even.</p>;
  }
  return (
    <>
      <Group title="EDGE - staked" note="Portugal big 3 at 1.45 or lower. 1% of bankroll each." matches={edge} runId={run.id} bankroll={bankroll} limit={limit} />
      <Group title="T1 and T2 - no edge, no stake" note="Likely and fairly priced. Shown with odds and break-even so you can judge." matches={tiers} runId={run.id} bankroll={bankroll} limit={limit} />
      <Group title="Information only" note="Best lines of a thin day. Not a signal." matches={info} runId={run.id} bankroll={bankroll} limit={limit} />
    </>
  );
}
