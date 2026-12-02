import { notFound } from 'next/navigation';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { TierBadge } from '@/components/TierBadge';
import { requireAdmin } from '@/lib/require-admin';
import { getMatchLadder, type LineView } from '@/lib/run-data';
import { pct, price, rigaTime } from '@/lib/format';
import { groupOf } from '@/lib/line-stats';
import { getBankroll } from '@/lib/settings';
import { stakeLabel } from '@/lib/bankroll';

export const dynamic = 'force-dynamic';

export default async function LadderPage({ params }: { params: Promise<{ runId: string; matchId: string }> }) {
  await requireAdmin();
  const { runId, matchId } = await params;
  const [data, bankroll] = await Promise.all([getMatchLadder(runId, matchId), getBankroll()]);
  if (!data) notFound();
  const { match, lines } = data;

  const groups = new Map<string, LineView[]>();
  for (const l of lines) groups.set(groupOf(l.market), [...(groups.get(groupOf(l.market)) ?? []), l]);

  return (
    <AppShell>
      <Link href={`/results/${runId}`} className="inline-flex min-h-[44px] items-center text-[13px] text-ink-muted hover:text-ink">
        Back to the run
      </Link>
      <h1 className="font-serif text-[28px] leading-snug text-ink">
        {match.home_team as string} v {match.away_team as string}
      </h1>
      <p className="mt-1 text-[13px] text-ink-muted">
        {rigaTime(match.kickoff as string)} Riga - {match.competition as string} - {lines.length} lines priced
      </p>

      {[...groups].map(([group, rows]) => (
        <section key={group} className="mt-8" aria-label={group}>
          <h2 className="mb-2 text-[11px] uppercase tracking-wide text-ink-muted">
            {group} ({rows.length})
          </h2>
          <div className="overflow-x-auto rounded-lg border border-hair">
            <table className="w-full min-w-[640px] text-left text-[12px]">
              <thead className="bg-elevated text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-normal">Line</th>
                  <th className="font-normal">APEX</th>
                  <th className="font-normal">Bookie</th>
                  <th className="font-normal">Final</th>
                  <th className="font-normal">Odds</th>
                  <th className="font-normal">Break-even</th>
                  <th className="font-normal">Tier</th>
                </tr>
              </thead>
              <tbody className="tabular font-mono text-ink-secondary">
                {rows.map((l) => (
                  <tr key={l.id} className={`border-t border-hair ${l.verdict === 'BET' ? 'bg-accent/5' : ''}`}>
                    <td className="px-3 py-1.5 font-sans text-ink">
                      {l.label}
                      {l.verdict === 'BET' ? <span className="ml-2 text-accent">BET {stakeLabel(l.stake ?? 0, bankroll)}</span> : null}
                    </td>
                    <td>{pct(l.pApex)}</td>
                    <td>{pct(l.pBookie)}</td>
                    <td className="text-ink">{pct(l.pFinal)}</td>
                    <td>{price(l.odds)}</td>
                    <td>{pct(l.breakeven)}</td>
                    <td>{l.tier ? <TierBadge tier={l.tier} /> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </AppShell>
  );
}
