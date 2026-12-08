// The history next to the live record: what the first backtest found, win rate and loss rate included.
// Data: backtest/results/dashboard/summary.json (made from the saved backtest results, see docs/BACKTEST_REPORT.md).
import summary from '../../backtest/results/dashboard/summary.json';

interface Row {
  config: string;
  season: string;
  kind: string;
  bets: number;
  wins: number;
  losses: number;
  pushes: number;
  winPct: number | null;
  lossPct: number | null;
  roiPct: number | null;
}

const rows = summary.rows as Row[];
const f = (v: number | null, d = 1) => (v === null ? '-' : v.toFixed(d));
const KIND: Record<string, string> = { tuning: 'tuning season', locked: 'locked final test', bonus: 'partial, only a bonus' };

export function BacktestPanel() {
  return (
    <section className="mt-8" aria-labelledby="backtest">
      <h2 id="backtest" className="mb-1 text-[11px] uppercase tracking-wide text-ink-muted">
        Backtest - what the history says
      </h2>
      <p className="mb-3 max-w-2xl text-[12px] text-ink-muted">
        The same kind of pick, run over past seasons with the rules fixed beforehand. The locked test (2025/26) was opened once. To break even at these prices a pick has to win roughly two games in three, so
        a win rate near 66% can still lose money.
      </p>
      <div className="overflow-x-auto rounded-lg border border-hair">
        <table className="tabular w-full min-w-[640px] text-left font-mono text-[12px] text-ink-secondary">
          <thead className="bg-elevated font-sans text-ink-muted">
            <tr>
              <th className="px-3 py-2 font-normal">Setup</th>
              <th className="font-normal">Season</th>
              <th className="font-normal">Bets</th>
              <th className="font-normal">Won</th>
              <th className="font-normal">Lost</th>
              <th className="font-normal">Win rate</th>
              <th className="font-normal">Loss rate</th>
              <th className="font-normal">Profit per euro</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.config + r.season} className={`border-t border-hair ${r.kind === 'locked' ? 'bg-accent/5' : ''}`}>
                <td className="px-3 py-2 font-sans text-ink">{r.config}</td>
                <td>
                  {r.season} <span className="font-sans text-ink-muted">({KIND[r.kind]})</span>
                </td>
                <td>{r.bets}</td>
                <td>{r.wins}</td>
                <td>{r.losses}</td>
                <td className="text-ink">{f(r.winPct)}%</td>
                <td>{f(r.lossPct)}%</td>
                <td className={r.roiPct === null ? '' : r.roiPct >= 0 ? 'text-accent' : 'text-loss'}>{r.roiPct === null ? '-' : (r.roiPct >= 0 ? '+' : '') + r.roiPct.toFixed(2) + '%'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12px] text-ink-muted">
        Pushes (stake returned) are left out of the win and loss rates. Full report with charts: docs/BACKTEST_REPORT.md in the code repository.
      </p>
    </section>
  );
}
