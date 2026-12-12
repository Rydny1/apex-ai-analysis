import { AppShell } from '@/components/AppShell';
import { VoteTiles } from '@/components/VoteTiles';
import { BacktestPanel } from '@/components/BacktestPanel';
import { getPublicStats } from '@/lib/public-stats';
import { GATE_TEST_BETS } from '@/lib/v7-stats';
import { rigaDateTime } from '@/lib/format';

const p = (v: number | null, d = 1) => (v === null ? '-' : v.toFixed(d) + '%');
const signed = (v: number | null, d = 1, unit = '%') => (v === null ? '-' : (v >= 0 ? '+' : '') + v.toFixed(d) + unit);

export default async function TrackingPage() {
  const { summary: s } = await getPublicStats();

  return (
    <AppShell>
      <h1 className="font-serif text-[28px] leading-snug text-ink">
        The <span className="italic text-accent">track record</span>
      </h1>
      <p className="mt-2 max-w-xl text-[13px] text-ink-secondary">
        Every BET of the v7 engine, settled against the final score. A BET needs Claude&apos;s sign-off on a gated line (market chance 65%+, odds 1.25 to 1.60). SKIP lines in
        the same gate are tracked too, so the two bands can be compared.
      </p>

      <div className="mt-6">
        <VoteTiles s={s} />
      </div>

      <section className="mt-8" aria-labelledby="votes">
        <h2 id="votes" className="mb-1 text-[11px] uppercase tracking-wide text-ink-muted">
          Hit rate by vote count
        </h2>
        <p className="mb-3 max-w-2xl text-[12px] text-ink-muted">
          Each BET gets 0 to 3 votes: model chance at or above market chance, no trap tag, and the Portugal-big-3 EDGE rule. Stake rises with votes.
        </p>
        <div className="overflow-x-auto rounded-lg border border-hair">
          <table className="tabular w-full min-w-[480px] text-left font-mono text-[12px] text-ink-secondary">
            <thead className="bg-elevated font-sans text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-normal">Votes</th>
                <th className="font-normal">Picks</th>
                <th className="font-normal">Settled</th>
                <th className="font-normal">Hit</th>
                <th className="font-normal">Avg odds</th>
                <th className="font-normal">ROI</th>
              </tr>
            </thead>
            <tbody>
              {s.byVotes.map((v) => (
                <tr key={v.votes} className="border-t border-hair">
                  <td className="px-3 py-2 font-sans text-ink">{v.label}</td>
                  <td>{v.stats.picks}</td>
                  <td>{v.stats.decided}</td>
                  <td className="text-ink">{p(v.stats.hitPct, 0)}</td>
                  <td>{v.stats.avgOdds === null ? '-' : v.stats.avgOdds.toFixed(2)}</td>
                  <td className={v.stats.roiPct === null ? '' : v.stats.roiPct >= 0 ? 'text-accent' : 'text-loss'}>{signed(v.stats.roiPct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="gate">
        <h2 id="gate" className="mb-1 text-[11px] uppercase tracking-wide text-ink-muted">
          BET vs SKIP in the gate
        </h2>
        <p className="mb-3 max-w-2xl text-[12px] text-ink-muted">
          Every match that cleared the market gate got a Claude verdict (top 20 by market chance). This checks whether Claude&apos;s BET calls actually beat its SKIP calls,
          to {GATE_TEST_BETS} settled BET picks.
        </p>
        <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-hair">
          <div className="h-full rounded-full bg-accent transition-[width] duration-700 ease-out" style={{ width: `${Math.max(0, Math.min(100, s.gate.progress))}%` }} />
        </div>
        <div className="overflow-x-auto rounded-lg border border-hair">
          <table className="tabular w-full min-w-[420px] text-left font-mono text-[12px] text-ink-secondary">
            <thead className="bg-elevated font-sans text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-normal">Claude said</th>
                <th className="font-normal">Settled</th>
                <th className="font-normal">Hit</th>
                <th className="font-normal">Avg odds</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-hair">
                <td className="px-3 py-2 font-sans text-ink">BET</td>
                <td>{s.gate.bet.decided}</td>
                <td className="text-accent">{p(s.gate.bet.hitPct, 0)}</td>
                <td>{s.gate.bet.avgOdds === null ? '-' : s.gate.bet.avgOdds.toFixed(2)}</td>
              </tr>
              <tr className="border-t border-hair">
                <td className="px-3 py-2 font-sans text-ink">SKIP</td>
                <td>{s.gate.skip.decided}</td>
                <td>{p(s.gate.skip.hitPct, 0)}</td>
                <td>{s.gate.skip.avgOdds === null ? '-' : s.gate.skip.avgOdds.toFixed(2)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <BacktestPanel />

      <section className="mt-8" aria-labelledby="recent">
        <h2 id="recent" className="mb-3 text-[11px] uppercase tracking-wide text-ink-muted">
          Latest settled BET picks
        </h2>
        {s.recent.filter((r) => r.verdict === 'BET').length === 0 ? (
          <p className="rounded-lg border border-hair bg-elevated px-5 py-4 text-[13px] text-ink-muted">No BET has settled yet. The first matches settle within hours of full time.</p>
        ) : (
          <div className="divide-y divide-hair overflow-hidden rounded-lg border border-hair">
            {s.recent
              .filter((r) => r.verdict === 'BET')
              .map((r) => (
                <div key={r.key + r.runStartedAt} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]">
                  <span className="min-w-0">
                    <span className="text-ink">{r.match}</span>
                    <span className="ml-2 text-ink-muted">{r.label}</span>
                    <span className="ml-2 text-[11px] text-ink-muted">{r.kickoff ? rigaDateTime(r.kickoff) : ''}</span>
                  </span>
                  <span className="tabular flex items-center gap-3 font-mono">
                    <span className="text-ink-muted">{r.votes ?? 0} votes</span>
                    <span className="text-ink-muted">{r.odds ? r.odds.toFixed(2) : '-'}</span>
                    <span className={r.result === 'win' ? 'text-accent' : 'text-loss'}>{r.result === 'win' ? 'W' : 'L'}</span>
                  </span>
                </div>
              ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
