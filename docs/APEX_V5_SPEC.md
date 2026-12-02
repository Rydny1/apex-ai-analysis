# APEX v5 build spec

Refine, not rebuild. Keep the stack, the data layer shape, Supabase, auth, the settlement cron, the
UI shell and the tested maths. Rewrite the engine flow so it actually produces picks, add stat
markets, add research and judgment, automate it, email it.

## 0. Why v4 produced nothing (do not repeat)

| Bug | Where |
|---|---|
| Form signal fed empty arrays, filtered out, then 3 signals required with only 2 possible. Every match = NO-PICK | `run.ts`, `signals.ts` |
| Odds fetched with sport key `soccer` (invalid) and exact team-name matching | `run.ts`, `odds.ts` |
| Value gate hid any pick without +2-3% edge over the bookie | `s7-gate.ts` |
| Only Over 2.5 was ever priced | `run.ts` |
| 6s wait per call, 20 calls before analysis, inside a 300s Vercel function | `football-data-org.ts`, `api/run` |
| Qualitative AI read was paid for and thrown away | `run.ts` |
| About six checkpoints that each killed matches | whole flow |

## 1. Keep / change / delete

**Keep:** `lib/data/football-data-org.ts`, `cache.ts`, `rate-budget.ts`, `schemas.ts`,
`normalize.ts`, `poisson.ts` (extend), `devigImpliedProbabilities` from `s7-gate.ts`,
`settlement.ts`, `track-record.ts`, Supabase clients, auth, demo tables for guests, design tokens.

**Rewrite:** `run.ts`, `odds.ts`, `tiering.ts`, `llm.ts`, `prompts.ts`, `config.ts`,
`/api/run` (now triggers GitHub), the run/results/history/tracking pages.

**Delete:** `s2-triage.ts` gates, the value gate in `s7-gate.ts`, `signals.ts`, `s5-build.ts`,
`s6-break.ts` (folded into the verdict), `api-football` leftovers, `API_FOOTBALL_KEY`.

## 2. Pipeline

> **Changed 2026-12-02 (docs/BACKTEST_SPEC.md section 0).** (1) Brazil Serie A (`BSA`) is dropped, so
> the scan covers 9 leagues. (2) Fouls and cards are dropped everywhere: no ladder lines, no
> research extraction, no settlement, no UI. Corners and shots on target stay until the backtest
> decides. (3) Stakes are no longer units. The admin sets a `bankroll` in the app (stored in
> `app_settings`, edited on `/run`, seeded with 100 only so the field is not empty). A stake is a
> percent of the bankroll (0.5 to 3) and is always shown as money plus percent, for example
> `€10 (2%)` on a €500 bankroll. The word "unit" is gone from the app and the email. Anything below
> that still says cards, fouls, units or Brazil is superseded by this note.

Runs as a Node script (`scripts/run-apex.ts`, run with `tsx`) on GitHub Actions. No time limit
pressure, so calls can be spaced politely. Every stage writes progress to `runs`.

### S1 Scan
- football-data.org fixtures for the 9 leagues in `config.leagues`.
- Window: Tuesday run covers Tue to Fri. Friday run covers Fri to Mon. Manual run covers next 4 days.
- Standings cached 24h. Respect 10 req/min.

### S2 Odds
- League to the-odds-api key map in config, for example `PL: soccer_epl`, `PD: soccer_spain_la_liga`,
  `SA: soccer_italy_serie_a`, `BL1: soccer_germany_bundesliga`, `FL1: soccer_france_ligue_one`,
  `CL: soccer_uefa_champs_league`, `DED: soccer_netherlands_eredivisie`,
  `PPL: soccer_portugal_primeira_liga`, `ELC: soccer_efl_champ`.
  Verify every key live against `GET /v4/sports` (free call) before hardcoding.
- One call per league per run: region `eu`, markets `h2h,totals,spreads`. Budget is 500
  credits/month (cost = markets x regions per call). Check `x-requests-remaining` on every response
  and log it.
- Extra markets (team totals, BTTS, corners) only through `/events/{id}/odds` for the top
  matches, and only while the monthly budget forecast stays under 450. Verify live which of these
  the plan actually returns. No odds = still scored, labelled "no odds".
- **Fuzzy team matching:** normalise (lowercase, strip accents, strip FC/CF/AFC/SC/CD/AC, `&` to
  `and`), plus an alias table in `lib/data/team-aliases.ts` (Man Utd, Inter, PSG, Atletico...).
  Match on kickoff within 3h and both teams similarity >= 0.85. Log every unmatched fixture.
- Save every odds snapshot to `odds_snapshots` (used for line movement).

### S3 Research (Tavily search + Gemini reading) - UPDATED 2026-11-29

Gemini is on the **free tier**: no Google Search grounding (tested: 429). So search and reading
are split:
- **Search = Tavily** (`TAVILY_API_KEY`, 1,000 free credits/month). APEX writes the queries, not
  the model. Per match about 4 searches: each team's recent stats (corners, SOT,
  goals), team news/injuries, and match preview/motivation. Use `search_depth: "basic"` with
  `include_raw_content` (advanced costs more credits, verify live; use it only as a retry when basic
  returns nothing usable), `topic: "news"` with a 3-day window for news.
- **Credit budget:** research only the top 15 matches per run (ranked by the API-data-only model
  first); the rest get ladders from API data and are labelled "no research". Cache team stats per
  team for 4 days so a team is searched once per run window. Target about 60 credits per run, about
  550 per month. Log credits used per run and stop research at 120 per run.
- **Brain = Gemini, best free model first.** Tested on the free key 2026-11-29:
  `gemini-4-hydrogen` OK, `gemini-3.5-flash` OK, `gemini-3.8-flash` overloaded at test time,
  `gemini-4-carbon` / `gemini-3.1-pro-preview` / `gemini-pro-latest` blocked (429, not free).
  Model chain in config: `gemini-4-hydrogen` -> `gemini-3.8-flash` -> `gemini-3.5-flash`.
- **Retry rules (UPDATED 2026-11-29).** Treat the two errors differently:
  - **503 overloaded** (temporary): retry after 30s, then after 2 min. Still failing = fall to
    the next model for that match. No queue, no 10-minute wait.
  - **429 quota used up** (will not clear soon): do not wait. Fall to the next model straight away
    and use it for the rest of the run.
  - Label every match with the model that actually did its research, so tracking can compare them.
  - GitHub job `timeout-minutes` stays at 60.
- Gemini gets the Tavily page text and extracts the structured JSON below. It must only use
  numbers that appear in the given pages, with the source URL per row.
- Search provider and model are swappable in one place (`lib/research/`), so Google Search can be
  added later for news by flipping a setting once billing is topped up.
- If Tavily fails or runs out: run on API data only, label the match "no research". Never block.
- Groq and Brave are not set up. Leave a clean slot for them, do not build them now.

Extraction target per match. Ask for **raw per-match data, not averages**: for each team's last
  10 matches: date, competition, opponent, home/away, goals for/against, corners for/against,
  shots on target for/against. Each match row with a source URL.
- Also: injuries and suspensions (player, role, importance 1-3), expected lineup news, manager
  situation, morale and dressing room, motivation context (title, relegation, Europe, cup
  priority), fixture congestion, travel, derby, weather if extreme, public betting % if any site
  publishes it.
- Output as JSON, validated with Zod. Code then: drops rows outside the current season or with
  impossible values, de-duplicates, computes the averages. Fewer than 5 valid rows for a stat =
  lean harder on league average and lower data confidence.
- Cache research per match for 12h. Gemini free tier is used, so prompts and page text go to Google for training: fine for public football data, never send secrets.

### S4 Stat models (code)
For each team and each stat (goals, corners, SOT):
- League baseline from cached data (per league, per stat, home and away).
- Shrinkage so small samples do not fool us:

$$\lambda_{\text{team}} = \frac{n \cdot \bar{x}_{\text{team}} + k \cdot \bar{x}_{\text{league}}}{n + k}, \quad k = 5$$

- Expected value for the match = team attack rate x opponent concede rate / league rate, with home
  advantage from league data.
- Soft factor adjustment from S5: multiply each lambda, capped at +/-12% per team per stat.
- Distributions: goals = Poisson score grid (keep `poisson.ts`, add a small low-score draw
  correction later if calibration says so). Corners and SOT = negative binomial (they
  spread wider than Poisson). Dispersion per league, default from data, documented.
- Match totals come from the two team distributions. No extra model.

### S5 Judgment (UPDATED 2026-11-29: Gemini does soft factors, Claude only gives the verdict)

**Soft factors = Gemini (free), merged into the S3 research call.** The same Gemini call that reads
the Tavily pages also scores each factor (motivation, injuries, morale/dynamics, manager, fatigue,
tactical matchup, volatility) for each team: -3 to +3, one-line evidence, and which stats it moves.
No separate Claude call A. Code turns scores into the capped lambda shifts in S4. If every Gemini
model in the chain fails for a match, fall back to Claude for that match only.

**Verdict = Claude Sonnet** (env `ANTHROPIC_MODEL`, default `claude-sonnet-5-5`), only for the top
10 matches by best-line probability. A second, different model checking Gemini's read catches
shared blind spots. Input = top 3 lines + numbers + Gemini's factor scores and evidence (not the raw
pages, keep input short). Output: `BET` or `SKIP`, stake 0.5 to 3 percent of the bankroll, 3 reasons, strongest case
against, final confidence 0-100. Cap output with `max_tokens` 600. Prompt-cache the rules block.
Matches 11 and below get a code-made verdict: BET if T1 and no volatility label, else SKIP, labelled
"auto verdict".

Tone: **decisive.** If numbers and soft factors agree, say BET. Do not default to SKIP to be safe.
Careful sizing goes in the stake, not in refusing. SKIP needs a concrete reason (chaos, bad data,
conflicting signals). Extreme chaos (finals, derby plus new manager, heavy rotation) usually means
SKIP or a small stake.

Claude budget: about $0.15 per run, about $1.50 per month. Log real token usage per run in `runs`.

### S6 Market ladder (code)
Generate every line from the S4 distributions:
- Result: 1X2, double chance, draw no bet, Asian handicap -1.5 to +1.5, win + over 1.5,
  win + BTTS.
- Goals: match over/under 0.5 to 4.5, each team over/under 0.5 to 2.5, BTTS yes/no.
- Corners: match 6.5 to 12.5, each team 2.5 to 7.5, who wins corners (prop rules below).
- Shots on target: match and each team, who wins SOT (prop rules below).
- Cards and fouls: dropped (2026-12-02).

Blend with the bookie where odds exist:

$$P_{\text{final}} = w \cdot P_{\text{APEX}} + (1 - w) \cdot P_{\text{bookie}}, \quad w = 0.6$$

`w` lives in config per market and is tuned by calibration (section 4).

Best line per match = highest `P_final` with odds >= 1.25 where odds exist. Lines with no odds can
still be best, labelled "check odds". Also keep the next 2 alternatives.

Tiers: **T1** = 80% and up. **T2** = 60 to 80%. Below 60 = tracked, not shown as a pick.

**Prop markets (corners, shots on target), UPDATED 2026-12-02.** These swing far more from
match to match than goals and result markets, and bookies take a bigger cut on them. Rules:
- **Fouls and cards: dropped 2026-12-02.** Mostly decided by the referee and game flow, thin odds coverage.
- **Corners:** model each team's corners against the specific opponent (opponent's corners conceded,
  not just the team's own average), and adjust for expected game state: the stronger side's corner
  count drops when it is expected to lead early, both sides drop in tight big-team games. Use wide
  negative binomial dispersion fitted from data, never Poisson. Recent streaks ("over 6 in last 6")
  get no extra weight beyond the shrinkage formula.
- **Shots on target:** keep, same opponent adjustment as corners.
- **Cap:** prop lines can reach **T2 at most** and get **half stake**, until tracking shows they
  hit at the predicted rate (at least 50 settled prop lines with hit rate within 5 points of
  predicted). Then the cap can be lifted per market.
- When a prop line and a goals/result line have similar probability in the same match, prefer the
  goals/result line.
- Tracking reports props separately from goals/result markets.

For every shown pick also show break-even % = 1 / odds, and the gap to `P_final`.

Line movement: if an earlier snapshot exists, flag odds that drifted 5%+ against the popular side
(bookie balancing). Shown as info, not a filter.

### S7 Output
Persist everything (section 3), send the email, mark the run complete. Partial run = still emailed,
with a line saying what was missing.

## 3. Data (Supabase)

Inspect current tables first and migrate, do not drop real data.
- `runs`: id, trigger (`cron` | `manual`), window, status, progress, counts, cost_gemini,
  cost_claude, odds_credits_left, error.
- `matches`: run_id, fixture id, league, teams, kickoff, research JSON, soft factors JSON,
  volatility labels, data_confidence.
- `lines`: **every evaluated line** of every match: market, line, side, p_apex, p_bookie, p_final,
  odds, book, is_best, tier, verdict, stake, reasons JSON, result (null until settled), settled_at.
- `odds_snapshots`: fixture, market, line, side, odds, book, taken_at.
- `manual_runs`: for the 2-per-week cap.
RLS on all tables: owner reads, service role writes. Indexes on run_id, fixture id, kickoff,
settled_at.

## 4. Tracking and calibration

- Settlement cron (daily, existing Vercel cron is fine): goals markets settled from
  football-data.org results. Stat markets settled from one Tavily search read by Gemini for the final match
  stats, found via Tavily and read by Gemini, with source. Unsettleable = `void`, never guessed.
- Weekly calibration (part of the Tuesday run): per market group, bucket lines into 60-70, 70-80,
  80-90, 90+ and compare predicted vs actual hit rate. Store in `calibration`. Show in the app and at
  the bottom of the Tuesday email.
- Auto-tuning `w` and dispersion is phase 4, after about 200 settled lines. Until then, just report.

## 5. Automation

- `.github/workflows/apex-run.yml`: schedule `0 6 * * 2` and `0 6 * * 5` (06:00 UTC = 08:00 Riga
  in winter, 09:00 in summer, fine), plus `workflow_dispatch` with a `trigger` input.
  `concurrency: apex-run`, `timeout-minutes: 60`, Node 20, `npm ci`, `npx tsx scripts/run-apex.ts`.
- Secrets: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `GEMINI_API_KEY`, `TAVILY_API_KEY`,
  `FOOTBALL_DATA_ORG_KEY`, `ODDS_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_KEY`,
  `RESEND_API_KEY`, `APEX_EMAIL_TO`. Use `gh secret set` if gh is logged in, otherwise give Rydny
  the list.
- App "Run now" button: admin only, server route checks `manual_runs` (max 2 per rolling 7 days),
  then calls GitHub `workflow_dispatch` with a fine-grained token (`GITHUB_DISPATCH_TOKEN`,
  Actions write on this repo only, stored in Vercel env).
- Failure: if the script throws, email "APEX run failed" with the stage and error.

## 6. Email (Resend)

- Subject: `APEX - Fri 4 Dec - 6 BET (3 T1)`.
- Order: BET picks first, sorted by `P_final`. Each row: match, kickoff (Riga time), market + line,
  APEX %, bookie %, odds, break-even %, tier, stake, 1-line reason, labels (volatile, no odds,
  web data, line moved).
- Then a short SKIP list with the one-line reason. Then a link to the full run in the app.
- Plain HTML, the app's colours, readable on a phone. No images.
- Sender: until a domain is verified in Resend, use `onboarding@resend.dev`, which only delivers to
  the Resend account's own email. Check this live.

## 7. App (wiring in phase 3, visual revamp in phase 4)

- `/run`: next scheduled runs, manual button with "1 of 2 left this week", live progress.
- `/results/[runId]`: BET list, SKIP list, then every match expandable to the full ladder, research
  summary, soft factor scores, sources.
- `/tracking`: hit rate and profit (money and %) by tier and by market, calibration table.
- Guests still see demo data only.

## 8. Cost guards (per run)

| Item | Cap | Expected |
|---|---|---|
| Tavily searches | 120 | ~80 |
| Gemini calls (free tier) | 60 | ~25 |
| Claude calls | 15 | ~10 |
| Odds credits | stop extra markets if month forecast > 450 | ~30 per run |
| Hard stop | $1.50 AI spend per run | ~$0.40 |

Hit a cap = finish with what is already done, email it, say so.

## 9. Phases and done checks (UPDATED 2026-11-29)

Rydny is away. Build all of it end to end without stopping to ask between phases. Only stop for:
a paid service, deleting real data, or a secret you cannot find.

1. **Engine.** S1-S6 from the command line: `npx tsx scripts/run-apex.ts --dry`.
   Done = one real run prints at least 10 matches with full ladders, best lines, tiers and
   verdicts, saved to Supabase. Unit tests for shrinkage, negative binomial, ladder, de-vig, fuzzy
   matching.
2. **Automation + email.** Workflow, secrets, Resend, manual button with cap. Done = one run
   triggered on GitHub lands an email in Rydny's inbox.
3. **App wired to the new data.** Pages from section 7 working with real runs. Deploy to Vercel.
   Done = the live site shows the latest real run and the Run button works.
4. **Design revamp** (only after 1-3 are done and deployed). See section 10.
5. **Calibration tuning.** Not now. Needs about 200 settled lines (a few weeks of runs). The
   reporting from section 4 ships in phase 1-3, the auto-tuning waits.

At the end, write `docs/RUN_REPORT.md`: what was built, the first real run's picks, anything that
failed or is labelled, and what Rydny needs to do (if anything).

## 10. Design revamp

> **Direction changed 2026-11-29.** The light, warm palette tried first was dropped. Final: dark
> green and white, three greens with one job each (dark green surfaces, normal green for BET and
> wins, neon lemon-green as a quiet third colour for lines, glows and the T1 badge), 8px radius on
> cards and controls. The notes below are the original brief.

The current dashboard is too dark and flat. Make it lighter and more alive, keep it clean.
- Look at strong current sports and data dashboards online for reference before designing.
- New palette: a lighter or warmer base than `#0b0f0c`, more contrast between layers, and a small
  set of accent colours with clear jobs (for example: one for BET / win, one for T1, one for
  warnings, one for loss). Update the tokens in `globals.css`, do not hardcode colours.
- More life: clear hierarchy, larger key numbers, subtle motion only where it helps reading.
- Still banned: purple gradients, glassmorphism, emoji in the UI, generic three-card grids, the
  stock "AI dashboard" look.
- Check every page on a phone width before calling it done.
