import { notFound } from 'next/navigation';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { StatTile } from '@/components/StatTile';
import { BetCard } from '@/components/BetCard';
import { Reveal } from '@/components/Reveal';
import { TierBadge } from '@/components/TierBadge';
import { requireAdmin } from '@/lib/require-admin';
import { getBankroll } from '@/lib/settings';
import { getRunView, sortBets, type MatchView } from '@/lib/run-data';
import { pct, price, rigaDateTime, rigaTime } from '@/lib/format';
import { isHttpUrl } from '@/lib/engine/research';

export const dynamic = 'force-dynamic';

const chosen = (m: MatchView) => m.chosen ?? m.best;

function SoftList({ title, items }: { title: string; items: { factor: string; score: number; evidence: string }[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-ink-muted">{title}</div>
      <ul className="mt-1 space-y-1 text-[12px] text-ink-secondary">
        {items.map((f, i) => (
          <li key={i}>
            <span className={`tabular font-mono ${f.score > 0 ? 'text-accent' : f.score < 0 ? 'text-loss' : 'text-ink-muted'}`}>
              {f.score > 0 ? '+' : ''}
              {f.score}
            </span>{' '}
            {f.factor}: {f.evidence}
          </li>
        ))}
      </ul>
    </div>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export default async function ResultsPage({ params }: { params: Promise<{ runId: string }> }) {
  await requireAdmin();
  const { runId } = await params;
  const [run, bankroll] = await Promise.all([getRunView(runId), getBankroll()]);
  if (!run) notFound();

  const withLine = run.matches.filter((m) => chosen(m));
  const bets = sortBets(withLine.filter((m) => m.chosen?.verdict === 'BET'));
  const skips = withLine.filter((m) => m.chosen?.verdict === 'SKIP');
  const notes = run.summary?.notes ?? [];
  const t1 = bets.filter((m) => m.chosen?.tier === 'T1').length;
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
        <StatTile label="Fixtures" value={String(run.matches.length)} />
        <StatTile label="BET" value={String(bets.length)} tone="accent" subtitle={`${t1} T1`} />
        <StatTile label="SKIP" value={String(skips.length)} />
        <StatTile label="With research" value={String(run.summary?.counts?.withResearch ?? 0)} />
        <StatTile label="AI cost" value={`$${run.costUsd.toFixed(2)}`} subtitle="estimate" />
      </div>

      <section className="mt-8" aria-labelledby="bets">
        <h2 id="bets" className="mb-3 text-[11px] uppercase tracking-wide text-ink-muted">
          BET - best final probability first
        </h2>
        {bets.length === 0 ? (
          <p className="rounded-lg border border-hair bg-elevated px-5 py-4 text-[13px] text-ink-muted">No BET in this run. Nothing cleared the bar, which is a valid result.</p>
        ) : (
          <div className="space-y-4">
            {bets.map((m, i) => (
              <Reveal key={m.id} delay={Math.min(i, 6) * 0.05}>
                <BetCard match={m} line={m.chosen!} href={href(m)} bankroll={bankroll} />
              </Reveal>
            ))}
          </div>
        )}
      </section>

      {skips.length > 0 ? (
        <section className="mt-8" aria-labelledby="skips">
          <h2 id="skips" className="mb-3 text-[11px] uppercase tracking-wide text-ink-muted">
            SKIP - and why
          </h2>
          <div className="divide-y divide-hair overflow-hidden rounded-lg border border-hair">
            {skips.map((m) => (
              <div key={m.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-[13px]">
                <span className="text-ink">
                  {m.home} v {m.away}
                </span>
                <span className="text-ink-muted">{m.chosen?.reasons?.skip_reason ?? m.chosen?.reasons?.reasons?.[1] ?? 'no edge'}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-8" aria-labelledby="all">
        <h2 id="all" className="mb-3 text-[11px] uppercase tracking-wide text-ink-muted">
          Every match - open for the research, soft factors and top lines
        </h2>
        <div className="divide-y divide-hair overflow-hidden rounded-lg border border-hair">
          {run.matches.map((m) => {
            const best = chosen(m);
            const research = m.research as { sources?: string[]; model?: string | null } | null;
            return (
              <details key={m.id}>
                <summary className="flex min-h-[44px] cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px] hover:bg-inset">
                  <span className="text-ink">
                    {m.home} v {m.away} <span className="text-ink-muted">- {rigaTime(m.kickoff)}</span>
                  </span>
                  <span className="tabular flex items-center gap-3 font-mono text-ink-secondary">
                    {best ? (
                      <span>
                        {best.label} {pct(best.pFinal)}
                      </span>
                    ) : (
                      <span className="text-ink-muted">no eligible line</span>
                    )}
                    {best?.tier ? <TierBadge tier={best.tier} /> : null}
                  </span>
                </summary>
                <div className="space-y-4 border-t border-hair bg-inset px-4 py-4">
                  <div className="text-[12px] text-ink-muted">
                    Data confidence {m.dataConfidence ?? '-'}/100 - {m.labels.length ? m.labels.join(', ') : 'no flags'}
                    {research?.model ? ` - research by ${research.model}` : ''}
                  </div>
                  {m.soft ? (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <SoftList title={`${m.home} factors`} items={m.soft.home} />
                      <SoftList title={`${m.away} factors`} items={m.soft.away} />
                      <div className="text-[12px] text-ink-secondary sm:col-span-2">
                        Volatility {m.soft.volatility.score}/3: {m.soft.volatility.evidence}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[12px] text-ink-muted">No soft-factor read for this match.</p>
                  )}
                  {research?.sources?.length ? (
                    <div className="text-[12px] text-ink-muted">
                      Sources:{' '}
                      {research.sources.filter(isHttpUrl).slice(0, 4).map((s) => (
                        <a key={s} href={s} className="mr-3 text-accent hover:underline" rel="noreferrer noopener" target="_blank">
                          {hostOf(s)}
                        </a>
                      ))}
                    </div>
                  ) : null}
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-left text-[12px]">
                      <thead className="text-ink-muted">
                        <tr>
                          <th className="py-1 font-normal">Line</th>
                          <th className="font-normal">APEX</th>
                          <th className="font-normal">Bookie</th>
                          <th className="font-normal">Final</th>
                          <th className="font-normal">Odds</th>
                          <th className="font-normal">Tier</th>
                        </tr>
                      </thead>
                      <tbody className="tabular font-mono text-ink-secondary">
                        {m.lines.slice(0, 8).map((l) => (
                          <tr key={l.id} className="border-t border-hair">
                            <td className="py-1.5 pr-3 font-sans text-ink">{l.label}</td>
                            <td>{pct(l.pApex)}</td>
                            <td>{pct(l.pBookie)}</td>
                            <td>{pct(l.pFinal)}</td>
                            <td>{price(l.odds)}</td>
                            <td>{l.tier}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Link href={href(m)} className="inline-flex min-h-[44px] items-center text-[13px] text-accent hover:underline">
                    Open the full ladder
                  </Link>
                </div>
              </details>
            );
          })}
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
