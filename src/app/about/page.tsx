import Link from 'next/link';
import { Reveal } from '@/components/Reveal';
import { BackLink } from '@/components/BackLink';

// Voice: plain, specific, and true. The top half is written so a child could follow it; the
// "Under the hood" half is technical on purpose. Every statement describes something the code does.

const STEPS = [
  { n: '1', name: 'Ask many shops', text: 'APEX asks many betting shops how much they would pay for each outcome of each game. A big payout means "unlikely". A small payout means "likely".' },
  { n: '2', name: 'Take away the shop cut', text: 'Shops pay a bit less than fair, so they always win a little in the long run. APEX removes that cut and keeps the honest chance.' },
  { n: '3', name: 'Pick the middle answer', text: 'The shops do not agree exactly. APEX takes the middle answer of all of them. That is the chance you see: 80% means 8 times out of 10.' },
  { n: '4', name: 'Pick one line per game', text: 'From all the ways to bet on a game, APEX takes the most likely one that is 70% or more and that still pays enough to cover the risk. One pick per game, or none.' },
  { n: '5', name: 'Check the news', text: 'A short news check looks for hurt players, tired teams and trouble off the pitch. It writes a note with a link. It never changes the chance.' },
  { n: '6', name: 'Tell you, then check the score', text: 'You get the list on screen and by email. After the match, APEX marks each pick won or lost against the real score and keeps the count.' },
];

const STAGES = [
  { n: 'S1', name: 'Scan', text: 'Fixtures for nine leagues from football-data.org, for the next days or for today only.' },
  { n: 'S2', name: 'Odds', text: 'One call per league to the-odds-api. Team names are matched by alias and by similarity score. A fixture that fails to match is logged, never guessed.' },
  { n: 'S3', name: 'Consensus', text: 'Each bookmaker is used only when it prices a complete market (1X2, over/under 2.5, handicap). The power method removes its margin. The fair chance is the median across books. The price is the average odds across books. The best odds and the book that offers them are stored too.' },
  { n: 'S4', name: 'Tiers and picks', text: 'T1 is 80% or more. T2 is 70 to 80%. Rule A picks the most likely line that is at least 70% and pays at least 1.20. Draws, quarter-line handicaps and totals other than 2.5 are excluded.' },
  { n: 'S5', name: 'News flags', text: 'For matches that have a pick, Tavily finds pages and Gemini reads them into flags (injury, rotation, off-pitch trouble), each with a source link. A flag without a link is dropped.' },
  { n: 'S6', name: 'Read', text: 'Claude writes three short reasons and the strongest case against for the top picks. If it fails, a code-made note is used and labelled. The read never vetoes an EDGE stake.' },
  { n: 'S7', name: 'Save and email', text: 'Everything is saved, then emailed. A partial run still sends the email, with a line saying exactly what was missing.' },
];

export default function AboutPage() {
  return (
    <div className="min-h-full bg-canvas text-ink">
      <header className="border-b border-hair">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-5">
            <BackLink />
            <Link href="/" className="inline-flex min-h-[44px] items-center text-[14px] font-medium tracking-[0.24em] text-ink">
              A P E X
            </Link>
          </div>
          <Link href="/run" className="inline-flex min-h-[44px] items-center text-[13px] text-ink-muted hover:text-ink">
            Dashboard
          </Link>
        </div>
      </header>
      <div className="neon-rule" aria-hidden="true" />

      <main className="mx-auto max-w-2xl px-6 pb-16 pt-12">
        <Reveal>
          <h1 className="font-serif text-[37px] leading-tight text-ink">
            A pick that wins 9 times in 10 can still <span className="italic text-accent">lose you money</span>
          </h1>
        </Reveal>

        <Reveal delay={0.05}>
          <div className="mt-6 space-y-5 text-[17px] leading-relaxed text-ink-secondary">
            <p>
              Imagine a game where a team wins almost every time. A shop will still only pay you a tiny bit extra when it wins. Win 9 times, get a tiny bit
              extra 9 times. Lose once, and the whole coin is gone. You can end up with less than you started.
            </p>
            <p>
              APEX is a helper that looks at football games and does two things. It tells you how likely something is, in a plain number. And it checks if the
              payout is big enough to be worth the risk. If it is not, APEX says so and does not push you to bet.
            </p>
            <p>
              APEX does not know the future. It reads what many shops think and writes it as a clean number. Then it keeps score against the real result, so you can see
              if the numbers are honest.
            </p>
          </div>
        </Reveal>

        <Reveal delay={0.05}>
          <section className="mt-10">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">In six steps</p>
            <h2 className="mt-3 font-serif text-[28px] leading-snug text-ink">What APEX does on a run</h2>
            <ol className="mt-6 space-y-3">
              {STEPS.map((s) => (
                <li key={s.n} className="flex gap-4 rounded-lg border border-hair bg-elevated p-4">
                  <span className="tabular w-6 shrink-0 font-mono text-[13px] text-neon">{s.n}</span>
                  <div>
                    <div className="text-[14px] font-medium text-ink">{s.name}</div>
                    <p className="mt-1 text-[14px] leading-relaxed text-ink-secondary">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </Reveal>

        <Reveal delay={0.05}>
          <section className="mt-10">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">The words on the cards</p>
            <h2 className="mt-3 font-serif text-[28px] leading-snug text-ink">EDGE, T1 and T2</h2>
            <dl className="mt-4 space-y-4 text-[16px] leading-relaxed text-ink-secondary">
              <div>
                <dt className="text-ink">Chance</dt>
                <dd>How often the pick should win. 80% means 8 times out of 10.</dd>
              </div>
              <div>
                <dt className="text-ink">Break-even</dt>
                <dd>The chance you need just to not lose money at that payout. If the pick&apos;s chance is above it, the payout covers the risk. If it is below, it does not.</dd>
              </div>
              <div>
                <dt className="text-ink">T1 and T2</dt>
                <dd>T1 is a chance of 80% or more. T2 is 70 to 80%. They are very likely, but the payout is usually small. They are shown with &quot;no edge, no stake&quot;, and we track how often they really win.</dd>
              </div>
              <div>
                <dt className="text-ink">EDGE</dt>
                <dd>
                  Our one real test. Only the three big Portuguese teams (Benfica, Porto, Sporting) when they are the favourite and the payout is 1.45 or less. It gets 1% of the
                  bankroll per bet. After 60 finished EDGE bets we read the numbers and decide to keep it, change it or stop.
                </dd>
              </div>
              <div>
                <dt className="text-ink">Information only</dt>
                <dd>On a thin day, when almost nothing clears the bar, APEX still shows the best few lines. They carry this label and are not a signal.</dd>
              </div>
            </dl>
          </section>
        </Reveal>

        <Reveal delay={0.05}>
          <section className="mt-10">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">What it will not do</p>
            <h2 className="mt-3 font-serif text-[28px] leading-snug text-ink">What APEX can&apos;t do</h2>
            <ul className="mt-4 space-y-3 text-[16px] leading-relaxed text-ink-secondary">
              <li className="flex gap-3">
                <span className="text-accent" aria-hidden="true">+</span>
                <span>A pick at 80% still loses about 1 time in 5, so APEX can&apos;t promise wins. This is not financial advice.</span>
              </li>
              <li className="flex gap-3">
                <span className="text-accent" aria-hidden="true">+</span>
                <span>APEX isn&apos;t smarter than the shops. Both of our backtests found that their prices are already very good, so APEX doesn&apos;t claim a better guess than they have.</span>
              </li>
              <li className="flex gap-3">
                <span className="text-accent" aria-hidden="true">+</span>
                <span>When data is missing, the pick gets a label and the email says what was missing.</span>
              </li>
              <li className="flex gap-3">
                <span className="text-accent" aria-hidden="true">+</span>
                <span>Every pick is checked against the final score, and a lost pick stays lost.</span>
              </li>
            </ul>
          </section>
        </Reveal>

        <Reveal delay={0.05}>
          <section className="mt-12 border-t border-hair pt-10">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">Under the hood (technical)</p>
            <h2 className="mt-3 font-serif text-[28px] leading-snug text-ink">Who does what</h2>
            <p className="mt-4 text-[16px] leading-relaxed text-ink-secondary">
              Plain code works out every number, and it is tested. AI only reads the news and writes the short reasons. No AI model ever writes a probability, and every
              AI reply is checked against a schema before APEX uses it. There are seven stages:
            </p>
            <ol className="mt-6 space-y-3">
              {STAGES.map((s) => (
                <li key={s.n} className="flex gap-4 rounded-lg border border-hair bg-elevated p-4">
                  <span className="tabular w-8 shrink-0 font-mono text-[13px] text-neon">{s.n}</span>
                  <div>
                    <div className="text-[14px] font-medium text-ink">{s.name}</div>
                    <p className="mt-1 text-[14px] leading-relaxed text-ink-secondary">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-6 text-[16px] leading-relaxed text-ink-secondary">
              Break-even is 1 divided by the average odds, so at 1.50 it is 66.7%. We ran two backtests. The first used 2022 to 2026 and ended with one locked final season
              that was opened once; the as-built v5 model failed it and added nothing over the shops&apos; prices (docs/BACKTEST_REPORT.md). The second used 2016 to 2025 with its
              rules locked before the data was opened (docs/BACKTEST_2_REPORT.md). The EDGE rule came out of that work. It is still unproven live, which is why it is a test and
              why the cut-off is 60 settled bets.
            </p>
          </section>
        </Reveal>

        <Reveal delay={0.05}>
          <section className="mt-10">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">The build</p>
            <h2 className="mt-3 font-serif text-[28px] leading-snug text-ink">Where it runs</h2>
            <p className="mt-4 text-[16px] leading-relaxed text-ink-secondary">
              The engine is a Node script that GitHub Actions runs every Tuesday and Friday, and on demand from the dashboard. Results are stored in Supabase with
              row-level security on every table. The site is Next.js on Vercel, the email goes out through Resend, and a daily job settles finished matches from the
              final score. The whole pipeline can be replayed from saved responses, so tests never spend a paid call.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="https://github.com/Rydny1/apex-ai-analysis"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center rounded-lg border border-accent/50 bg-accent/10 px-5 text-[13px] font-medium text-accent transition-colors hover:border-neon/70 hover:text-neon"
              >
                Read the code
              </a>
              <Link
                href="/tracking"
                className="inline-flex min-h-[44px] items-center rounded-lg border border-hair px-5 text-[13px] text-ink-secondary transition-colors hover:border-neon-line hover:text-ink"
              >
                See the track record
              </Link>
            </div>
          </section>
        </Reveal>
      </main>
    </div>
  );
}
