// The BET picks of one v7 run. BET only - no SKIP, no "information" list. Short cards,
// details under the arrow. Ranked by vote count, then by market chance.
import Link from 'next/link';
import { BetCard } from './BetCard';
import { sortBets, type RunView } from '@/lib/run-data';

export function PickSections({ run, limit }: { run: RunView; limit?: number }) {
  const picks = sortBets(run.matches);
  if (picks.length === 0) {
    return (
      <p className="rounded-lg border border-hair bg-elevated px-5 py-4 text-[13px] text-ink-muted">
        No Claude BET in this run. That is a valid result: no gated match got a Claude BET.
      </p>
    );
  }
  const shown = limit ? picks.slice(0, limit) : picks;
  return (
    <section aria-label="BET picks">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[11px] uppercase tracking-wide text-ink-muted">
          BET <span className="tabular font-mono text-ink-secondary">{picks.length}</span>
        </h2>
        <p className="text-[12px] text-ink-muted">Market chance 65%+, odds 1.25 to 1.60, Claude BET required.</p>
      </div>
      <div className="space-y-2.5">
        {shown.map((m) => (
          <BetCard key={m.id} match={m} line={m.chosen!} href={`/results/${run.id}/match/${m.id}`} />
        ))}
      </div>
      {limit && picks.length > limit ? (
        <Link href={`/results/${run.id}`} className="mt-2 inline-flex min-h-[44px] items-center text-[13px] text-accent hover:underline">
          {picks.length - limit} more in the full run
        </Link>
      ) : null}
    </section>
  );
}
