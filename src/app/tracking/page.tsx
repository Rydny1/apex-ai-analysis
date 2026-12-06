import { AppShell } from '@/components/AppShell';
import { KindTiles } from '@/components/KindTiles';
import { TierBadge } from '@/components/TierBadge';
import { TrackRecordChart } from '@/components/TrackRecordChart';
import { getSettledLines } from '@/lib/run-data';
import { kindOfRow, summariseV6, type KindStats } from '@/lib/v6-stats';
import { rigaDateTime } from '@/lib/format';

export const dynamic = 'force-dynamic';

const p = (v: number | null, d = 1) => (v === null ? '-' : v.toFixed(d) + '%');
const signed = (v: number | null, d = 1, unit = '%') => (v === null ? '-' : (v >= 0 ? '+' : '') + v.toFixed(d) + unit);
const KIND_NAME: Record<string, string> = { EDGE: 'EDGE (staked, Portugal big 3)', T1: 'T1 - 80% and up', T2: 'T2 - 70 to 80%', INFO: 'Information only' };

function Row({ k }: { k: KindStats }) {
  const gapTone = k.gapPts === null ? 'text-ink-muted' : Math.abs(k.gapPts) <= 5 ? 'text-accent' : Math.abs(k.gapPts) <= 10 ? 'text-warning' : 'text-loss';
  return (
    <tr className="border-t border-hair">
      <td className="px-3 py-2.5 font-sans text-ink">
        <TierBadge tier={k.kind} /> <span className="ml-1 text-ink-muted">{KIND_NAME[k.kind].replace(/^[^-(]+[-(]?\s?/, '')}</span>
      </td>
      <td>{k.picks}</td>
      <td>{k.decided}</td>
      <td className="text-ink">{p(k.hitPct)}</td>
      <td>{p(k.saidPct)}</td>
      <td className={gapTone}>{signed(k.gapPts, 1, ' pts')}</td>
      <td>{k.avgOdds === null ? '-' : k.avgOdds.toFixed(2)}</td>
      <td className={k.flatRoiPct === null ? '' : k.flatRoiPct >= 0 ? 'text-accent' : 'text-loss'}>{signed(k.flatRoiPct)}</td>
    </tr>
  );
}

export default async function TrackingPage() {
  const rows = await getSettledLines();
  const s = summariseV6(rows);
  const series = s.curve.map((c) => ({ date: c.at, cumulativeUnits: Math.round(c.value * 100) / 100 }));

  return (
    <AppShell>
      <h1 className="font-serif text-[28px] leading-snug text-ink">
        The <span className="italic text-accent">track record</span>
      </h1>
      <p className="mt-2 max-w-xl text-[13px] text-ink-secondary">
        Every pick of the v6 engine, settled against the final score. Only EDGE picks are staked. T1 and T2 are tracked so we can see if the percentage is honest.
      </p>

      <div className="mt-6">
        <KindTiles s={s} />
        {s.insights.length > 0 ? <p className="mt-3 text-[12px] text-ink-muted">{s.insights.join(' ')}</p> : null}
      </div>

      <section className="mt-8" aria-labelledby="groups">
        <h2 id="groups" className="mb-1 text-[11px] uppercase tracking-wide text-ink-muted">
          How each group did
        </h2>
        <p className="mb-3 max-w-2xl text-[12px] text-ink-muted">
          &quot;Said&quot; is the average chance we showed. &quot;Hit&quot; is how often it won. A big gap means the percentage is lying. Flat ROI is what 1 unit on every pick would have made: a measuring stick, not a stake.
        </p>
        <div className="overflow-x-auto rounded-lg border border-hair">
          <table className="tabular w-full min-w-[640px] text-left font-mono text-[12px] text-ink-secondary">
            <thead className="bg-elevated font-sans text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-normal">Group</th>
                <th className="font-normal">Picks</th>
                <th className="font-normal">Settled</th>
                <th className="font-normal">Hit</th>
                <th className="font-normal">Said</th>
                <th className="font-normal">Gap</th>
                <th className="font-normal">Avg odds</th>
                <th className="font-normal">Flat ROI</th>
              </tr>
            </thead>
            <tbody>
              {s.kinds.map((k) => (
                <Row key={k.kind} k={k} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="edge">
        <h2 id="edge" className="mb-1 text-[11px] uppercase tracking-wide text-ink-muted">
          EDGE test - 1% of bankroll a bet
        </h2>
        <p className="mb-3 max-w-2xl text-[12px] text-ink-muted">
          After 60 settled EDGE bets the report judges it: keep, change or stop. Profit below is in % of bankroll.
        </p>
        <TrackRecordChart points={series} height={220} />
      </section>

      <section className="mt-8" aria-labelledby="markets">
        <h2 id="markets" className="mb-3 text-[11px] uppercase tracking-wide text-ink-muted">
          By market - T1 and T2 hit rate
        </h2>
        <div className="overflow-x-auto rounded-lg border border-hair">
          <table className="tabular w-full min-w-[480px] text-left font-mono text-[12px] text-ink-secondary">
            <thead className="bg-elevated font-sans text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-normal">Market</th>
                <th className="font-normal">T1 hit</th>
                <th className="font-normal">T2 hit</th>
              </tr>
            </thead>
            <tbody>
              {s.byMarket.length === 0 ? (
                <tr className="border-t border-hair">
                  <td className="px-3 py-2 font-sans text-ink-muted" colSpan={3}>
                    Nothing settled yet. Picks settle the morning after the match.
                  </td>
                </tr>
              ) : (
                s.byMarket.map((m) => (
                  <tr key={m.market} className="border-t border-hair">
                    <td className="px-3 py-2 font-sans text-ink">{m.market}</td>
                    <td>
                      {p(m.t1.hitPct, 0)} <span className="text-ink-muted">({m.t1.wins} of {m.t1.decided})</span>
                    </td>
                    <td>
                      {p(m.t2.hitPct, 0)} <span className="text-ink-muted">({m.t2.wins} of {m.t2.decided})</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="recent">
        <h2 id="recent" className="mb-3 text-[11px] uppercase tracking-wide text-ink-muted">
          Latest settled picks
        </h2>
        {s.recent.length === 0 ? (
          <p className="rounded-lg border border-hair bg-elevated px-5 py-4 text-[13px] text-ink-muted">No pick has settled yet. The first matches settle the morning after they are played.</p>
        ) : (
          <div className="divide-y divide-hair overflow-hidden rounded-lg border border-hair">
            {s.recent.map((r) => (
              <div key={r.key + r.runStartedAt} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]">
                <span className="min-w-0">
                  <span className="text-ink">{r.match}</span>
                  <span className="ml-2 text-ink-muted">{r.label}</span>
                  <span className="ml-2 text-[11px] text-ink-muted">{r.kickoff ? rigaDateTime(r.kickoff) : ''}</span>
                </span>
                <span className="tabular flex items-center gap-3 font-mono">
                  <TierBadge tier={kindOfRow(r)} />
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
