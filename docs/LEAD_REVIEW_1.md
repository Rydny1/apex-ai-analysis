# LEAD REVIEW 1 (stage 1 of 2)

Scope: the code on master at review time, the live Supabase project (read-only SQL), the GitHub runs list and logs. No paid call was made, no workflow triggered, no email sent.

## 1. Verdict

- **FIX FIRST. Not ready for the real paid run or for public deploy.**
- One security BLOCKER: any signed-in user can make themselves admin (profiles RLS). Deploying to Vercel before this is closed exposes the Run button, all runs and the service-role-backed pages.
- The maths and the replay pipeline are sound (125 tests, tsc and lint clean, replay run prints 60 matches x 172 lines). The weak spots are the live research path (never run for real), the timeout risk, the odds-blend gaps and the track-record contamination.

## 2. Findings

Severity order: BLOCKER, HIGH, MEDIUM, LOW. Line numbers are as of review time.

### BLOCKER and HIGH

| ID | Sev | Area | File:line | What is wrong | Failure scenario | Suggested fix |
|---|---|---|---|---|---|---|
| B1 | BLOCKER | Security / RLS | DB policies on `public.profiles` ("users can update own profile", "users can upsert own profile"); `src/lib/auth-role.ts:90`; `src/app/api/auth/sync-profile/route.ts:17` | The policies only check `id = auth.uid()`. There is no check on the `role` column, no column-level grant, no trigger. `authenticated` has INSERT and UPDATE on the table. `getRole()` trusts `profiles.role`. | A guest signs up, then runs `supabase.from('profiles').update({role:'admin'})` in the browser console with the public anon key. They are now admin: they can POST /api/run (spends odds credits and AI money, 2 per week), and every admin page reads with the service role (all runs, all lines). | New migration: drop both policies; `REVOKE UPDATE (role), INSERT (role)` from authenticated, or make the WITH CHECK `role = 'guest'`; create profiles through an `auth.users` trigger (SECURITY DEFINER) and set admin only server-side with the service client in sync-profile (compare `ADMIN_EMAIL` and `email_confirmed_at`). Then verify with a test user via SQL. Save the migration as a file in the repo. |
| H1 | HIGH | Robustness / nothing blocks | `src/lib/engine/research.ts:283-309` and `:405-417`; `src/lib/engine/run.ts:279` | Gemini 503 handling is per model (30s, 2min) x 3 models, and `researchMatch` repeats the whole chain a second time on any failure. Worst case is about 15 min per match; 15 matches over 3 workers is about 75 min. No run-level deadline. | Gemini overloaded for an hour: GitHub kills the job at 60 min. No failure email, the `runs` row stays `running` forever (the Run page treats it as live for 90 min, then ignores it), and nothing is saved even though S1/S2 data was fine. | Add a research deadline (for example 25 min wall clock): when passed, stop researching and carry on without research. Retry the chain a second time only for a JSON/Zod failure, not for a transport or status failure. Add a workflow step `if: failure() \|\| cancelled()` that marks `running` rows failed and sends the failure email. |
| H2 | HIGH | Maths / odds blend | `src/lib/engine/ladder.ts:341-346` and `:376-399`; `src/lib/data/odds.ts:189`; `src/lib/engine/run.ts:403` | (a) A line that has an odds price but no `pBookie` gets `pFinal = pApex` (no shrink toward the book). `pickBest` ranks priced lines by `pFinal`, so un-shrunk lines win. (b) The extras merge appends `alternate_totals` quotes to the base `totals` quotes. For the same book and line (for example OU 2.5) the group then holds 4 quotes, `buildConsensus` expects 2 and silently skips it, so the main total loses its de-vigged `pBookie`. This hits exactly the top-10 matches that get extras. | Top match, Over 2.5 priced at 1.60, `pBookie` null, APEX says 88%, `pFinal` 88% (T1) against a 62.5% break-even. It becomes the best line, Claude sees "edge +25 pts" and BETs it. The replay output already shows this shape (Hull +1, 89.3% at odds 1.51, with `pBookie` null). | Dedupe quotes by (book, market, line, side) before grouping. For a priced line with null `pBookie`, either derive a fair p from the partner side, or exclude it from best-line selection, or shrink it (treat the missing book as w = 0.5). Add a test for the merge. |
| H3 | HIGH | Data layer / 1000-row cap | `src/lib/engine/settle-lines.ts:176`; `src/lib/engine/run.ts:326`; `src/lib/run-data.ts:440-441` | PostgREST returns at most 1000 rows by default (Supabase `max_rows`); `.limit(20000)` and `.limit(5000)` do not lift it. The settle query for matches in the last 30 days has no pagination. The DB already holds 1049 matches in total. | In a few weeks the 30-day window holds more than 1000 matches (60 per run, 2 runs a week plus manual runs). The oldest fixtures are silently never settled. Line-move flags see only the newest 1000 snapshots, so "line moved" is mostly blank. A run with more than 83 matches truncates the results page lines. | Paginate with `.range()` loops (as `getSettledLines` already does), or do the work in SQL. Verify the project's max rows setting. |
| H4 | HIGH | Honesty of the record | `src/lib/engine/settle-lines.ts:244-277`; `src/lib/run-data.ts:494-522`; `src/app/tracking/page.tsx:61` | Settlement publishes every BET of the newest run per fixture into the public `global_track_record`, and `getSettledLines` counts every completed run. Development test runs (5 completed runs on 2026-11-29 with 60 matches each, 14 BET lines in two of them, some made with no AI, no research) are not marked as tests. The page text says "Every real pick". | From 2026-11-30 the daily settle job puts the test runs' BETs into the public record and into the calibration table. The first real run then sits on top of fake history. | Before the real run, with Rydny's OK (CLAUDE.md rule 4): mark test runs (`trigger='test'` or a `is_test` column) or delete them. Make settlement and the stats skip them. Also publish BETs from the run that actually carried the BET, not only the newest run's match. |
| H5 | HIGH | Security / XSS | `src/app/results/[runId]/page.tsx:150-157`; `src/lib/engine/research.ts:224` | `research.sources` is Gemini output, not validated. It is rendered as `<a href={s}>`. CSP allows inline script, so a `javascript:` URL runs on click. Web pages go into the Gemini prompt, so a hostile page can steer the output. | A scraped page tells Gemini to list `javascript:...` as a source. Rydny clicks "Sources" in his admin session. Code runs with his cookies. | In `toResearchResult` keep only `http(s)` URLs (`new URL()` and protocol check). Re-check at render. |
| H6 | HIGH | Spec conformance / tiers | `src/lib/engine/run.ts:441-444` | A Claude `BET` is accepted without checking the chosen line's tier. Top lines come from `pickBest`, which can include a `TRACKED` (below 60%) line when nothing better exists. Spec: below 60% is tracked, not a pick. | Email and results show a BET on a 52% line; it also enters settlement and the public record. | After the verdict: if `top[lineIndex].tier === 'TRACKED'`, force SKIP with a reason. Same gate in the Claude fallback path. |
| H7 | HIGH | Project risk | `research.ts`, `tavily.ts` live path | All 14 completed runs in the DB show `research` null on every match. The Tavily and Gemini path (the core of S3 and of soft factors) has never run live end to end. Only unit tests with mocked cleaning exist. The first real run is the first test. | Real run shows "no research" on 15 matches, or worse, wrong parsed rows move lambdas. | Ask Rydny for one tiny probe before the full run: 1 match, about 4 Tavily credits, 1 free Gemini call, no Claude. Inspect the saved `research` JSON. |

### MEDIUM

| ID | Sev | Area | File:line | What is wrong | Failure scenario | Suggested fix |
|---|---|---|---|---|---|---|
| M1 | MEDIUM | Automation | `scripts/run-apex.ts:75` | The stage regex is `/^[s*d+%]s*(.*)$/` (backslashes lost). Log lines start with `[`, so it never matches and `lastStage` stays `start`. | Every failure email says "Stopped at: start". | `/^\[\s*\d+%\]\s*(.*)$/` and a test. |
| M2 | MEDIUM | Abuse / race | `src/app/api/run/route.ts:43-63` | Check-then-insert is not atomic. `state.live` only becomes true when the runner has started the `runs` row (1-2 min after dispatch). No Origin check. | Double click or two tabs: both pass, 3 manual runs inside the cap, two real runs queue (GitHub keeps one pending). The cap of 2 per 7 days can be exceeded by 1. | Insert first, then count in the same SQL function (advisory lock) and roll back if over. Treat a `manual_runs` row with no `run_id` younger than 10 min as live. Check `Origin` header. |
| M3 | MEDIUM | Security | `src/app/api/cron/settle/route.ts:19` | If `CRON_SECRET` is unset the check compares with `Bearer undefined`. The route is also dead (vercel.json is `{}`, and proxy.ts would redirect cookie-less Vercel cron calls to /login). | A signed-in guest sends `Authorization: Bearer undefined` and triggers football-data calls. | Reject when the secret is empty; delete the route or make it public-with-secret in proxy.ts. |
| M4 | MEDIUM | Robustness | `src/lib/engine/run.ts:467-488` | `persist` is not transactional. A failure after matches are inserted leaves orphan matches and lines under a `failed` run; the failure email carries no results. Settlement ignores run status and would publish orphan BETs. | Supabase hiccup during lines insert: the compute (and cost) is lost, orphans stay, and are later settled into the record. | Delete partial rows on failure (or insert via one RPC). On persist failure still email the report text. Make settlement join `runs.status = 'completed'`. |
| M5 | MEDIUM | Maths | `src/lib/engine/stat-model.ts:79` | Dispersion `phi` is estimated from the pooled variance across all teams' counts, which includes between-team spread. It overstates dispersion (capped at 2). Needs 40 rows, which the 15-match research rarely reaches, so priors mostly apply. | Wider tails than reality once pooled data exists: extreme corner and card lines are under-priced as "safe". | Estimate variance within team (residual around each team's mean) and pool that. |
| M6 | MEDIUM | Maths | `src/lib/engine/ladder.ts:312-316` | "Most corners / most SOT" uses `xWins` and `yWins` which do not sum to 1 (ties). Bookies price a 3-way or void the tie; the label says nothing. | A "most corners" line at 45% looks like it should have a 55% opposite. Settlement is not built, so it stays open. | Label as "wins outright (tie loses)" or add the tie line. |
| M7 | MEDIUM | Settlement | `src/lib/engine/settle-lines.ts:166`, `:192`; `src/lib/data/football-data-org.ts:76` | (a) Stat-market lines (T1/T2) never get a result, so every fixture stays "open" and is re-fetched from football-data every day for 30 days (about 6s each). (b) `score.fullTime` is used; for knockout ties with extra time it is not the 90-minute score the markets settle on. | Daily settle job grows to 20+ minutes of wasted calls. CL knockouts settle wrongly in Feb. | (a) Count only goals-market lines when deciding if a fixture needs a fetch (or settle stat lines as `void` with a reason after N days). (b) Use `score.regularTime` when present. |
| M8 | MEDIUM | Research | `src/lib/engine/research.ts:296-300` | A Gemini 429 can be a per-minute limit, not the daily quota. The rule "skip that model for the rest of the run" is as in the spec, but with 3 parallel workers and no pacing a burst can block all three models in the first minute. | 15 matches run in a burst, hydrogen and 3.8 both 429, only 3.5-flash left, or all blocked: most matches get "no research". | Pace calls (for example 2 workers and a small gap). Read the 429 body: if it states a retry delay under 60s, wait; if it names the daily quota, block. Log it. |
| M9 | MEDIUM | Research | `src/lib/engine/research.ts:204-206` | Injury team assignment tests `team.includes(awayName.split(' ')[0])`. First words clash: "Manchester", "Real", "Borussia", "FC". | An injury tagged "Manchester City" at "Manchester City v Manchester United" lands on the away side. Claude reads the wrong squad news. | Match on the normalised full names, or require Gemini's literal "home"/"away" and drop the rest. |
| M10 | MEDIUM | Odds budget | `src/lib/engine/run.ts:381-387`; `src/lib/config.ts:68` | The 450 forecast counts only Tuesday and Friday runs, not manual runs (up to 2 per week). 10 leagues x 3 credits = 30 per run, so about 17 runs x 30 = 510 at the worst. The log shows 274 credits left on 29 Nov. | Late in the month credits run out; leagues run "without odds"; auto verdicts need a price, so everything SKIPs. | Add `manualRunsPerWeek` to the forecast. Skip a league's base call if it has no fixtures (already) and if credits left is under a reserve. Email the credit warning. |
| M11 | MEDIUM | Odds matching | `src/lib/data/team-aliases.ts` | 11 of 12 Brazilian fixtures did not match an odds event in the real run on 29 Nov (SC Internacional, CA Paranaense, CR Flamengo and so on). Each BSA call still costs 3 credits. | BSA always runs "no odds" and wastes credits. | Add aliases (or drop BSA from the odds map until fixed). |
| M12 | MEDIUM | Track record | `src/lib/track-record.ts:582`, `src/lib/run-data.ts:496-503` | Public ROI sums stake of every row (pushes and unpriced wins included) but profit counts unpriced wins as 0. The /tracking dedupe uses newest run only, so a BET in an older run and SKIP in a newer run drops the BET. | ROI understated; hit rate and ROI disagree with the BET history. | Exclude unpriced and push stakes from the denominator, and say so. |
| M13 | MEDIUM | Performance | `src/lib/run-data.ts:492-523` | `getSettledLines` pages the whole settled set on every /run and /tracking view. 41k lines today, 10k more per run. | After a few months each page view runs 50+ sequential queries. | A SQL view or RPC with the grouped numbers. |
| M14 | MEDIUM | UI honesty | `src/components/BetCard.tsx:178` | "Edge" = `pFinal - breakeven`. `pFinal` is 60% APEX model plus 40% book, breakeven includes the book's margin, and AH lines are "win rate excluding pushes". Unpriced picks show `-`, which is right. | Rydny reads "+23 pts edge" as a measured edge. | Rename to "above break-even" and add "model estimate" to the card. Show which lines are push-adjusted. |
| M15 | MEDIUM | Spec | `src/lib/engine/run.ts` (no code) | Spec 4 says the Tuesday email ends with a calibration table. Not built (email.ts has no calibration). Also no `docs/RUN_REPORT.md` yet. | Missing deliverable. | Add after phase 3, or record as a deliberate deferral. |

### LOW

| ID | Area | File:line | Issue and fix |
|---|---|---|---|
| L1 | DB hygiene | grants | `anon` and `authenticated` hold TRUNCATE, TRIGGER, REFERENCES on all tables, and `authenticated` has DELETE/INSERT/UPDATE on matches, picks, runs, settlements. RLS blocks rows, but revoke what is not needed. |
| L2 | DB | advisors | `public.rls_auto_enable()` is SECURITY DEFINER and callable by anon and authenticated through /rest/v1/rpc. Revoke EXECUTE. Leaked-password protection is off. |
| L3 | DB | no migration files | All schema was applied through MCP; the repo has no `supabase/migrations`. A rebuild or a branch cannot reproduce the DB and the B1 fix has nowhere to live. Export the 10 migrations into the repo. |
| L4 | Maths | `poisson.ts:154` | Score grid cut at 10 goals; 1X2 sums to 0.9984 in the worst replay match. Renormalise the grid. |
| L5 | LLM | `prompts.ts`, `llm.ts:226` | The rules block is under about 1,000 tokens, below the prompt-cache minimum, so `cache_control` does nothing. Harmless, cost is tiny. No client timeout is set on the Anthropic call. |
| L6 | LLM | `llm.ts:221-244` | Retry loop also retries on API errors with no pause, and logical call counters do not count the retry (cap is 15 logical, up to 30 HTTP). Cost impact is small. |
| L7 | Replay | `run.ts:224-228`, `cache.ts` | `--fixtures` still reads and writes the real `api_cache` baselines when a service key is present. Low risk, but replay should be side-effect free. |
| L8 | Email/App | `email.ts:255` vs `run-data.ts:533` | Email sorts BETs by probability only; the app puts priced picks first. Unpriced 90% lines head the email. Use the same order. |
| L9 | App | `run-data.ts` rank | The "top lines" shown are top by `pFinal` over all lines, so near-certain unpriced lines (Over 0.5 goals) fill the table. Show eligible lines first. |
| L10 | UI a11y | `BetCard.tsx:144`, `RunBar.tsx:98` | 10px labels at 390px; the progress bar has no `role="progressbar"`; `runNow()` has no try/catch for a network error (the button stays disabled until the 120s timer). |
| L11 | Config | `.env.example`, `config.ts:122` | `.env.example` is stale (API_FOOTBALL_KEY; missing Gemini, Tavily, Resend, APEX_EMAIL_TO, GITHUB_DISPATCH_TOKEN, APP_URL). Legacy `limits` and `settlement.ts` are dead code. |
| L12 | Workflow | `.github/workflows/*.yml` | No `permissions:` block (set `contents: read`). `ANTHROPIC_MODEL` is passed but the secret is not set (default applies, fine). Pin actions by SHA if wanted. |
| L13 | Security headers | `next.config.ts` | No HSTS (Vercel adds it on its own domain, check on a custom domain). Script CSP allows `unsafe-inline` (documented). |
| L14 | Data growth | `persist` | 10,320 lines per run stored, 3 MB or so. Prune TRACKED lines older than 60 days if the free tier gets tight. |

## 3. Spec deviations

Deliberate and accepted:
- Auto verdict (matches 11 and below) requires a bookmaker price.
- Calibration computed on the fly; no `calibration` table.
- Stat markets (corners, SOT, cards, fouls) not settled; no odds for them either (only alternate_totals, btts, team_totals are requested), so they always show "check odds".
- Best line prefers priced lines; an unpriced line is only the fallback.
- Node 22 instead of 20 (supabase-js needs it; the Node 20 run failed on 29 Nov).
- Settlement runs on GitHub Actions daily, with the Vercel cron route left as a stub.

Not done, not yet agreed:
- Research cache per team for 4 days (only per match, 12h).
- Tavily `advanced` retry when basic returns nothing.
- Weekly calibration at the foot of the Tuesday email (M15).
- Blend weight per market (config supports it, only `default` set).
- Gemini "60 calls" and Claude "15 calls" count logical calls, not HTTP retries.
- `docs/RUN_REPORT.md`.
- Vercel deploy and the live Run button (in progress).
- Claude BET has no tier gate (H6).

## 4. What I verified works

| Check | Result |
|---|---|
| `npx vitest run` | 14 files, 125 tests, all pass |
| `npx tsc --noEmit` | clean |
| `npm run lint` | clean |
| `npx tsx scripts/run-apex.ts --fixtures --no-save` | 60 fixtures, 172 lines each, 14 BET, 46 SKIP, 0 AI calls, 0 spend |
| Hand check of ladder maths | 1X2, DC, DNB (`pH/(1-pD)`), AH (12 distinct lines, push-conditional win rate), WIN_O15, WIN_BTTS, OU, team totals, BTTS, negative binomial recurrence, convolution and the shrinkage formula are correct. `settle-goals.ts` matches every market and side name in the ladder (AH uses each side's own handicap, DNB pushes on a draw, half lines cannot push). |
| De-vig | Proportional per book, median across books, group size check; correct for complete pairs. |
| Window | Tuesday gives Tue-Fri, Friday gives Fri-Mon, other days 4 days. |
| Secrets | `git grep` for key patterns in tracked files and history: none. `.env*` ignored; fixtures contain no keys. `gh secret list` shows 11 names; `GITHUB_DISPATCH_TOKEN` is Vercel-only by design. |
| Dev admin bypass | Needs `NODE_ENV === 'development'` and `APEX_DEV_ADMIN === '1'`. Vercel builds are production, so it cannot be on there. Safe. |
| Service key | Only `server-only` modules and the scripts import `createAdminClient`; no client component does. |
| RLS | Enabled on all 14 public tables; `api_cache` and `api_usage` have no policies (intended). Indexes exist on `run_id`, `match_id`, `external_fixture_id`, `kickoff`, `settled_at`, odds snapshot lookups. |
| GitHub runs | 29 Nov: the Node 20 run failed fast with a failure email (good); the Node 22 run succeeded in 2m27s with 49 of 60 matched to odds. |
| Workflow | `timeout-minutes: 60` kept on both; cron `0 6 * * 2,5` and `30 4 * * *`; concurrency groups set, no cancel. |

Not verified (no safe way): live Tavily and Gemini behaviour, real Claude replies after the top-10 change, settlement on real finished matches (no kickoff has passed since the first saved lines), the Supabase `max_rows` value, email delivery of the latest template.

## 5. Top 10 actions, in order

1. **B1**: lock the `profiles` role (policy, grant, trigger, server-side admin set). Test with a non-admin account. Do this before the Vercel deploy goes public.
2. **H4 and L3**: mark or delete the test runs (ask Rydny first), and export all migrations into the repo. Do it before the first real settle.
3. **H2**: dedupe merged quotes, and stop un-blended priced lines from winning best-line selection. Add tests.
4. **H1**: research deadline, no double chain retry on transport errors, workflow `failure()` step that closes the `running` row and emails.
5. **H6 and H5**: tier gate on Claude BET; http(s)-only source URLs.
6. **H3**: paginate the settle matches query, the odds snapshot read and the run view.
7. **H7**: with Rydny's OK, one cheap live probe of Tavily plus Gemini on one match; read the saved JSON.
8. **M1, M2, M3**: fix the stage regex, make the manual cap atomic with a pending-run check, guard the cron secret.
9. **M4, M7**: transactional or cleaned persist with a fallback email; settle only what can settle; use regular-time score.
10. **M10, M11, M14**: manual runs in the credit forecast, Brazilian aliases, rename "Edge". Then update `.env.example` and write `docs/RUN_REPORT.md` after the real run.
