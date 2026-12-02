// One BET (or SKIP) as a card. Reading order: what to back, how likely, is it worth the
// price, then why. The bar shows the final probability against the break-even point at the
// offered odds: a fill that passes the marker is value, one that stops short of it is not.
import type { LineView, MatchView } from '@/lib/run-data';
import { pct, price, rigaTime } from '@/lib/format';
import { TierBadge } from './TierBadge';
import { stakeLabel } from '@/lib/bankroll';

function Small({ label, value, tone }: { label: string; value: string; tone?: 'win' | 'loss' }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-ink-muted">{label}</div>
      <div className={`tabular font-mono text-[16px] ${tone === 'win' ? 'text-accent' : tone === 'loss' ? 'text-loss' : 'text-ink'}`}>{value}</div>
    </div>
  );
}

export function BetCard({ match, line, href, bankroll }: { match: MatchView; line: LineView; href: string; bankroll: number }) {
  const bet = line.verdict === 'BET';
  const gap = line.breakeven !== null ? line.pFinal - line.breakeven : null;
  const labels = [...new Set([...match.labels, ...line.labels])];
  const barLabel = line.breakeven === null ? 'Final probability ' + pct(line.pFinal) + ', no price to compare' : 'Final ' + pct(line.pFinal) + ' against break-even ' + pct(line.breakeven);
  return (
    <article className={`relative overflow-hidden rounded-lg border border-hair border-l-[3px] bg-elevated p-5 transition-colors hover:border-neon-line ${bet ? 'border-l-accent' : 'border-l-strong'}`}>
      {bet ? <div className="neon-rule absolute inset-x-0 top-0" aria-hidden="true" /> : null}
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
          <span className={`tabular rounded px-2 py-0.5 font-mono text-[12px] font-medium ${bet ? 'bg-accent/10 text-accent' : 'bg-inset text-ink-muted'}`}>{bet ? 'BET ' + stakeLabel(line.stake ?? 0, bankroll) : 'SKIP'}</span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <div className="font-serif text-[22px] leading-tight text-ink">{line.label}</div>
          <div className="mt-1 text-[12px] text-ink-muted">{line.odds === null ? 'No bookmaker price: check the odds before you bet' : 'at ' + price(line.odds) + (line.book ? ' (' + line.book + ')' : '')}</div>
        </div>
        <div className="text-right">
          <div className="tabular font-mono text-[40px] leading-none text-accent">{pct(line.pFinal)}</div>
          <div className="mt-1 text-[10px] uppercase tracking-wide text-ink-muted">final probability</div>
        </div>
      </div>

      <div className="mt-4" role="img" aria-label={barLabel}>
        <div className="relative h-2 w-full rounded-full bg-inset">
          <div className="h-full rounded-full bg-accent" style={{ width: Math.min(100, line.pFinal * 100) + '%' }} />
          {line.breakeven !== null ? <div className="absolute -top-1 h-4 w-0.5 bg-ink" style={{ left: Math.min(100, line.breakeven * 100) + '%' }} /> : null}
        </div>
        <div className="tabular mt-1 flex justify-between font-mono text-[10px] text-ink-muted">
          <span>0%</span>
          <span>{line.breakeven === null ? '' : 'break-even ' + pct(line.breakeven)}</span>
          <span>100%</span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Small label="APEX" value={pct(line.pApex)} />
        <Small label="Bookie" value={pct(line.pBookie)} />
        <Small label="Odds" value={price(line.odds)} />
        <Small label="Over break-even" value={gap === null ? '-' : (gap >= 0 ? '+' : '') + (gap * 100).toFixed(1) + ' pts'} tone={gap === null ? undefined : gap > 0 ? 'win' : 'loss'} />
      </div>

      {line.reasons ? (
        <div className="mt-5 grid gap-4 border-t border-hair pt-4 sm:grid-cols-2">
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
          <div className="border-l-2 border-loss/40 pl-4 text-[13px] text-ink-secondary">
            <div className="text-[10px] uppercase tracking-wide text-loss">Case against</div>
            <p className="mt-1">{line.reasons.case_against}</p>
          </div>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <span className={labels.length ? 'text-warning' : 'text-ink-muted'}>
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
