// The v7 numbers that matter: the BET record, progress to the 60-pick check, and the gate's
// BET vs SKIP hit rate. Used on the dashboard and the tracking page.
import { StatTile } from './StatTile';
import { GATE_TEST_BETS, type V7Summary } from '@/lib/v7-stats';

const p = (v: number | null, d = 0) => (v === null ? '-' : v.toFixed(d) + '%');
const sub = (k: { decided: number; wins: number; open: number }) => (k.decided === 0 ? (k.open ? k.open + ' open, none settled yet' : 'no picks yet') : `${k.wins} of ${k.decided} won`);

export function VoteTiles({ s }: { s: V7Summary }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile label="BET hit rate" value={p(s.overall.hitPct)} subtitle={sub(s.overall)} progressPct={s.overall.hitPct ?? undefined} />
      <StatTile label="BET ROI" value={s.overall.roiPct === null ? '-' : `${s.overall.roiPct >= 0 ? '+' : ''}${s.overall.roiPct.toFixed(1)}%`} tone={s.overall.roiPct !== null && s.overall.roiPct < 0 ? 'loss' : 'accent'} subtitle={`${s.overall.units >= 0 ? '+' : ''}${s.overall.units.toFixed(1)} units`} />
      <StatTile label="60-pick check" value={`${s.gate.settled}/${GATE_TEST_BETS}`} subtitle="settled BET picks" progressPct={s.gate.progress} />
      <StatTile
        label="Won and lost, all BET"
        value={s.overall.decided ? `${s.overall.wins}-${s.overall.decided - s.overall.wins}` : '-'}
        subtitle={s.overall.decided ? `${s.overall.open} still open${s.streak.type ? `, last ${s.streak.n} ${s.streak.type === 'win' ? 'won' : 'lost'}` : ''}` : `${s.overall.open} open, waiting for results`}
      />
    </div>
  );
}
