import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { buildCumulativeSeries, summarizeTrackRecord, type TrackRecordRow } from '@/lib/track-record';
import { HomeNav } from '@/components/home/HomeNav';
import { Hero } from '@/components/home/Hero';
import { MetricStrip } from '@/components/home/MetricStrip';
import { Ticker, type TickerItem } from '@/components/home/Ticker';
import { TrackRecordChart } from '@/components/TrackRecordChart';
import { Reveal } from '@/components/Reveal';

// The public, signed-out homepage - a portfolio landing page, not a redirect
// into the app. Reads the same global_track_record every signed-in page
// reads, so the numbers here are never a separate, prettier set from what a
// signed-in account sees on /tracking.
export default async function HomePage() {
  const supabase = await createClient();
  // The auth check and the track-record read don't depend on each other -
  // running them in parallel instead of one after the other cuts a full
  // round trip off this page's time-to-first-byte.
  const [{ data: userData }, { data: rawRows }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from('global_track_record').select('*').order('settled_at', { ascending: false }),
  ]);
  const signedIn = Boolean(userData.user);

  const rows: TrackRecordRow[] = (rawRows ?? []).map((r) => ({
    id: r.id,
    settledAt: r.settled_at,
    competition: r.competition,
    matchLabel: r.match_label,
    market: r.market,
    tier: r.tier,
    result: r.result as TrackRecordRow['result'],
    roiPct: r.roi_pct !== null ? Number(r.roi_pct) : null,
    clvPct: r.clv_pct !== null ? Number(r.clv_pct) : null,
    stakePct: Number(r.stake_pct),
  }));

  const summary = summarizeTrackRecord(rows);
  const series = buildCumulativeSeries(rows);

  const weekAgoDate = new Date();
  weekAgoDate.setTime(weekAgoDate.getTime() - 7 * 24 * 60 * 60 * 1000);
  const picksThisWeek = rows.filter((r) => new Date(r.settledAt).getTime() >= weekAgoDate.getTime()).length;

  const tickerItems: TickerItem[] = rows.slice(0, 14).map((r) => ({
    id: r.id,
    matchLabel: r.matchLabel,
    market: r.market,
    result: r.result,
    unitsPl: ((r.roiPct ?? 0) * r.stakePct) / 100,
    date: r.settledAt,
  }));

  const last5 = rows.slice(0, 5);

  return (
    <div className="bg-canvas text-ink">
      <HomeNav signedIn={signedIn} />
      <Hero picksThisWeek={picksThisWeek} signedIn={signedIn} />
      <MetricStrip
        hitRatePct={summary.hitRatePct}
        roiPct={summary.roiPct}
        settled={summary.totalPicks}
        bankrollUnits={summary.cumulativeUnits}
      />
      <Ticker items={tickerItems} />

      <HowItWorks />

      <section id="track-record" className="border-t border-hair bg-canvas px-6 py-24 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <Reveal>
            <p className="text-[11px] uppercase tracking-wide text-ink-muted">The track record</p>
            <h2 className="mt-3 font-serif text-[37px] leading-tight text-ink">
              Real picks. Real results. <span className="italic text-accent">No backtest.</span>
            </h2>
            <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-ink-secondary">
              Every pick is settled against the final score, and only picks from real scheduled or manual runs are counted. Nothing is
              added afterwards. Until matches have been played, this section says so by showing nothing.
            </p>
          </Reveal>

          <div className="mt-8 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
            <Reveal delay={0.05}>
              <TrackRecordChart points={series} />
            </Reveal>

            <Reveal delay={0.1}>
              <div className="grid grid-cols-2 gap-3">
                <StatBlock label="Total picks" value={String(summary.totalPicks)} />
                <StatBlock label="Hit rate" value={`${summary.hitRatePct.toFixed(1)}%`} />
                <StatBlock label="ROI" value={`${summary.roiPct >= 0 ? '+' : ''}${summary.roiPct.toFixed(1)}%`} />
                <StatBlock label="Profit (% of bankroll)" value={`${summary.cumulativeUnits >= 0 ? '+' : ''}${summary.cumulativeUnits.toFixed(1)}%`} />
              </div>
            </Reveal>
          </div>

          {last5.length > 0 ? (
            <Reveal delay={0.1} className="mt-8">
              <p className="mb-3 text-[11px] uppercase tracking-wide text-ink-muted">Last 5 settled</p>
              <div className="divide-y divide-hair overflow-hidden rounded-lg border border-hair">
                {last5.map((r) => {
                  const pl = ((r.roiPct ?? 0) * r.stakePct) / 100;
                  return (
                    <div key={r.id} className="flex items-center justify-between px-4 py-3 text-[13px]">
                      <span className="text-ink-secondary">
                        {r.matchLabel} · {r.market}
                      </span>
                      <span className="flex items-center gap-3">
                        <span className={r.result === 'win' ? 'text-accent' : r.result === 'loss' ? 'text-loss' : 'text-ink-muted'}>
                          {r.result === 'win' ? 'W' : r.result === 'loss' ? 'L' : r.result}
                        </span>
                        <span className={`tabular font-mono ${pl >= 0 ? 'text-accent' : 'text-loss'}`}>
                          {pl >= 0 ? '+' : ''}
                          {pl.toFixed(2)}u
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </Reveal>
          ) : null}
        </div>
      </section>

      <AboutBuild />
      <HomeFooter />
    </div>
  );
}

function HowItWorks() {
  const stages = [
    {
      number: '01',
      title: 'Read the slate',
      body: 'Every Tuesday and Friday APEX takes the fixtures for ten leagues. For the matches that matter most it reads the news: injuries, rotation, motivation, the manager. Each factor is scored from minus 3 to plus 3, with the evidence written beside it. A factor can move an expectation by 12% at most, so a good story never beats the statistics.',
    },
    {
      number: '02',
      title: 'Price every line',
      body: "Each match gets about 130 priced lines: result, handicaps, goals, corners, shots on target. Every probability comes from code, never from a language model. The bookmaker's odds are stripped of their margin and blended in. A line is a candidate only if its final probability sits above the break-even point of the price on offer.",
    },
    {
      number: '03',
      title: 'Show the working',
      body: "A model gives the ten best matches a verdict: BET or SKIP, three reasons, and the strongest case against. You see APEX's number, the bookmaker's number, the odds and the break-even side by side, on screen and in your inbox. Finished matches are settled against the real score, and the record on this page is built from those alone.",
    },
  ];

  return (
    <section id="how-it-works" className="border-t border-hair bg-elevated px-6 py-24 sm:px-8 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <p className="text-[11px] uppercase tracking-wide text-ink-muted">How it works</p>
          <h2 className="mt-3 max-w-2xl font-serif text-[37px] leading-tight text-ink">
            Code does the maths. <span className="italic text-accent">AI does the reading.</span>
          </h2>
        </Reveal>
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {stages.map((stage, i) => (
            <Reveal key={stage.number} delay={i * 0.08}>
              <div className="h-full rounded-lg border border-hair bg-canvas p-6 transition-colors duration-300 hover:border-neon-line">
                <span className="tabular font-mono text-[13px] text-neon">{stage.number}</span>
                <h3 className="mt-4 font-serif text-[24px] text-ink">{stage.title}</h3>
                <p className="mt-3 text-[15px] leading-relaxed text-ink-secondary">{stage.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function AboutBuild() {
  return (
    <section id="build" className="border-t border-hair bg-canvas px-6 py-24 sm:px-8 sm:py-20">
      <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-2">
        <Reveal>
          <p className="text-[11px] uppercase tracking-wide text-ink-muted">The problem</p>
          <p className="mt-4 font-serif text-[21px] italic leading-snug text-ink">
            A pick that is 90% likely to win at odds of 1.05 feels safe. It is not. The bookmaker priced that certainty in before you looked.
          </p>
          <p className="mt-5 text-[16px] leading-relaxed text-ink-secondary">
            APEX is built on one rule: a probability means nothing until it sits next to a price. So every line comes with three numbers: APEX&apos;s
            probability, the bookmaker&apos;s with the margin removed, and the break-even point at the odds offered. Where APEX cannot find a price, it
            says &quot;check odds&quot; and does not recommend the line.
          </p>
        </Reveal>

        <Reveal delay={0.08}>
          <p className="text-[11px] uppercase tracking-wide text-ink-muted">What it is made of</p>
          <ul className="mt-4 space-y-3 text-[15px] leading-relaxed text-ink-secondary">
            <li>Plain code for every probability: shrinkage, a Poisson score grid, negative binomials</li>
            <li>Claude Sonnet writes the verdict for the ten best matches. Gemini and Tavily read the news</li>
            <li>The engine runs on GitHub Actions, on a schedule or when you press the button</li>
            <li>Supabase Postgres with row-level security on every table</li>
            <li>Next.js 16 on Vercel. Results arrive by email through Resend</li>
            <li>The whole pipeline replays from saved responses, so tests never spend a paid call</li>
          </ul>
          <div className="mt-6 flex gap-5 text-[13px]">
            <a
              href="https://github.com/Rydny1/apex-ai-analysis"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center text-accent hover:text-neon"
            >
              Read the code
            </a>
            <Link href="/about" className="inline-flex min-h-[44px] items-center text-accent hover:text-neon">
              Read the write-up
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function HomeFooter() {
  return (
    <footer className="border-t border-hair bg-canvas px-6 py-12 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 sm:grid-cols-3">
          <div>
            <Reveal>
              <p className="text-[14px] font-medium tracking-[0.24em] text-ink">A P E X</p>
              <span className="neon-rule mt-3 block w-[60px]" aria-hidden="true" />
              <p className="mt-4 text-[13px] text-ink-muted">Pre-match football analysis, priced against the bookmaker.</p>
            </Reveal>
          </div>
          <nav className="flex flex-col gap-2 text-[13px] text-ink-secondary">
            <a href="#how-it-works" className="inline-flex min-h-[44px] items-center hover:text-ink">
              How it works
            </a>
            <a href="#track-record" className="inline-flex min-h-[44px] items-center hover:text-ink">
              Track record
            </a>
            <Link href="/about" className="inline-flex min-h-[44px] items-center hover:text-ink">
              About
            </Link>
          </nav>
          <div className="flex flex-col gap-2 text-[13px] text-ink-secondary">
            <a href="https://github.com/Rydny1/apex-ai-analysis" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center hover:text-ink">
              Source code on GitHub
            </a>
            <Link href="/login" className="inline-flex min-h-[44px] items-center hover:text-ink">
              Sign in
            </Link>
          </div>
        </div>
        <p className="mt-8 text-[11px] text-ink-muted">
          APEX is a personal project by Rydny, built in Riga in 2026. It publishes model estimates, not guarantees, and it is not financial advice.
        </p>
      </div>
    </footer>
  );
}

function StatBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-hair bg-elevated p-4">
      <div className="text-[11px] uppercase tracking-wide text-ink-muted">{label}</div>
      <div className="tabular font-mono mt-1 text-[22px] font-normal text-ink">{value}</div>
    </div>
  );
}
