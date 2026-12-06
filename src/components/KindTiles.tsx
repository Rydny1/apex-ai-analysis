// The four numbers that matter, from the v6 track record: EDGE progress and profit, then how often
// T1 and T2 actually hit. Used on the dashboard and the tracking page.
import { StatTile } from './StatTile';
import { EDGE_TEST_BETS, type V6Summary } from '@/lib/v6-stats';

const p = (v: number | null, d = 0) => (v === null ? '-' : v.toFixed(d) + '%');
const sub = (k: { decided: number; wins: number; saidPct: number | null; open: number }) => (k.decided === 0 ? (k.open ? k.open + ' open, none settled yet' : 'no picks yet') : `${k.wins} of ${k.decided} - said ${p(k.saidPct)}`);

export function KindTiles({ s }: { s: V6Summary }) {
  const [edge, t1, t2] = s.kinds;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile label="EDGE test" value={`${edge.decided}/${EDGE_TEST_BETS}`} subtitle={edge.decided ? `${s.edgeProfitPct >= 0 ? '+' : ''}${s.edgeProfitPct.toFixed(1)}% of bankroll - ${edge.wins} won` : 'staked bets settled'} progressPct={s.edgeProgress} tone={s.edgeProfitPct < 0 ? 'loss' : 'accent'} />
      <StatTile label="T1 hit rate" value={p(t1.hitPct)} subtitle={sub(t1)} progressPct={t1.hitPct ?? undefined} />
      <StatTile label="T2 hit rate" value={p(t2.hitPct)} subtitle={sub(t2)} progressPct={t2.hitPct ?? undefined} />
      <StatTile label="Open picks" value={String(s.kinds.reduce((n, k) => n + k.open, 0))} subtitle={s.streak.type ? `last ${s.streak.n} settled: ${s.streak.type}` : 'waiting for results'} />
    </div>
  );
}
