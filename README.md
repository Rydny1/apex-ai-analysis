<div align="center">

# APEX

**How likely is it? APEX tells you, in plain numbers.**

Twice a week, APEX asks many bookmakers what they would pay for each outcome of each football match in nine leagues, removes their margin, takes the median, and shows the one most likely line per match with its odds and its break-even point. One small rule is staked (EDGE). Everything else is tracked, not staked.

[Live site](https://apex-ai-analysis.vercel.app) | [v6 spec](docs/APEX_V6_SPEC.md) | [Backtest 2 report](docs/BACKTEST_2_REPORT.md) | [Architecture](ARCHITECTURE.md)

</div>

A pick that is 90% likely to win at odds of 1.05 loses money: 9 wins pay 0.45, 1 loss costs 1. APEX is built on one rule. A chance means nothing until it sits next to a price.

> These are estimates, not guarantees and not financial advice.

## What v6 is, and why it is not v5

Backtest 1 showed that the v5 model (APEX's own Poisson and soft-factor probabilities, blended with the market) added nothing over the bookmaker prices, and the as-built v5 failed a locked final season. Backtest 2 (rules locked before the data was opened, hash in `backtest2/TAGS.md`) tested the plain market consensus instead. v6 is that result, built. The numbers are in [`docs/BACKTEST_2_REPORT.md`](docs/BACKTEST_2_REPORT.md) and the decisions in [`docs/V6_PROPOSAL.md`](docs/V6_PROPOSAL.md). No model ever writes a probability in v6.

## The pipeline

| Stage | Module | What it does | If it fails |
|---|---|---|---|
| S1 Scan | `engine/v6/run.ts`, `data/football-data.ts` | Fixtures for nine leagues for the window (Tuesday run: to Friday, Friday run: to Monday), or `--today` for matches kicking off before the end of today in Riga | A league with no fixtures is skipped |
| S2 Odds | `data/odds-api.ts` | One call per league (h2h, totals, spreads), all bookmakers in the `eu` region. Team names matched by alias then similarity (0.85, kickoff within 3 h) | An unmatched fixture is logged, never guessed |
| S3 Consensus | `engine/v6/consensus.ts`, `devig.ts` | Per book, only complete markets (1X2, over/under 2.5, Asian handicap). Power de-vig of each. **Fair chance = median across books.** Price = average odds across books. Best odds and the book are stored | Fewer than 5 books: label `few bookmakers` |
| S4 Tiers and pick | `engine/v6/picks.ts` | T1 = chance 80% or more, T2 = 70 to 80%. **Rule A**: the most likely line with chance at least 70% that pays at least 1.20 (the old "price must beat break-even" test was dropped on 2026-12-08: it almost never held, so runs gave 0 picks). No draws, quarter-line handicaps or other totals. One pick per match | No qualifying line: no pick. If fewer than 5 picks in a run, the top lines are shown as `information only` |
| S5 EDGE | `engine/v6/picks.ts` | Primeira Liga, a big 3 side (Benfica, Porto, Sporting CP) as the 1X2 favourite at average odds 1.45 or lower. Staked at 1% of bankroll | Not staked unless all conditions hold |
| S6 News flags | `engine/v6/news.ts` | For matches with a pick (EDGE first), Tavily finds pages and Gemini reads them into flags: injury, rotation, off-pitch trouble, each with a source link. Flags without a link are dropped. Saved for the January Lab. **A flag never changes a number** | No flags, label `no news check` |
| S7 Read | `engine/v6/read.ts` | Claude writes three reasons and the strongest case against for the top 10 picks. Zod-validated, one retry, then a code-made note. **It never vetoes an EDGE stake** (keeps the 60-bet test clean) | Fallback note, labelled |
| S8 Save and email | `engine/v6/run.ts`, `email.ts` | Everything saved, then emailed. A failure still sends an email naming the stage | Partial runs still email |

Settlement (`scripts/settle.ts`, daily) marks each pick won, lost, pushed or void against the final score using `settle-goals.ts` (a pure function with a hand-checked test per market).

## The EDGE test

EDGE is the only staked rule: 1% of bankroll per bet. After 60 settled EDGE bets the report judges it: keep, change or stop. T1 and T2 are shown with odds, chance and break-even, labelled "no edge, no stake", and tracked so the hit rate can be compared with the chance shown. The Lab (a January review of saved news flags and results) may propose new rules; nothing is added without a locked test.

## The app

Next.js 16 (App Router), React 19, Tailwind 4, Recharts. Pick cards are short (match, pick, chance, odds) with the detail behind a native `<details>` arrow: break-even bar, average and best odds, reasons, case against, news flags with sources.

| Route | Access | Content |
|---|---|---|
| `/` | public (signed-in visitors go to `/run`; add `?site=1` to see it) | Plain-language landing page with the live record |
| `/about` | public | How it works, plain first, technical below |
| `/run` | signed in | Admin: latest picks first, EDGE progress, T1 and T2 hit rates, Run now, bankroll. Guest: the demo run |
| `/results/[runId]` | admin | Picks by kind (EDGE, T1 and T2, information only) and every match |
| `/results/[runId]/match/[matchId]` | admin | All lines for one match |
| `/history` | admin | Past runs |
| `/tracking` | signed in | EDGE progress and profit, hit rate against stated chance per group, per market, latest settled picks |

Speed: Vercel functions run in Frankfurt (`vercel.json`) next to the Supabase database; the sign-in token is checked locally with `getClaims`; the record is cached for 2 minutes (`public-stats.ts`). Phones update themselves: `UpdateWatcher` compares the build id with `/api/version` when the tab returns to the front and reloads once if a new version is live.

## Data and security

Supabase Postgres. RLS is on every table. Browser roles hold no write privilege; all writes use the service role, imported only in server code and the runner. Admin pages call `requireAdmin()`. Test and fixture runs are flagged `is_test` and never count in the record; a local run counts only with `APEX_REAL_RUN=1`. Headers include CSP with `frame-ancestors 'none'`.

| Table | Purpose |
|---|---|
| `runs` | One row per run: status, progress, counts, cost, `engine` (`v5` or `v6`), `summary`, `is_test` |
| `matches` | One row per fixture per run. For v6, `research` holds `{engine, bookmakers, news}` (the news flags) |
| `lines` | Every priced line. `is_pick` marks the pick, `is_edge` the staked ones; `reasons` holds the read, kind, risk, best odds. `result` is the settled outcome |
| `manual_runs` | The Run-now queue (2 per rolling 7 days) |
| `global_track_record` | Settled staked bets, linked by a unique `line_id` |
| `profiles`, `demo_*`, `api_cache`, `api_usage`, `odds_snapshots` | Roles, the guest demo, infrastructure |

Migrations applied through the Supabase MCP are recorded in `supabase/migrations/`.

## Automation

| Workflow | Trigger | Job |
|---|---|---|
| `apex-run.yml` | Tue and Fri 06:00 UTC, or dispatch (input `today=true` for today's matches only) | `npx tsx scripts/run-apex.ts`; a failure step runs `scripts/close-run.ts` |
| `settle.yml` | Daily 04:30 UTC | `npx tsx scripts/settle.ts` |
| `manual-queue.yml` | Every 5 minutes | Claims the oldest queued Run-now request and starts `apex-run.yml` |

```powershell
npx tsx scripts/run-apex.ts --fixtures          # replay saved responses: free, saves nothing
npx tsx scripts/run-apex.ts --fixtures --save   # replay and save as a test run
$env:APEX_REAL_RUN = '1'; npx tsx scripts/run-apex.ts --today --trigger=manual   # one real run, counted
```

Flags: `--today`, `--days=N`, `--limit=N`, `--league=PPL,PL`, `--no-news`, `--no-ai`, `--no-save`, `--no-email`, `--dry`.

## Cost guards

| Item | Cap per run |
|---|---|
| Claude calls | 12 |
| Gemini calls | 40 |
| Tavily credits | 60 |
| Hard stop on AI spend | $1.00 |
| Odds credits | 3 per league call (3 markets, 1 region) |

Real usage is stored in `runs.summary.usage`.

## Environment

All access goes through `src/lib/config.ts`, which trims every value.

| Variable | Used by |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | app and runner |
| `SUPABASE_SERVICE_KEY` | server routes and runner only |
| `ADMIN_EMAIL` | decides the admin role |
| `FOOTBALL_DATA_ORG_KEY`, `ODDS_API_KEY` | runner |
| `ANTHROPIC_API_KEY` (`ANTHROPIC_MODEL` optional), `GEMINI_API_KEY`, `TAVILY_API_KEY` | runner |
| `RESEND_API_KEY`, `APEX_EMAIL_TO` | email |
| `GITHUB_DISPATCH_TOKEN`, `GITHUB_REPO` | optional instant Run-now |
| `APEX_REAL_RUN` | local only: marks a local run as real |

## Tests

`npm test` (vitest): the maths with hand-checked numbers (power de-vig, consensus, tiers, Rule A, EDGE, v6 stats, settlement per market), plus a full-pipeline replay of v6 on saved responses in `tests/fixtures/`. No test makes a paid call.

## Design system

Dark green and white. Colours are tokens in `src/app/globals.css`; components never hardcode a hex. `--accent` is the normal green (wins, links, progress), `--neon` a quiet garnish, amber and red only for warnings and losses. Inter, Fraunces, JetBrains Mono for numbers. 8px radius.

## Honest limits

- The market is hard to beat. Backtest 1 found no gain from a model over the prices; EDGE is unproven live until 60 bets settle.
- Corners and shots are not part of v6 (the score cannot settle them).
- Settlement uses the full-time score, which differs from 90 minutes in knockout matches.
- `persist()` is not one transaction; a crash mid-save can leave partial rows.

## Layout

```
.github/workflows/      apex-run, settle, manual-queue
backtest/, backtest2/   the two backtests, locked pre-registrations and results
docs/                   specs, reports, reviews
scripts/                run-apex, settle, close-run, claim-manual-run
supabase/migrations/    SQL applied to the live project
src/app/                routes
src/components/         UI (BetCard, PickSections, KindTiles, StatTile, ...)
src/lib/engine/v6/      the v6 engine (consensus, picks, news, read, run, email, report)
src/lib/                v6-stats, public-stats, run-data, auth-user, config, format
tests/fixtures/         saved responses for --fixtures
```

The v5 engine is in the git history before commit `7da50b3`.
