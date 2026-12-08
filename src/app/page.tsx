import Link from 'next/link';
import { getAuthUser } from '@/lib/auth-user';
import { getPublicStats } from '@/lib/public-stats';
import { HomeNav } from '@/components/home/HomeNav';
import { Hero } from '@/components/home/Hero';
import { MetricStrip, type Metric } from '@/components/home/MetricStrip';
import { Ticker, type TickerItem } from '@/components/home/Ticker';
import { TrackRecordChart } from '@/components/TrackRecordChart';
import { Reveal } from '@/components/Reveal';

// The public homepage. Signed-in visitors are sent straight to the dashboard by the proxy (the
// "Home" link in the app adds ?site=1 to see this page). Numbers come from the cached v6 record.
export default async function HomePage() {
  const [user, { summary: s, picksThisWeek }] = await Promise.all([getAuthUser(), getPublicStats()]);
  const signedIn = Boolean(user);
  const [edge, t1, t2] = s.kinds;

  const metrics: Metric[] = [
    { label: 'T1 hit rate', value: t1.hitPct, decimals: 0, suffix: '%', note: t1.decided ? `${t1.wins} of ${t1.decided}` : 'none settled yet' },
    { label: 'T2 hit rate', value: t2.hitPct, decimals: 0, suffix: '%', note: t2.decided ? `${t2.wins} of ${t2.decided}` : 'none settled yet' },
    { label: 'EDGE test bets', value: edge.decided, decimals: 0, suffix: ' / 60', note: 'settled so far' },
    { label: 'EDGE profit, % of bankroll', value: edge.decided ? s.edgeProfitPct : null, decimals: 1, suffix: '%', signed: true, note: '1% a bet' },
  ];
  const tickerItems: TickerItem[] = s.recent.map((r) => ({
    id: r.key + r.runStartedAt,
    matchLabel: r.match ?? '',
    market: r.label ?? r.market,
    result: r.result as 'win' | 'loss',
    unitsPl: r.result === 'win' ? (r.odds ?? 1) - 1 : -1,
    date: r.kickoff ?? '',
  }));
  const series = s.curve.map((c) => ({ date: c.at, cumulativeUnits: Math.round(c.value * 100) / 100 }));
  const last5 = tickerItems.slice(0, 5);

  return (
    <div className="bg-canvas text-ink">
      <HomeNav signedIn={signedIn} />
      <Hero picksThisWeek={picksThisWeek} signedIn={signedIn} />
      <MetricStrip metrics={metrics} />
      <Ticker items={tickerItems} />

      <HowItWorks />

      <section id="track-record" className="border-t border-hair bg-canvas px-6 py-20 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <Reveal>
            <p className="text-[11px] uppercase tracking-wide text-ink-muted">The score so far</p>
            <h2 className="mt-3 font-serif text-[37px] leading-tight text-ink">
              Every pick is checked <span className="italic text-accent">against the real score.</span>
            </h2>
            <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-ink-secondary">
              After each match, APEX marks the pick as won or lost. Nothing is added afterwards and nothing is hidden. If no match has been played
              yet, you will see dashes instead of numbers.
            </p>
          </Reveal>

          <div className="mt-8 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
            <Reveal delay={0.05}>
              <p className="mb-2 text-[11px] uppercase tracking-wide text-ink-muted">EDGE test: profit in % of bankroll</p>
              <TrackRecordChart points={series} height={260} />
            </Reveal>
            <Reveal delay={0.1}>
              <div className="grid grid-cols-2 gap-3">
                <StatBlock label="Picks tracked" value={String(s.kinds.reduce((n, k) => n + k.picks, 0))} />
                <StatBlock label="Still open" value={String(s.kinds.reduce((n, k) => n + k.open, 0))} />
                <StatBlock label="T1 said" value={t1.saidPct === null ? '-' : `${t1.saidPct.toFixed(0)}%`} />
                <StatBlock label="T1 hit" value={t1.hitPct === null ? '-' : `${t1.hitPct.toFixed(0)}%`} />
              </div>
              <Link href={signedIn ? '/tracking' : '/login'} className="mt-4 inline-flex min-h-[44px] items-center text-[13px] text-accent hover:text-neon">
                {signedIn ? 'Open the full track record' : 'Sign in for the full track record'}
              </Link>
            </Reveal>
          </div>

          {last5.length > 0 ? (
            <Reveal delay={0.1} className="mt-8">
              <p className="mb-3 text-[11px] uppercase tracking-wide text-ink-muted">Last 5 settled</p>
              <div className="divide-y divide-hair overflow-hidden rounded-lg border border-hair">
                {last5.map((r) => (
                  <div key={r.id} className="flex items-center justify-between px-4 py-3 text-[13px]">
                    <span className="text-ink-secondary">
                      {r.matchLabel} · {r.market}
                    </span>
                    <span className={r.result === 'win' ? 'text-accent' : 'text-loss'}>{r.result === 'win' ? 'Won' : 'Lost'}</span>
                  </div>
                ))}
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
      title: 'Ask the shops',
      body: 'Twice a week APEX looks at the games coming up in nine leagues and asks lots of betting shops what they would pay for each result. A big payout means the shop thinks it is unlikely. A small payout means it thinks it is likely.',
    },
    {
      number: '02',
      title: 'Turn payouts into chances',
      body: 'Shops add a little extra for themselves. APEX takes that extra out, then takes the middle answer of all the shops. That gives one number, the chance. 80% means about 8 times out of 10. A pick at 80% or more is called T1, and one at 70 to 80% is called T2.',
    },
    {
      number: '03',
      title: 'Check the news, then tell you',
      body: 'A quick news check looks for hurt players, tired teams and trouble off the pitch. It never changes the number. It only adds a note with a link, so you can judge for yourself. Then the list comes to your email. Only one small test is staked (see EDGE below). Everything else is shown with no stake.',
    },
  ];

  return (
    <section id="how-it-works" className="border-t border-hair bg-elevated px-6 py-20 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <p className="text-[11px] uppercase tracking-wide text-ink-muted">How it works</p>
          <h2 className="mt-3 max-w-2xl font-serif text-[37px] leading-tight text-ink">
            How it works, <span className="italic text-accent">in three steps.</span>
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
    <section id="build" className="border-t border-hair bg-canvas px-6 py-20 sm:px-8">
      <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-2">
        <Reveal>
          <p className="text-[11px] uppercase tracking-wide text-ink-muted">Why a high chance is not enough</p>
          <p className="mt-4 font-serif text-[21px] italic leading-snug text-ink">
            You can win 9 games out of 10 and still lose money, if the shop pays almost nothing when you win.
          </p>
          <p className="mt-5 text-[16px] leading-relaxed text-ink-secondary">
            Say you put 1 coin on each of 10 games and the shop pays 0.05 extra on every win. Nine wins give you 0.45. The one loss takes 1. You end up 0.55 down.
            So APEX checks two things: how likely the pick is, and whether the payout covers the risk. The second one is called the break-even point.
          </p>
          <p className="mt-4 text-[16px] leading-relaxed text-ink-secondary">
            <span className="text-ink">EDGE</span> is the one real test. It only covers the three big Portuguese teams (Benfica, Porto and Sporting) when they are the favourite
            and the payout is 1.45 or less, with 1% of the bankroll on each. After 60 finished EDGE bets we read the numbers and decide to keep it, change it or stop.
            T1 and T2 picks get no stake. They are there so you can see the chance, the payout and the break-even, and so we can check that the percentages are honest.
          </p>
        </Reveal>

        <Reveal delay={0.08}>
          <p className="text-[11px] uppercase tracking-wide text-ink-muted">What it is made of (technical)</p>
          <ul className="mt-4 space-y-3 text-[15px] leading-relaxed text-ink-secondary">
            <li>Fair chance = median across bookmakers of the power de-vig of each complete market (1X2, over/under 2.5, Asian handicap)</li>
            <li>Rule A: the most likely line with a chance of 70% or more that pays at least 1.20. One pick per match. Whether the price covers the risk is shown on each card</li>
            <li>Claude writes the short read and the case against. Gemini and Tavily collect the news flags. No model ever writes a probability</li>
            <li>The engine runs on GitHub Actions, on a schedule or on demand. Supabase Postgres with row-level security on every table</li>
            <li>Next.js 16 on Vercel. Results arrive by email through Resend</li>
            <li>Picked with two backtests. The first (2022 to 2026) ended with one locked final season. The second (2016 to 2025) had its rules locked before the data was opened</li>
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
              <p className="mt-4 text-[13px] text-ink-muted">Football chances in plain numbers, checked against the real score.</p>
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
          APEX v6. A personal project by Rydny, built in Riga in 2026. The numbers are estimates, not guarantees, and nothing here is financial advice.
        </p>
        <p className="mt-2 text-[11px] text-ink-muted">
          &copy; 2026 Rydny. Fixtures from football-data.org, odds from The Odds API, news pages found with Tavily. Fonts: Inter, Fraunces and JetBrains Mono (SIL Open Font
          License). Icons: Tabler (MIT).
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
