// One v7 BET pick as a short card: match, the pick, stake, odds, market chance, votes and
// tags. Everything else (Claude's reasons, the case against, news links) opens under the arrow.
// Native <details>: no script, works before the page has loaded, and keeps cards short so three
// to four fit on a phone screen.
import type { LineView, MatchView } from '@/lib/run-data';
import { pct, price, rigaTime } from '@/lib/format';

const unitLabel = (stake: number | null): string => (stake === null ? '-' : `${stake % 1 === 0 ? stake : stake.toFixed(1)} unit${stake === 1 ? '' : 's'}`);

const sourcesOf = (m: MatchView): string[] => {
  const sources = (m.research as { sources?: string[] } | null)?.sources ?? [];
  return sources.filter((s) => typeof s === 'string' && s.startsWith('http'));
};
const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-ink-muted">{label}</div>
      <div className="tabular font-mono text-[15px] text-ink">{value}</div>
    </div>
  );
}

export function BetCard({ match, line, href, open }: { match: MatchView; line: LineView; href: string; open?: boolean }) {
  const tags = [...line.trapTags, ...(line.isEdge ? ['EDGE'] : [])];
  const r = line.reasons;
  const sources = sourcesOf(match);
  return (
    <details open={open} className="group relative overflow-hidden rounded-lg border border-hair border-l-[3px] border-l-accent bg-elevated transition-colors open:border-neon-line hover:border-neon-line">
      <div className="neon-rule absolute inset-x-0 top-0" aria-hidden="true" />
      <summary className="flex min-h-[64px] cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12px] text-ink-muted">
            {match.home} v {match.away} - {rigaTime(match.kickoff)}
          </div>
          <div className="mt-0.5 truncate font-serif text-[18px] leading-tight text-ink">{line.label}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
            <span className="tabular font-mono">@ {price(line.odds)}</span>
            <span className="tabular font-mono text-accent">BET {unitLabel(line.stake)}</span>
            <span className="tabular font-mono">{line.votes ?? 0} vote{(line.votes ?? 0) === 1 ? '' : 's'}</span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="tabular font-mono text-[28px] leading-none text-accent">{pct(line.pBookie, 0)}</div>
          <span className="rounded bg-accent/10 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-accent">market</span>
        </div>
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-hair text-ink-secondary group-open:rotate-180" aria-label="Show details">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M3 5.5 7 9.5 11 5.5" />
          </svg>
        </span>
      </summary>

      <div className="space-y-4 border-t border-hair px-4 pb-4 pt-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Fact label="Stake" value={unitLabel(line.stake)} />
          <Fact label="Odds" value={price(line.odds)} />
          <Fact label="Market chance" value={pct(line.pBookie)} />
          <Fact label="Model chance" value={pct(line.pApex)} />
        </div>

        {tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <span key={t} className="rounded border border-hair px-2 py-0.5 text-[11px] uppercase tracking-wide text-ink-secondary">
                {t}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-[12px] text-ink-muted">No trap tags on this match.</p>
        )}

        {r && r.reasons.length > 0 ? (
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
              <div className="text-[10px] uppercase tracking-wide text-loss">Case against</div>
              <p className="mt-1">{r.case_against}</p>
            </div>
          </div>
        ) : null}

        <div>
          <div className="text-[10px] uppercase tracking-wide text-ink-muted">News links</div>
          {sources.length === 0 ? (
            <p className="mt-1 text-[12px] text-ink-muted">No research sources recorded for this match.</p>
          ) : (
            <ul className="mt-1 space-y-1 text-[12px] text-ink-secondary">
              {sources.slice(0, 6).map((s, i) => (
                <li key={i}>
                  <a href={s} rel="noreferrer noopener" target="_blank" className="text-accent hover:underline">
                    {host(s)}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className="text-ink-muted">{match.competition}</span>
          <a href={href} className="inline-flex min-h-[44px] items-center text-accent hover:underline">
            All lines for this match
          </a>
        </div>
      </div>
    </details>
  );
}
