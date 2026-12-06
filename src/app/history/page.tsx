import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { isAdmin } from '@/lib/require-admin';
import { getRunList } from '@/lib/run-data';
import { rigaDateTime } from '@/lib/format';

export const dynamic = 'force-dynamic';

// Past runs, simplest possible list. Click one for its BET list and every match at
// /results/[runId]. The analytics (hit rate, profit, calibration) live on /tracking.
export default async function HistoryPage() {
  const admin = await isAdmin();
  const runs = admin ? await getRunList() : [];

  return (
    <AppShell>
      <h1 className="font-serif text-[28px] leading-snug text-ink">
        Past <span className="italic text-accent">runs</span>
      </h1>

      {!admin ? (
        <p className="mt-6 max-w-xl text-[13px] text-ink-secondary">
          Run history is private to the admin account. The public record of every settled pick is on the{' '}
          <Link href="/tracking" className="text-accent hover:underline">
            track record
          </Link>{' '}
          page.
        </p>
      ) : runs.length === 0 ? (
        <p className="mt-6 text-[13px] text-ink-muted">No runs yet. The first starts on the next Tuesday or Friday, or when you press Run now.</p>
      ) : (
        <div className="mt-6 divide-y divide-hair overflow-hidden rounded-lg border border-hair">
          {runs.map((run) => {
            const counts = (run.summary as { counts?: { bets?: number; fixtures?: number; edge?: number; picks?: number } } | null)?.counts;
            return (
              <Link key={run.id as string} href={'/results/' + run.id} className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px] transition-colors hover:bg-inset">
                <span className="text-ink">
                  {rigaDateTime(run.started_at as string)} <span className="text-ink-muted">- {run.trigger as string}</span>
                </span>
                <span className="tabular flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-ink-muted">
                  <span className={run.status === 'completed' ? 'text-accent' : run.status === 'failed' ? 'text-loss' : 'text-ink-muted'}>{run.status as string}</span>
                  <span>{counts?.fixtures ?? run.entered_count} fixtures</span>
                  <span>{counts?.picks !== undefined ? `${counts.edge ?? 0} EDGE - ${counts.picks} picks` : `${counts?.bets ?? '-'} BET (v5)`}</span>
                  <span>${Number(run.cost_usd).toFixed(2)}</span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
