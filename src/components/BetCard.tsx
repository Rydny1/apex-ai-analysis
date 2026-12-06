// One pick as a short card: match, the pick, the chance. Everything else opens under the arrow.
// Native <details>: no script, works before the page has loaded, and keeps cards short so three
// to four fit on a phone screen. EDGE is the only kind with a stake; T1 and T2 say "no stake".
import type { LineView, MatchView } from '@/lib/run-data';
import { kindOf } from '@/lib/run-data';
import { pct, price, rigaTime } from '@/lib/format';
import { TierBadge } from './TierBadge';
import { stakeLabel } from '@/lib/bankroll';
import { isHttpUrl } from '@/lib/engine/research';

interface NewsFlag { team: string; type: string; text: string; source: string; severity?: string }
const newsOf = (m: MatchView): { checked: boolean; summary?: string; flags: NewsFlag[] } => {
  const n = (m.research as { news?: { summary?: string; flags?: NewsFlag[] } | null } | null)?.news;
  return { checked: Boolean(n), summary: n?.summary, flags: (n?.flags ?? []).filter((f) => isHttpUrl(f.source)) };
};
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

function Fact({ label, value, tone }: { label: string; value: string; tone?: 'win' | 'loss' }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-ink-muted">{label}</div>
      <div className={`tabular font-mono text-[15px] ${tone === 'win' ? 'text-accent' : tone === 'loss' ? 'text-loss' : 'text-ink'}`}>{value}</div>
    </div>
  );
}

const KIND_NOTE: Record<string, string> = { EDGE: 'Staked: Portugal big-3 test', T1: 'No edge, no stake', T2: 'No edge, no stake', INFO: 'Information only' };

export function BetCard({ match, line, href, bankroll, open }: { match: MatchView; line: LineView; href: string; bankroll: number; open?: boolean }) {
  const kind = kindOf(line) ?? 'INFO';
  const edge = kind === 'EDGE';
  const gap = line.breakeven !== null ? line.pFinal - line.breakeven : null;
  const news = newsOf(match);
  const labels = [...new Set([...match.labels, ...line.labels.filter((l) => l !== 'EDGE')])];
  const r = line.reasons;
  return (
    <details open={open} className={`group relative overflow-hidden rounded-lg border border-hair border-l-[3px] bg-elevated transition-colors open:border-neon-line hover:border-neon-line ${edge ? 'border-l-accent' : 'border-l-strong'}`}>
      {edge ? <div className="neon-rule absolute inset-x-0 top-0" aria-hidden="true" /> : null}
      <summary className="flex min-h-[64px] cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12px] text-ink-muted">
            {match.home} v {match.away} - {rigaTime(match.kickoff)}
          </div>
          <div className="mt-0.5 truncate font-serif text-[18px] leading-tight text-ink">{line.label}</div>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-muted">
            <span className="tabular font-mono">@ {price(line.odds)}</span>
            <span>{edge ? 'BET ' + stakeLabel(r?.stake_pct ?? line.stake ?? 1, bankroll) : 'no stake'}</span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="tabular font-mono text-[28px] leading-none text-accent">{pct(line.pFinal, 0)}</div>
          <span className={edge ? 'rounded bg-accent/10 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-accent' : ''}>{edge ? 'EDGE' : <TierBadge tier={line.tier ?? kind} />}</span>
        </div>
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-hair text-ink-secondary group-open:rotate-180" aria-label="Show details">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M3 5.5 7 9.5 11 5.5" />
          </svg>
        </span>
      </summary>

      <div className="space-y-4 border-t border-hair px-4 pb-4 pt-4">
        <div role="img" aria-label={`Chance ${pct(line.pFinal)} against break-even ${pct(line.breakeven)}`}>
          <div className="relative h-2 w-full rounded-full bg-inset">
            <div className="h-full rounded-full bg-accent" style={{ width: Math.min(100, line.pFinal * 100) + '%' }} />
            {line.breakeven !== null ? <div className="absolute -top-1 h-4 w-0.5 bg-ink" style={{ left: Math.min(100, line.breakeven * 100) + '%' }} /> : null}
          </div>
          <div className="tabular mt-1 flex justify-between font-mono text-[10px] text-ink-muted">
            <span>0%</span>
            <span>break-even {pct(line.breakeven)}</span>
            <span>100%</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Fact label="Chance" value={pct(line.pFinal)} />
          <Fact label="Average odds" value={price(line.odds)} />
          <Fact label="Best odds" value={r?.best_odds ? price(r.best_odds) + (r.best_book ? ' ' + r.best_book : '') : '-'} />
          <Fact label="Over break-even" value={gap === null ? '-' : (gap >= 0 ? '+' : '') + (gap * 100).toFixed(1) + ' pts'} tone={gap === null ? undefined : gap > 0 ? 'win' : 'loss'} />
        </div>
        <p className="text-[12px] text-ink-muted">{KIND_NOTE[kind]}. {match.competition}.</p>

        {r && (r.reasons.length > 0 || r.case_against) ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <ul className="space-y-1.5 text-[13px] text-ink-secondary">
              {r.reasons.map((x, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-accent" aria-hidden="true">+</span>
                  <span>{x}</span>
                </li>
              ))}
            </ul>
            <div className="border-l-2 border-loss/40 pl-4 text-[13px] text-ink-secondary">
              <div className="text-[10px] uppercase tracking-wide text-loss">Case against{r.risk ? ' - risk ' + r.risk : ''}</div>
              <p className="mt-1">{r.case_against}</p>
            </div>
          </div>
        ) : null}

        <div>
          <div className="text-[10px] uppercase tracking-wide text-ink-muted">News check</div>
          {news.flags.length === 0 ? (
            <p className="mt-1 text-[12px] text-ink-muted">{news.checked ? (news.summary || 'No injury, rotation or off-pitch flag found.') : 'The news check did not run for this match.'}</p>
          ) : (
            <ul className="mt-1 space-y-1 text-[12px] text-ink-secondary">
              {news.flags.map((f, i) => (
                <li key={i}>
                  <span className="text-warning">{f.type}</span> - {f.team}: {f.text}{' '}
                  <a href={f.source} rel="noreferrer noopener" target="_blank" className="text-accent hover:underline">{host(f.source)}</a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className={labels.length ? 'text-warning' : 'text-ink-muted'}>{labels.length ? labels.join(' - ') : 'no flags'}</span>
          <a href={href} className="inline-flex min-h-[44px] items-center text-accent hover:underline">All lines for this match</a>
        </div>
      </div>
    </details>
  );
}
