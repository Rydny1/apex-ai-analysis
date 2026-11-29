// One BET (or SKIP) as a card: the line, then the numbers, then the reasons.
import type { LineView, MatchView } from '@/lib/run-data';
import { pct, price, rigaTime } from '@/lib/format';
import { TierBadge } from './TierBadge';

function Num({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-ink-muted">{label}</div>
      <div className={`tabular font-mono text-[18px] ${strong ? 'text-accent' : 'text-ink'}`}>{value}</div>
    </div>
  );
}

export function BetCard({ match, line, href }: { match: MatchView; line: LineView; href: string }) {
  const bet = line.verdict === 'BET';
  const gap = line.breakeven !== null ? line.pFinal - line.breakeven : null;
  const labels = [...new Set([...match.labels, ...line.labels])];
  return (
    <article className="border border-hair bg-elevated p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-medium text-ink">
            {match.home} v {match.away}
          </h3>
          <div className="mt-0.5 text-[12px] text-ink-muted">
            {rigaTime(match.kickoff)} Riga - {match.competition}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {line.tier ? <TierBadge tier={line.tier} /> : null}
          <span className={`tabular font-mono text-[13px] ${bet ? 'text-accent' : 'text-ink-muted'}`}>{bet ? `BET ${line.stake}u` : 'SKIP'}</span>
        </div>
      </div>

      <div className="mt-4 font-serif text-[22px] text-ink">{line.label}</div>

      <div className="mt-4 grid grid-cols-3 gap-4 sm:grid-cols-6">
        <Num label="APEX" value={pct(line.pApex)} />
        <Num label="Bookie" value={pct(line.pBookie)} />
        <Num label="Final" value={pct(line.pFinal)} strong />
        <Num label="Odds" value={price(line.odds)} />
        <Num label="Break-even" value={pct(line.breakeven)} />
        <Num label="Edge" value={gap === null ? '-' : `${gap >= 0 ? '+' : ''}${(gap * 100).toFixed(1)} pts`} strong={gap !== null && gap > 0} />
      </div>

      {line.reasons ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <ul className="space-y-1.5 text-[13px] text-ink-secondary">
            {(bet ? line.reasons.reasons : [line.reasons.skip_reason ?? line.reasons.reasons[0]]).filter(Boolean).map((r, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-accent" aria-hidden="true">
                  +
                </span>
                <span>{r}</span>
              </li>
            ))}
          </ul>
          <div className="border-l border-hair pl-4 text-[13px] text-ink-secondary">
            <div className="text-[10px] uppercase tracking-wide text-loss">Case against</div>
            <p className="mt-1">{line.reasons.case_against}</p>
          </div>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-muted">
        <span>
          {labels.length ? labels.join(' - ') : 'no flags'}
          {line.reasons?.source === 'claude' ? ' - Claude verdict' : ''}
        </span>
        <a href={href} className="inline-flex min-h-[44px] items-center text-accent hover:underline">
          Full ladder
        </a>
      </div>
    </article>
  );
}
