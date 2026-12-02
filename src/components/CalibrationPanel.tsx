// Admin-only tracking detail built from the settled ladder lines: how each market group did,
// and the calibration table (what APEX said would happen against what did happen).
// Only goals markets settle so far, because the final score is all the data source gives.
import type { CalibrationBucket, HitRecord, TrackSummary } from '@/lib/line-stats';
import { plLabel } from '@/lib/bankroll';

const rate = (h: HitRecord) => (h.hitRatePct === null ? '-' : h.hitRatePct.toFixed(1) + '%');
const record = (h: HitRecord) => (h.decided === 0 ? 'none settled' : h.wins + ' of ' + h.decided);

function CalRow({ b }: { b: CalibrationBucket }) {
  const gap = b.predictedPct !== null && b.actualPct !== null ? b.actualPct - b.predictedPct : null;
  return (
    <tr className="border-t border-hair">
      <td className="px-3 py-2 font-sans text-ink">{b.label}</td>
      <td>{b.n}</td>
      <td>{b.predictedPct === null ? '-' : b.predictedPct.toFixed(1) + '%'}</td>
      <td className="text-ink">{b.actualPct === null ? '-' : b.actualPct.toFixed(1) + '%'}</td>
      <td className={gap === null ? 'text-ink-muted' : Math.abs(gap) <= 5 ? 'text-accent' : Math.abs(gap) <= 10 ? 'text-warning' : 'text-loss'}>{gap === null ? '-' : (gap >= 0 ? '+' : '') + gap.toFixed(1) + ' pts'}</td>
    </tr>
  );
}

export function CalibrationPanel({ summary, bankroll }: { summary: TrackSummary; bankroll: number }) {
  return (
    <section className="mt-8" aria-labelledby="calibration">
      <h2 id="calibration" className="mb-1 text-[11px] uppercase tracking-wide text-ink-muted">
        Calibration - every shown line, picked or not
      </h2>
      <p className="mb-3 max-w-2xl text-[12px] text-ink-muted">
        {summary.settledLines} settled lines so far. Auto-tuning of the blend weight waits for about 200. Corners and shots are not settled yet: the score does not contain them.
      </p>
      <div className="overflow-x-auto rounded-lg border border-hair">
        <table className="tabular w-full min-w-[480px] text-left font-mono text-[12px] text-ink-secondary">
          <thead className="bg-elevated font-sans text-ink-muted">
            <tr>
              <th className="px-3 py-2 font-normal">Final probability</th>
              <th className="font-normal">Lines</th>
              <th className="font-normal">APEX said</th>
              <th className="font-normal">Actually hit</th>
              <th className="font-normal">Gap</th>
            </tr>
          </thead>
          <tbody>
            {summary.calibration.map((b) => (
              <CalRow key={b.label} b={b} />
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="mb-2 mt-8 text-[11px] uppercase tracking-wide text-ink-muted">By market group</h3>
      <div className="overflow-x-auto rounded-lg border border-hair">
        <table className="tabular w-full min-w-[520px] text-left font-mono text-[12px] text-ink-secondary">
          <thead className="bg-elevated font-sans text-ink-muted">
            <tr>
              <th className="px-3 py-2 font-normal">Group</th>
              <th className="font-normal">Shown lines hit</th>
              <th className="font-normal">Picks hit</th>
              <th className="font-normal">Pick profit</th>
            </tr>
          </thead>
          <tbody>
            {summary.byGroup.length === 0 ? (
              <tr className="border-t border-hair">
                <td className="px-3 py-2 font-sans text-ink-muted" colSpan={4}>
                  Nothing settled yet. The first matches settle the morning after they are played.
                </td>
              </tr>
            ) : (
              summary.byGroup.map((g) => (
                <tr key={g.group} className="border-t border-hair">
                  <td className="px-3 py-2 font-sans text-ink">{g.group}</td>
                  <td>
                    {rate(g.shown)} <span className="text-ink-muted">({record(g.shown)})</span>
                  </td>
                  <td>
                    {rate(g.picks)} <span className="text-ink-muted">({record(g.picks)})</span>
                  </td>
                  <td className={g.units >= 0 ? 'text-accent' : 'text-loss'}>{plLabel(g.units, bankroll)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
