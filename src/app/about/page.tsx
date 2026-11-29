import Link from 'next/link';
import { Reveal } from '@/components/Reveal';
import { BackLink } from '@/components/BackLink';

// Voice: plain, specific, and true. Facts and numbers instead of adjectives; a headline that
// carries the news; short paragraphs. Every statement here describes something the code does.

const STAGES = [
  { n: 'S1', name: 'Scan', text: 'Fixtures for ten leagues from football-data.org. A Tuesday run covers Tuesday to Friday. A Friday run covers Friday to Monday.' },
  { n: 'S2', name: 'Odds', text: "One call per league to the-odds-api. Team names are matched by alias and by similarity score. A fixture that fails to match is logged, never guessed." },
  { n: 'S3', name: 'Research', text: 'For the top 15 matches, Tavily finds the pages and Gemini reads them into raw match numbers and soft-factor scores. Code cleans the rows. If research fails, the match runs on API data and is labelled "no research".' },
  { n: 'S4', name: 'Models', text: "Each team's rate is pulled toward the league mean so a small sample cannot fool us. Goals come from a Poisson score grid. Corners, shots on target, cards and fouls come from negative binomials." },
  { n: 'S5', name: 'Verdict', text: 'Claude reads the top three lines and the evidence for the ten best matches. It answers BET or SKIP, gives three reasons and the strongest case against. The rest get a rule-made verdict, labelled as such.' },
  { n: 'S6', name: 'Ladder', text: "About 170 lines per match, each blended with the bookmaker's odds and tiered. The best line is the highest probability that has a real price." },
  { n: 'S7', name: 'Output', text: 'Everything is saved, then emailed. A partial run still sends the email, with a line saying exactly what was missing.' },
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
          <Link href="/login" className="inline-flex min-h-[44px] items-center text-[13px] text-ink-muted hover:text-ink">
            Sign in
          </Link>
        </div>
      </header>
      <div className="neon-rule" aria-hidden="true" />

      <main className="mx-auto max-w-2xl px-6 pb-16 pt-12">
        <Reveal>
          <h1 className="font-serif text-[37px] leading-tight text-ink">
            Why a 90% pick can still <span className="italic text-accent">lose you money</span>
          </h1>
        </Reveal>

        <Reveal delay={0.05}>
          <div className="mt-6 space-y-5 text-[16px] leading-relaxed text-ink-secondary">
            <p>
              Most betting tips sell certainty. A team is 90% likely to win, the odds are 1.05, and it feels like free money. It is not. At 1.05 you must win
              95 times in 100 just to break even. The bookmaker priced the certainty in before you saw the match.
            </p>
            <p>
              I built APEX around one rule: a probability means nothing until it sits next to a price. So every line it shows carries three numbers. APEX&apos;s
              probability. The bookmaker&apos;s probability, with the bookmaker&apos;s margin taken out. And the break-even point at the odds on offer. When the
              first beats the third by enough, the line is worth a look. When it does not, APEX says SKIP and tells you why.
            </p>
          </div>
        </Reveal>

        <Reveal delay={0.05}>
          <section className="mt-8">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">How a run works</p>
            <h2 className="mt-3 font-serif text-[28px] leading-snug text-ink">Code does the maths. AI does the reading.</h2>
            <p className="mt-4 text-[16px] leading-relaxed text-ink-secondary">
              No language model ever produces a probability. Tested code computes every number. The models read the news and judge what numbers cannot see,
              and every reply is checked against a schema before it is used. Seven stages, in order:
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
          </section>
        </Reveal>

        <Reveal delay={0.05}>
          <section className="mt-8">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">The numbers</p>
            <h2 className="mt-3 font-serif text-[28px] leading-snug text-ink">Blend, tier, break-even</h2>
            <div className="mt-4 space-y-5 text-[16px] leading-relaxed text-ink-secondary">
              <p>
                Where a bookmaker price exists, the final probability is{' '}
                <code className="rounded bg-inset px-1.5 py-0.5 font-mono text-[14px] text-ink">0.6 x APEX + 0.4 x bookmaker</code>. The bookmaker figure is the
                median, across books, of each book&apos;s probability with the margin removed. A line with no price keeps APEX&apos;s number and is marked
                &quot;check odds&quot;. APEX will not recommend it.
              </p>
              <p>
                <span className="text-neon">T1</span> means a final probability of 80% or more. T2 is 60 to 80%. Below 60% a line is tracked but never shown as a
                pick. Break-even is 1 divided by the odds. At 1.50 it is 66.7%: win more often than that and the price pays.
              </p>
              <p>
                The soft factors (motivation, injuries, morale, the manager, fatigue, tactics) can move a team&apos;s expected output by 12% at most. A good story
                never overrides the statistics.
              </p>
            </div>
          </section>
        </Reveal>

        <Reveal delay={0.05}>
          <section className="mt-8">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">What it will not do</p>
            <h2 className="mt-3 font-serif text-[28px] leading-snug text-ink">The limits, stated plainly</h2>
            <ul className="mt-4 space-y-3 text-[16px] leading-relaxed text-ink-secondary">
              <li className="flex gap-3">
                <span className="text-accent" aria-hidden="true">
                  +
                </span>
                <span>It does not promise wins. These are model estimates, not guarantees and not financial advice. A line at 80% still loses one time in five.</span>
              </li>
              <li className="flex gap-3">
                <span className="text-accent" aria-hidden="true">
                  +
                </span>
                <span>It does not hide gaps. When data is missing, the pick carries a label such as &quot;no research&quot; or &quot;no odds&quot;, and the email says what was missing.</span>
              </li>
              <li className="flex gap-3">
                <span className="text-accent" aria-hidden="true">
                  +
                </span>
                <span>It does not flatter itself. The public record counts only real scheduled or manual runs, settled against the final score. So far only goals markets can be settled. Corners, shots, cards and fouls are priced but not yet scored.</span>
              </li>
            </ul>
          </section>
        </Reveal>

        <Reveal delay={0.05}>
          <section className="mt-8">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">The build</p>
            <h2 className="mt-3 font-serif text-[28px] leading-snug text-ink">Where it runs</h2>
            <p className="mt-4 text-[16px] leading-relaxed text-ink-secondary">
              The engine is a Node script that GitHub Actions runs every Tuesday and Friday, and on demand from the Run page. Results are stored in Supabase with
              row-level security on every table. The site is Next.js on Vercel, the email goes out through Resend, and a daily job settles finished matches from
              the final score. The whole pipeline can be replayed from saved responses, so the tests never spend a paid call.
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
