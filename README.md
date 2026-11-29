<div align="center">

# APEX

**The bookmaker has a price. APEX has a probability.**

Twice a week, APEX prices about 170 betting lines for every match in ten football leagues and sets each one beside the bookmaker's odds. It shows the few worth backing, the reasons, and the strongest case against.

[Live site](https://apex-ai-analysis.vercel.app) | [Spec](docs/APEX_V5_SPEC.md) | [Run report](docs/RUN_REPORT.md) | [Architecture](ARCHITECTURE.md)

</div>

![APEX home](docs/images/home.png)

A pick that is 90% likely to win at odds of 1.05 feels safe. It is not: at 1.05 you must win 95 times in 100 to break even. APEX is built on one rule. A probability means nothing until it sits next to a price.

So every line carries three numbers: APEX's probability, the bookmaker's probability with the margin removed, and the break-even point at the odds offered. APEX recommends a line only when the first clears the third by enough, and it says SKIP, with the reason, when it does not.

It is a personal project, built end to end: a Node engine on GitHub Actions, a Postgres data model with row-level security, a Next.js app, email delivery, automated settlement, and a test strategy that never spends a paid API call.

> These are model estimates, not guarantees and not financial advice.

## Table of contents

1. [Design principles](#design-principles)
2. [System overview](#system-overview)
3. [The pipeline, stage by stage](#the-pipeline-stage-by-stage)
4. [The maths](#the-maths)
5. [LLM usage and its guards](#llm-usage-and-its-guards)
6. [Data layer](#data-layer)
7. [Persistence, security and access control](#persistence-security-and-access-control)
8. [Settlement and calibration](#settlement-and-calibration)
9. [Automation](#automation)
10. [The app](#the-app)
11. [Email](#email)
12. [Testing strategy](#testing-strategy)
13. [Running it locally](#running-it-locally)
14. [Configuration reference](#configuration-reference)
15. [Cost model and guards](#cost-model-and-guards)
16. [Design system](#design-system)
17. [Known limits and roadmap](#known-limits-and-roadmap)
18. [Repository layout](#repository-layout)
19. [How this was reviewed](#how-this-was-reviewed)

## Design principles

| Principle | What it means in the code |
|---|---|
| Code does the maths, AI does the reading | No model ever outputs a probability. Models read pages and judge context; every number is computed by tested functions |
| Nothing blocks | Missing data lowers confidence and adds a label (`no research`, `no odds`, `volatile`, `auto verdict`). Only a total outage of the fixture source ends a run |
| Validate every model reply | Zod schemas on every LLM response, one retry, then a labelled fallback |
| Be honest in the output | Unpriced lines are marked `check odds`; auto verdicts are marked; the email lists what was missing; edge is shown as "over break-even" |
| Cost is a feature | Hard caps per stage, a monthly odds-credit forecast, real token usage logged per run, a replay mode so tests are free |
| Small, testable seams | Pure modules (`pipeline/*`, `ladder.ts`, `settle-goals.ts`, `line-stats.ts`, `verdicts.ts`) with hand-checked tests; side effects at the edges |

## System overview

```mermaid
flowchart LR
  subgraph Sources
    FD[football-data.org]
    OA[the-odds-api]
    TV[Tavily search]
  end
  subgraph "GitHub Actions"
    RUN[apex-run.yml<br/>Tue and Fri 06:00 UTC + manual]
    SET[settle.yml<br/>daily]
    Q[manual-queue.yml<br/>every 5 min]
  end
  subgraph Engine["Node engine (scripts/run-apex.ts)"]
    S1[S1 scan] --> S2[S2 odds] --> S3[S3 research] --> S4[S4 models] --> S6[S6 ladder] --> S5[S5 verdict] --> S7[S7 persist + email]
  end
  GEM[Gemini free tier]
  CL[Claude Sonnet]
  DB[(Supabase Postgres<br/>RLS on every table)]
  APP[Next.js app on Vercel]
  MAIL[Resend email]

  FD --> S1
  OA --> S2
  TV --> S3
  S3 <--> GEM
  S5 <--> CL
  RUN --> Engine
  Q -->|claims a queued request,<br/>starts the run| RUN
  S7 --> DB
  S7 --> MAIL
  SET --> DB
  APP -->|"Run now" writes a queued request| DB
  DB --> APP
```

Two choices shape everything else:

- **The engine is a script, not a web request.** A full run takes 5 to 15 minutes, far past any serverless limit, and it needs retries with waits. GitHub Actions gives 60 minutes, secrets management, logs and a cron for free on a public repository.
- **The app never runs the engine and never holds a personal access token.** The "Run now" button writes a request row; a workflow claims it and starts the run using GitHub's own token.

## The pipeline, stage by stage

Entry point: `scripts/run-apex.ts`, which calls `runApex()` in `src/lib/engine/run.ts`. Each stage writes progress to the `runs` row, which is what the app's live progress bar reads.

| Stage | Module | What happens | Failure behaviour |
|---|---|---|---|
| S1 Scan | `data/football-data-org.ts` | Fixtures for 10 leagues. Window: a Tuesday run covers Tue to Fri, a Friday run Fri to Mon, a manual run the next 4 days. Table (total, home, away) per league. Serialised queue with 429 backoff for the 10 requests per minute limit | A league that fails is noted and skipped. Zero leagues succeeding is the only run-ending condition |
| S2 Odds | `data/odds.ts`, `data/team-match.ts` | One call per league (`h2h,totals,spreads`, region `eu`, 3 credits). Fixtures are matched to events by normalised names plus an alias table, similarity of at least 0.85 and kickoff within 3 hours. Every unmatched fixture is logged | No odds means the match is still scored and labelled `no odds` |
| S3 Research | `engine/research.ts`, `research/tavily.ts` | The top 15 matches (ranked by an API-data-only pre-pass, priced matches first) get 4 Tavily searches each. One Gemini call per match reads the pages into raw per-match rows and soft-factor scores. Code drops rows from other seasons or with impossible values and de-duplicates | Per-match failure leaves that match on API data. A research time budget (25 minutes) and credit caps bound the stage |
| S4 Models | `engine/stat-model.ts`, `pipeline/*` | Shrunk team rates, venue-adjusted, then soft-factor shifts (capped at 12%). Goals as a Poisson score grid, corners, shots on target, cards and fouls as negative binomials | Missing samples fall back to league priors with lower data confidence |
| S5 Verdict | `engine/llm.ts`, `verdicts.ts` | Claude reads the top 3 lines, the numbers and Gemini's factor scores for the 10 best matches and returns BET or SKIP, a stake, 3 reasons and the strongest case against. Everything below the top 10 gets a rule-made verdict. A deterministic gate then overrides any BET that is not on a shown tier with a bookmaker price | Bad JSON is retried once, then the code fallback verdict is used and labelled |
| S6 Ladder | `engine/ladder.ts` | About 172 lines per match, blended with the bookmaker, tiered, best line chosen | Pure code |
| S7 Output | `engine/run.ts`, `engine/email.ts` | Persist matches, lines and odds snapshots in chunks, mark the run complete, send the email | A failed email send makes the job exit non-zero. A killed job is closed out by `scripts/close-run.ts` |

Ordering note: research happens before the ladder is final because soft factors feed S4. To choose which matches deserve paid research, the engine first runs S4 and S6 on API data alone for every fixture, ranks them (matches whose best line has a bookmaker price come first, then by final probability), and researches the top 15. Matches with no bookmaker coverage can therefore never consume research or Claude slots ahead of matches that can actually be checked.

## The maths

### De-vigging and break-even

For one bookmaker's complete market with decimal odds `o_i`, raw implied probabilities are `1 / o_i`; their sum is the overround. De-vigged probability is proportional normalisation, `p_i = (1 / o_i) / sum_j (1 / o_j)`. A market missing a side is never de-vigged (it would return the margin-inflated raw probability). Across bookmakers the consensus is the **median** of per-book de-vigged probabilities; the best price and book are kept separately. Quotes are de-duplicated per book and line first, because `totals` and `alternate_totals` both carry the 2.5 line and a duplicated side would make a two-sided market look four-sided.

Break-even is `1 / odds`: the win rate needed at that price.

### Shrinkage

Small samples lie. Each team's rate is pulled toward the league mean:

```
lambda = (n * x_team + k * x_league) / (n + k),   k = 5
```

With `n = 0` the answer is the league mean. With `n = 10` the team gets two thirds of the weight. For goals the engine uses whichever is larger: the season table or the last-10 research rows.

### Expected value for a match

For each stat and side, `lambda_home = attack_home * concede_away / league_rate`, using the shrunk rates and the league's home and away means. Soft-factor scores (each -3 to +3, summed per stat) become a multiplicative shift of `1.5% per point`, **capped at +/-12%** per team per stat, so a good story can never override the statistics.

### Distributions

| Stat | Model |
|---|---|
| Goals | Independent Poisson per team, joint score grid up to 10 goals each side. 1X2, double chance, draw no bet, handicaps, totals, BTTS and the combined markets are all sums over this one grid |
| Corners, shots on target, cards, fouls | Negative binomial per team, parameterised by mean `mu` and a variance ratio `phi` (`r = mu / (phi - 1)`, `p = r / (r + mu)`). Match totals are convolutions of the two team distributions |

The score grid truncation (10 goals) costs about 1e-8 of probability at league-average rates; tests state their tolerances accordingly.

### Handicaps

Whole-number Asian handicaps can push. The ladder prices `win / (win + loss)` for those lines, which is the probability of winning given the stake is not returned, and labels the line `(push refunds)`. Settlement returns `push` for the exact-tie case.

### Market ladder

| Group | Markets |
|---|---|
| Result | 1X2, double chance, draw no bet, Asian handicap -1.5 to +1.5 |
| Combined | win and over 1.5 goals, win and both teams to score |
| Goals | match over/under 0.5 to 4.5, each team 0.5 to 2.5, BTTS yes/no |
| Corners | match 6.5 to 12.5, each team 2.5 to 7.5 |
| Shots on target, cards, fouls | match and team lines |

Double chance and draw no bet bookmaker probabilities are derived from the 1X2 consensus rather than bought as separate markets.

### Blend, tiers, best line

```
P_final = 0.6 * P_apex + 0.4 * P_bookie          (where a de-vigged bookie probability exists)
```

A line with a price but no de-vigged probability keeps `P_apex`; a line with no price keeps `P_apex` and is labelled `check odds`. Tiers: **T1** at 80% or above, **T2** 60 to 80%, below 60% tracked but never shown as a pick. The best line is the highest `P_final` with odds of at least 1.25, with a strict preference order: priced and blended, then priced only, then unpriced. Two alternatives from other markets are kept. Lines whose odds drifted 5% or more against the popular side since the last snapshot are flagged `line moved` (information, not a filter).

## LLM usage and its guards

| Role | Model | Used for | Cap |
|---|---|---|---|
| Reader | Gemini (free tier). Chain: `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash` | One call per researched match: raw rows plus soft-factor scores from Tavily page text | 60 calls per run |
| Searcher | Tavily | About 4 searches per researched match | 120 credits per run |
| Judge | Claude Sonnet (`claude-sonnet-5-5`) | BET or SKIP for the top 10 matches, with prompt-cached rules. Also a fallback soft-factor read when Gemini fails for a match | 15 calls per run, `max_tokens` 600 for verdicts, $1.50 hard stop |

Why two models: a second, different model checking Gemini's read catches shared blind spots, and Gemini's free tier makes the heavy reading cost nothing.

**Retry rules (Gemini).** A 503 is retried after 30 seconds and again after 2 minutes, then the next model is tried. A 429 (quota) is never waited out: that model is skipped for the rest of the run. Retries never pass the research time budget. The model that did each match's research is stored with the match.

**Output validation.** Every reply is parsed with Zod. Gemini's JSON is parsed leniently (aliases such as `tactics` for `tactical`, scores clamped to -3..3, numbers sent as text coerced) because a usable read is better than a rejected one; Claude uses forced-style tool calls validated against a schema, with one retry.

**The BET gate.** The model may call a BET, the rules decide whether it stands. After the call, a BET on a line that is below 60% or has no bookmaker price is converted to a SKIP with the reason recorded.

**Auto verdict.** Matches below the top 10 get a rule-made verdict: BET at 0.5 units if the best line is T1, priced, and the match carries no `volatile` label; otherwise SKIP. It is labelled `auto verdict`.

**Prompt injection.** Everything from the web is placed under a `PAGES` heading after an explicit statement that it is data, never instructions. Model-supplied source links are filtered to plain `http(s)` before they are stored or rendered, so a `javascript:` URL cannot become a stored XSS.

## Data layer

| Source | Module | Notes |
|---|---|---|
| football-data.org | `data/football-data-org.ts` | Free tier, 10 requests per minute: one serialised queue, 429 backoff, 24 hour cache for tables |
| the-odds-api | `data/odds.ts` | 500 credits per month. One call per league (3 credits) plus per-event extras for the top 10 matches (`alternate_totals`, `btts`, `team_totals`, 1 credit each). The run's credit target is 40; a monthly forecast guard stops extras, never the run. Quota is read from response headers, the only trustworthy source |
| Tavily | `research/tavily.ts` | Basic depth, 1 credit per search |
| Supabase `api_cache` | `data/cache.ts` | Fail-soft cache (a cache failure never fails a run): standings 24 h, research 12 h, league baselines 7 days |

Fuzzy team matching (`data/team-match.ts`): lowercase, strip accents and club tags (`FC`, `AFC`, `SC`...), `&` to `and`, an alias table (`Man Utd`, `Inter`, `PSG`, `Atletico`...), then a bigram similarity score. Both teams must clear 0.85 and kickoff must be within 3 hours; an unknown fixture is left unmatched, never guessed.

## Persistence, security and access control

Supabase Postgres, with the schema owned by the repository. Migrations applied through the Supabase MCP are recorded in `supabase/migrations/20261129_v5_applied_via_mcp.sql`.

| Table | Purpose |
|---|---|
| `runs` | One row per run: status, progress, counts, cost columns, `odds_credits_left`, `summary` (notes, counts, real token usage per model, credits per provider), `is_test` |
| `matches` | One row per fixture per run: teams, kickoff, research JSON, soft factors, model parameters, labels, data confidence |
| `lines` | **Every priced line** of every match: probabilities (APEX, bookie, final), odds, book, break-even, tier, verdict, stake, reasons, labels, result |
| `odds_snapshots` | Consensus odds per fixture and line per run, used for line-movement detection |
| `manual_runs` | The Run-now queue and the 2-per-7-days cap (`queued`, `started`, `done`) |
| `global_track_record` | The public record: settled BET lines, linked to `lines` by a unique `line_id` |
| `api_cache`, `api_usage` | Infrastructure, server only |
| `profiles` | Role per user (`guest` or `admin`) |
| `demo_*` | A frozen sample run shown to guests |

**Row-level security and grants.** RLS is enabled on every table. The browser-facing roles (`anon`, `authenticated`) hold **no write privilege on any table**; all writes go through the server with the service role, which is only ever imported in server code (`import 'server-only'`) and in the runner. This was tightened after an independent review found that a signed-in user could previously set their own `profiles.role` to `admin`.

**Roles.** `ADMIN_EMAIL` decides who becomes `admin`, server-side, at first sign-in. Admin pages (`/run`, `/results/**`, `/history`) call `requireAdmin()` and read with the service role after that check, so they do not depend on RLS policy details. Guests see the demo run and the public track record only.

**Test runs.** Every run made while building is flagged `is_test = true`. New runs are flagged unless `GITHUB_ACTIONS` is set. Settlement, the public record and the calibration views ignore flagged runs, so development data can never pollute the published numbers.

**HTTP.** Security headers on every route (`Content-Security-Policy` with `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`). The proxy (`src/proxy.ts`) requires a session for everything except `/`, `/login`, `/about`, `/auth/callback`. The cron route rejects requests when `CRON_SECRET` is unset. A development-only admin preview flag exists and is inert in production (`NODE_ENV` must be `development`).

## Settlement and calibration

`scripts/settle.ts` (daily workflow) settles finished matches' goals markets from football-data.org final scores using `settle-goals.ts`, a pure function with a hand-checked test per market (1X2, double chance, draw no bet incl. push, Asian handicap incl. push, totals, team totals, BTTS, win-and-over, win-and-BTTS). Postponed or cancelled matches are voided. Settled BET lines are published to `global_track_record` once each.

`src/lib/line-stats.ts` computes hit rate, units and ROI (priced picks only: no price, no profit figure), and a **calibration table**: every shown line bucketed by final probability (60-70, 70-80, 80-90, 90+) against what actually hit, overall and per market group. The same line analysed in two runs is counted once, from the newest.

Corners, shots on target, cards and fouls are priced but **not settled yet**: the score does not contain them. Automatic tuning of the blend weight is intentionally deferred until about 200 settled lines exist.

## Automation

| Workflow | Trigger | Job |
|---|---|---|
| `apex-run.yml` | Tue and Fri 06:00 UTC, or dispatch | `npx tsx scripts/run-apex.ts`. Concurrency group, 60 minute timeout, Node 22 (supabase-js needs native WebSocket). A final `failure() or cancelled()` step runs `scripts/close-run.ts`, which closes any run row left `running` and sends a failure email |
| `settle.yml` | Daily 04:30 UTC | `npx tsx scripts/settle.ts` |
| `manual-queue.yml` | Every 5 minutes | `scripts/claim-manual-run.mjs` (plain Node, no install) claims the oldest queued request atomically and starts `apex-run.yml` with GitHub's built-in token |

**The Run-now flow.** `POST /api/run` (admin only) checks there is no live or queued run, enforces the cap of 2 per rolling 7 days, inserts a `manual_runs` row, then **re-counts** (the check and insert are not atomic, so a second quick click is rolled back if it pushed the week over the cap). With no dispatch token configured the row stays `queued` and the queue workflow starts the run within about 5 minutes. If `GITHUB_DISPATCH_TOKEN` is set, the run starts immediately instead. The page polls `GET /api/run` for live progress and redirects to the results when the run completes.

## The app

Next.js 16 (App Router, server components by default), React 19, Tailwind 4, Framer Motion, Recharts.

| Route | Access | Content |
|---|---|---|
| `/` | public | Landing page with the live public track record |
| `/about` | public | How the system works |
| `/login` | public | Sign in, sign up, password reset |
| `/run` | signed in | Admin: schedule, manual-run quota, Run now, live progress, latest BET cards, record tiles. Guest: the demo run |
| `/results/[runId]` | admin | BET list (priced first), SKIP list with reasons, every match expandable to research summary, soft factors, sources and top lines, what was missing |
| `/results/[runId]/match/[matchId]` | admin | The full ladder for one match, grouped by market |
| `/history` | admin | Past runs |
| `/tracking` | public headline, admin detail | Hit rate, units, tier breakdown, cumulative chart; admin adds calibration and per-market-group tables |
| `/api/run`, `/api/cron/settle`, `/api/auth/*` | see above | Run control, bounded settlement trigger, profile sync |

Reads of more than 1000 rows use `pageAll()` (`src/lib/supabase/page-all.ts`) because PostgREST silently caps responses at 1000 rows.

## Email

`src/lib/engine/email.ts`: pure render functions plus one `sendEmail()` that calls the Resend REST API. Subject `APEX - Fri 4 Dec - 6 BETs (3 T1)`. BET picks first, best final probability first, each with match, Riga kickoff, line, APEX / bookie / final percentages, odds, break-even, tier, stake, one-line reason and labels. Then the SKIP list with reasons, then what was missing, then cost and credits. Plain inline-styled HTML for phone readability, no images. Until a sending domain is verified the sender is `onboarding@resend.dev`, which only delivers to the Resend account owner. A failure email names the stage the run stopped in.

## Testing strategy

CLAUDE.md rule 8: **no paid test runs while building.** Claude, the odds API and Tavily cost money or limited credits, so:

| Layer | What | Where |
|---|---|---|
| Unit | Hand-checked maths: shrinkage, negative binomial, Poisson grid, de-vig, ladder, handicap pushes, blend, tiers, settlement per market, units and calibration, fuzzy matching, window rules, manual-run cap | `src/**/__tests__` |
| Stubbed network | Tavily and Gemini end to end with `fetch` stubbed: 4 searches per match, 30s then 2 min then next-model retries (fake timers), 429 skip-for-the-run, deadline, bad JSON retry, prompt-injection placement, link safety | `research-flow.test.ts` |
| Replay | The whole pipeline on saved responses | `npx tsx scripts/run-apex.ts --fixtures` and `replay.test.ts` |

`--fixtures` loads `tests/fixtures/` and every fetcher answers from it: no network, no save, no email, a fixed clock. The football-data fixtures are real cached responses; the odds and Claude fixtures were rebuilt from rows already in the database (`scripts/make-fixtures.ts`), not raw API JSON.

```bash
npm test                              # unit, stubbed and replay tests (about 150)
npx tsc --noEmit && npm run lint
npx tsx scripts/run-apex.ts --fixtures
```

## Running it locally

```bash
git clone https://github.com/Rydny1/apex-ai-analysis && cd apex-ai-analysis
npm ci
cp .env.example .env.local            # fill in the values below
npm run dev                           # http://localhost:3000
```

A real engine run (paid, uses credits):

```bash
npx tsx scripts/run-apex.ts --dry     # prints the table, saves to Supabase, sends no email
```

Flags: `--fixtures` (free replay), `--trigger=cron|manual`, `--days=N`, `--limit=N`, `--league=PL,PD`, `--no-save`, `--no-research`, `--no-ai`, `--no-extra`, `--no-email`.

## Configuration reference

All env access goes through `src/lib/config.ts`, which trims every value (a stray space once turned a valid key into a 401). `NEXT_PUBLIC_*` variables are written as literal `process.env.NEXT_PUBLIC_X` reads there because Next.js only inlines them into browser code when it can see the full name.

| Variable | Used by | Required |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | app and runner | yes |
| `SUPABASE_SERVICE_KEY` | server routes and runner only | yes |
| `ADMIN_EMAIL` | decides the admin role | yes |
| `FOOTBALL_DATA_ORG_KEY`, `ODDS_API_KEY` | runner | yes |
| `ANTHROPIC_API_KEY` (`ANTHROPIC_MODEL` optional) | runner | yes |
| `GEMINI_API_KEY` (`GEMINI_MODEL_RESEARCH` pins one model) | runner | for research |
| `TAVILY_API_KEY` | runner | for research |
| `RESEND_API_KEY`, `APEX_EMAIL_TO` (`APEX_EMAIL_FROM` optional) | runner | for email |
| `APP_URL` | link in the email | optional |
| `GITHUB_DISPATCH_TOKEN`, `GITHUB_REPO` | optional instant Run-now dispatch | optional |
| `CRON_SECRET` | `/api/cron/settle` | optional |

GitHub Actions secrets mirror the runner variables. Vercel holds the app and server-route variables.

## Cost model and guards

| Item | Cap per run | Typical |
|---|---|---|
| Claude calls | 15 | about 15 at $0.17 |
| Gemini calls (free tier) | 60 | about 15 to 25 |
| Tavily credits | 120 | about 60 |
| Odds credits | run target 40, stop extras if the month forecast passes 450 of 500 | 27 base + 13 extras |
| AI spend | $1.50 hard stop | about $0.17 |
| Research wall clock | 25 minutes | a few minutes |

Real token and credit usage is stored in `runs.summary.usage` for every run. Dollar figures for Claude are computed from list prices and are estimates.

## Design system

Dark green and white, with three greens that each have a job. Neon is a garnish, never a fill. All colours are tokens in `src/app/globals.css`; components never hardcode a hex.

| Token | Role |
|---|---|
| `--bg-canvas`, `--bg-elevated`, `--bg-inset` | Three dark green layers: page, cards, wells and inputs |
| `--ink`, `--ink-secondary`, `--ink-muted` | White text at three emphasis levels (muted clears 4.5:1 on the cards) |
| `--accent` | The normal green: BET, wins, positive numbers, links, progress |
| `--neon` | Neon lemon-green: a quiet garnish for thin lines, glows, the live dot and the T1 badge |
| `--warning`, `--loss` | Amber and red, only for warnings and losses |

Cards and controls use an 8px radius, slightly rounded and never pill-shaped. Hairlines are faintly green; the header carries one neon rule. Inter for text, Fraunces for display, JetBrains Mono for every number. No glass blur, no shadows, no purple, no emoji.

## What it still gets wrong

- **Free-tier research is fragile.** Gemini's free tier rate-limits by tokens per minute; research runs one match at a time and a 429 blocks a model for the rest of a run. The first real run researched 5 of 15 matches. Watch it over a few scheduled runs before tuning.
- **Brazilian fixtures mostly have no odds** (the odds API lists only the next few games), so they can never become a BET.
- **Stat markets are not settled** (corners, shots, cards, fouls), so they are excluded from the calibration until a settlement source exists.
- Settlement uses the full-time score, which differs from 90 minutes in knockout matches.
- `persist()` is not one transaction; a crash mid-save can leave partial rows.
- The monthly odds-credit forecast does not yet count manual runs.
- **Phase 5** (not started on purpose): tune the per-market blend weight and dispersion from calibration once about 200 lines have settled.

## Repository layout

```
.github/workflows/      apex-run, settle, manual-queue
docs/                   spec, run report, lead reviews
scripts/                run-apex (engine entry), settle, close-run, claim-manual-run, make-fixtures
supabase/migrations/    SQL applied to the live project
src/app/                Next.js routes (run, results, history, tracking, about, login, api)
src/components/         UI (BetCard, RunBar, StatTile, CalibrationPanel, ...)
src/lib/data/           football-data.org, the-odds-api, team matching, cache
src/lib/research/       Tavily client
src/lib/engine/         run.ts (orchestration), research.ts, stat-model.ts, ladder.ts, llm.ts,
                        verdicts.ts, email.ts, settle-*.ts, replay.ts, pipeline/ (pure maths)
src/lib/                line-stats, run-data, run-state, manual-runs, config, format
tests/fixtures/         saved responses for --fixtures
```

## Voice

The product copy (site, email, docs) follows one rule: say the specific thing. A number beats an adjective, a headline carries the news, and nothing is claimed that the code does not do. If a sentence could describe any product, it is rewritten.

## How this was reviewed

Two independent review passes by a separate "lead" agent (senior developer and project manager) are kept in `docs/`: [`LEAD_REVIEW_1.md`](docs/LEAD_REVIEW_1.md) (found a privilege-escalation hole in the profiles policies, retry-time risks, paging limits, a de-vig bug) and [`LEAD_REVIEW_2.md`](docs/LEAD_REVIEW_2.md) (verified the fixes, caught unpriced picks taking every paid slot, and ran a go-live pre-flight). [`docs/RUN_REPORT.md`](docs/RUN_REPORT.md) records the first real run: what worked, what failed, and what the owner has to do.
