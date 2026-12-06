import { notFound } from 'next/navigation';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { StatTile } from '@/components/StatTile';
import { PickSections } from '@/components/PickSections';
import { TierBadge } from '@/components/TierBadge';
import { requireAdmin } from '@/lib/require-admin';
import { getBankroll } from '@/lib/settings';
import { getRunView, kindOf, sortPicks, type MatchView } from '@/lib/run-data';
import { pct, price, rigaDateTime, rigaTime } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function ResultsPage({ params }: { params: Promise<{ runId: string }> }) {
  await requireAdmin();
  const { runId } = await params;
  const [run, bankroll] = await Promise.all([getRunView(runId), getBankroll()]);
  if (!run) notFound();

  const picks = sortPicks(run.matches);
  const count = (k: string) => picks.filter((m) => kindOf(m.chosen) === k).length;
  const notes = run.summary?.notes ?? [];
  const href = (m: MatchView) => `/results/${run.id}/match/${m.id}`;

  return (
    <AppShell>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-serif text-[28px] leading-snug text-ink">
          The <span className="italic text-accent">picks</span>
        </h1>
        <span className="text-[13px] text-ink-muted">
          {rigaDateTime(run.startedAt)} Riga - {run.trigger} run - {run.status}
        </span>
      </div>
      {run.error ? <p className="mt-3 border border-loss/30 bg-loss/10 px-4 py-2 text-[13px] text-loss">{run.error}</p> : null}

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <StatTile label="Matches" value={String(run.matches.length)} />
        <StatTile label="EDGE" value={String(count('EDGE'))} tone="accent" subtitle="staked" />
        <StatTile label="T1 + T2" value={String(count('T1') + count('T2'))} subtitle="no stake" />
        <StatTile label="Info only" value={String(count('INFO'))} />
        <StatTile label="AI cost" value={`$${run.costUsd.toFixed(2)}`} subtitle="estimate" />
      </div>

      <div className="mt-8">
        <PickSections run={run} bankroll={bankroll} />
      </div>

      <section className="mt-10" aria-labelledby="all">
        <h2 id="all" className="mb-3 text-[11px] uppercase tracking-wide text-ink-muted">
          Every match
        </h2>
        <div className="divide-y divide-hair overflow-hidden rounded-lg border border-hair">
          {run.matches.map((m) => (
            <Link key={m.id} href={href(m)} className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px] hover:bg-inset">
              <span className="text-ink">
                {m.home} v {m.away} <span className="text-ink-muted">- {rigaTime(m.kickoff)}</span>
              </span>
              <span className="tabular flex items-center gap-3 font-mono text-ink-secondary">
                {m.chosen ? (
                  <span>
                    {m.chosen.label} {pct(m.chosen.pFinal)} @ {price(m.chosen.odds)}
                  </span>
                ) : (
                  <span className="text-ink-muted">no pick</span>
                )}
                {m.chosen?.isPick ? <TierBadge tier={kindOf(m.chosen) === 'EDGE' ? 'EDGE' : (m.chosen.tier ?? 'INFO')} /> : null}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {notes.length > 0 ? (
        <section className="mt-8" aria-labelledby="notes">
          <h2 id="notes" className="mb-3 text-[11px] uppercase tracking-wide text-warning">
            What was missing in this run
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-[13px] text-ink-secondary">
            {notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </AppShell>
  );
}
