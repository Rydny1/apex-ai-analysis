# LEAD REVIEW 2 (stage 2 of 2)

Scope: master at 2ca3265 (HEAD), live Supabase (read-only SQL), live site (unauthenticated GET and one empty POST), GitHub secret names and run list. No paid call, no workflow trigger, no email. Replay run and tests only.

## 1. Verdict

- **NO-GO for the real paid run as it stands.** Two things must be settled first: (N1) the replay shows all 10 Claude verdict slots and most research slots going to Brazilian matches that have no odds, so the email would be a list of unpriced 90% lines; (N2) the GitHub schedule will fire a second paid run on Tue 1 Dec 06:00 UTC.
- **Quality: good after round 1.** The privilege escalation is closed (verified in the live DB), test runs are fenced off, paging, link safety, tier gate and de-vig dedupe are in with tests. 138 tests pass, tsc and lint are clean, replay prints 60 matches x 172 lines.
- Remaining risk is the never-run live research path (stubbed tests only), no failure email on a timeout kill, and a guest write path on `runs`.

## 2. Round-1 findings

Status: FIXED, PARTIAL, NOT FIXED, WONTFIX-OK.

| ID | Status | Evidence |
|---|---|---|
| B1 | FIXED | SQL: `pg_policies` for profiles has one policy, "users can read own profile" (SELECT, `id = auth.uid()`). Grants: `authenticated` has SELECT only, `anon` has none. No triggers on profiles, no column INSERT/UPDATE grants. `sync-profile/route.ts:23` writes with the service client and `ignoreDuplicates: true`, so an existing role is never changed. `getRole` (`auth-role.ts:19-24`) reads `profiles.role`; the email fallback only applies when no row exists. Email confirmation is on (4 users, 1 unconfirmed). Roles in DB: 1 admin, 2 guest. Migration saved in `supabase/migrations/20261129_v5_applied_via_mcp.sql` (section 3). |
| Dev bypass | FIXED / WONTFIX-OK | `auth-role.ts:17` and `proxy.ts:42` need `NODE_ENV === 'development'` and `APEX_DEV_ADMIN === '1'`. Vercel builds and runs with NODE_ENV production, `next start` too. `APEX_DEV_ADMIN` is in no workflow and no tracked file. Cannot run on Vercel. Live: `/run`, `/tracking`, `/api/run` all 307 to /login. |
| is_test | FIXED | SQL: 24 runs, all `is_test = true` (15 completed, 9 failed), 0 with false, 0 `running`. Column default is `false`. `run.ts:122` sets `is_test: !process.env.GITHUB_ACTIONS` (GitHub sets it to "true", local shells do not). `settle-lines.ts:37-39` only takes `completed` and `is_test=false` runs and returns early when there are none. `run-data.ts:152` `getSettledLines` filters the same. `global_track_record` is empty (0 rows). |
| H1 | PARTIAL | Done: 25 min research deadline (`config.ts:116`, `run.ts:279,288`), 503 waits skipped past the deadline (`research.ts:309`), second JSON retry has no 503 waits (`research.ts:417`). Not done: no workflow `failure() or cancelled()` step, so a killed job still sends no email and leaves `running` (see N4). Worst case computed in section 4. |
| H2 | FIXED | `odds.ts:177-186` dedupes by book and line key; `ladder.ts:183-208` prefers blended lines, then priced, then unpriced. Tests: `odds.test.ts` "duplicate quotes", `ladder.test.ts` "a line with a price but no de-vigged bookie probability loses...". |
| H3 | FIXED | `pageAll` (`supabase/page-all.ts`) used for settle matches, odds snapshots, run view (3 queries) and `getSettledLines`. Remaining `.limit(1000)` at `run-data.ts:140` is per match (172 lines), safe. `max_rows` setting reads "unset" (default 1000), so paging was needed. |
| H4 | FIXED (one gap) | See is_test row. Gap: a BET is still published only from the newest run's match per fixture (`settle-lines.ts:44-48`). A BET in an older run and a SKIP in a newer run is lost from the record. Low impact. |
| H5 | FIXED | `isHttpUrl` applied at write (`research.ts:236`) and at render (`results/[runId]/page.tsx:157`). Test "link safety" and the end-to-end stub test drop `javascript:` and `data:` links. |
| H6 | FIXED (untested) | `run.ts:450-459` forces SKIP when the chosen line is `TRACKED`. No unit test covers it (see N11). |
| H7 | NOT FIXED | Live Tavily plus Gemini path still never ran. New stubbed tests (`research-flow.test.ts`, 12 cases) cover our handling well but not the real API shapes. |
| M1 | FIXED (untested) | `run-apex.ts:76` regex now `/^\[\s*\d+%\]\s*(.*)$/`; matches the log format `[ 25%] S3 ...` from `run.ts:115`. |
| M2 | PARTIAL | Recount after insert (`api/run/route.ts:67-73`). Two simultaneous clicks both see 3 and both delete themselves, so it errs on the safe side. Still no "pending run" check and no Origin check. |
| M3 | FIXED | `cron/settle/route.ts:14` rejects an empty secret. Route still dead (`vercel.json` is `{}`). |
| M4 | NOT FIXED | `persist` still not transactional; failure sends a failure email without results. |
| M5, M6, M8, M9, M12, M13, M15 | NOT FIXED | No code change. M9 (first-word team match in injuries) is still at `research.ts:~214`. |
| M7 | NOT FIXED | Harmless until the first real run exists (settle returns early). Then stat-market lines keep every fixture "open" and re-fetched daily for 30 days (about 60 fixtures x 6 s = 6 min a day, inside the 60 min limit). `fullTime` score still used. |
| M10 | NOT FIXED | Forecast ignores manual runs. Not a problem for one run. |
| M11 | NOT FIXED, now HIGH | Replay shows 11 of 11 BSA fixtures unmatched. See N1. |
| M14 | PARTIAL | Label is now "Over break-even" (`BetCard.tsx:66`). No "model estimate" text. |
| L1 | PARTIAL | profiles locked. `authenticated` still has INSERT/UPDATE/DELETE on runs, matches, picks, settlements and TRUNCATE/TRIGGER/REFERENCES on all tables (see N3). |
| L2 | NOT FIXED | Advisor still warns: `rls_auto_enable()` executable by anon and authenticated; leaked-password protection off. |
| L3 | PARTIAL | One catch-up migration file exists. The base schema (profiles, runs, picks...) is still not in the repo, so a rebuild is not possible. |
| L4, L5, L6, L7, L8, L9, L10, L14 | NOT FIXED | L8 confirmed: `email.ts:30-33` sorts by `pFinal` only. L10: `RunBar.runNow` still has no try/catch. |
| L11, L12 | NOT FIXED | `.env.example` still lists `API_FOOTBALL_KEY`, lacks Gemini, Tavily, Resend, dispatch token. Workflows have no `permissions:` block. |
| L13 | FIXED | Live headers on `/`: HSTS (2 years, preload), CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy. CSP still has `unsafe-inline` (accepted). |

## 3. New findings

| ID | Sev | File:line | Problem | Failure scenario | Suggested fix |
|---|---|---|---|---|---|
| N1 | HIGH | `run.ts:271-275`, `run.ts:~366-371`, `ladder.ts:isEligibleBest`, `config.ts:noOddsMaxP`, alias table | Matches with no odds get a best line of 90%+ (for example "Over 0.5 goals" at 92.9%) while priced matches sit near 80-85%. Both the research ranking (top 15) and the Claude verdict ranking (top 10) sort by best-line `pFinal`, so unpriced matches win every slot. Replay: all 11 BSA fixtures unmatched; the 10 Claude verdicts all went to BSA matches; Roma and Celta (priced) got only an auto verdict. | Real run: about 44 Tavily credits and the 10 Claude calls go to Brazilian matches with no price. Email lists 9 BETs such as "Over 0.5 goals" with "check odds". They would also enter settlement. Priced Premier League and Serie A matches get no research or judgment. | Rank research and verdict targets with priced matches first (or only matches with a price); add the Brazilian aliases or skip BSA odds and BSA matches until matched; a Claude BET with no price should be SKIP or labelled "unpriced, not a pick"; lower `noOddsMaxP` or exclude "Over 0.5" style lines from best. Add a test. |
| N2 | HIGH (decision) | `.github/workflows/apex-run.yml` schedule | The workflow has `schedule` `0 6 * * 2,5` on master. Tue 1 Dec 06:00 UTC will run a second paid run (Claude, Tavily, about 40 odds credits) without anyone clicking. CLAUDE.md rule 8 allows one paid run. | After the one approved run, a second full run fires 2 days later, with the same N1 behaviour if not fixed. | Owner decides: disable the workflow in the Actions tab until after review of run 1, or accept the Tuesday run as run 2. |
| N3 | MEDIUM | DB grants and policies on `runs`, `matches`, `picks`, `settlements`; `run-state.ts:15-18`; `run/page.tsx:38` | A signed-in guest can INSERT a `runs` row for himself (policy "owner full access to own runs", INSERT granted). `loadRunState` and the /run "latest completed" query read all runs with the service role and no owner filter. Signup is open (2 guests exist). | A guest inserts `status='running'`: the Run button answers 409 "already in progress" for 90 min, repeatably. A fake `completed` row with a future `started_at` replaces the run shown on /run. Cannot forge lines or the public record (no INSERT on lines, global_track_record). | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES` on runs, matches, picks, settlements, and all other public tables from authenticated and anon (keep SELECT where policies need it). Also filter `loadRunState` and `/run` by `owner_id is null`. |
| N4 | MEDIUM | `.github/workflows/apex-run.yml`, `run-apex.ts:93-105` | If GitHub kills the job (60 min) or it is cancelled, the Node `catch` never runs: no failure email and the `runs` row stays `running`. The app hides it after 90 min (`run-state.ts:9`) but it blocks the Run button until then. | A hung API call pushes the run past 60 min; owner gets silence. | Add a final step `if: failure() \|\| cancelled()` that sets `running` rows older than 5 min to `failed` and sends the failure email. |
| N5 | MEDIUM | `llm.ts:14-16` | Anthropic client has no timeout or `maxRetries`. SDK default is 10 min and 2 retries; `callTool` retries once more. The verdict stage has no deadline. | Anthropic hangs: one verdict can take up to 60 min and the job is killed (N4). | `new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 })` and a stage deadline. |
| N6 | MEDIUM | `run-apex.ts:88-91` | If Resend rejects the email the script only logs "Email NOT sent" and exits 0. The run is green, saved, and the owner gets nothing. | Wrong `APEX_EMAIL_TO` (onboarding@resend.dev only delivers to the Resend account email) or a Resend outage after a paid run. | Exit non-zero on email failure (after the run is saved) so GitHub marks it red and emails from GitHub. Retry once. |
| N7 | MEDIUM | `research-flow.test.ts`, `run.ts:450`, `run-apex.ts:76` | Test gaps: no test for the H6 tier gate, the stage regex, the research deadline inside `mapLimit`, Claude reply parsing, or `--fixtures` side effects. Stub replies are hand written. | A regression in the paths most likely to run live goes unseen. | Add tests for those four paths. |
| N8 | LOW | `RunBar.tsx:~112` | Copy says "about 5 to 15 minutes". With live research (up to 25 min budget) a run takes 15 to 45 min. The 2-minute "GitHub has not started" timer is fine. | Owner thinks it hung. | "Usually 15 to 40 minutes". |
| N9 | LOW | `RunBar.tsx` `runNow` | No try/catch on the POST (L10). A network error leaves `starting` true until the 120 s timer. | Button looks stuck. | Wrap in try/catch, reset state. |
| N10 | LOW | Design | Contrast misses and 10-11px text (see section 5). Hardcoded hex in `TrackRecordChart.tsx`, `login/page.tsx:167,170`, `LoginBackground.tsx`. The token file says components never hardcode hex. Blur is used only as a decorative `filter: blur` glow, not backdrop-filter. | Minor a11y debt. | Use CSS variables in the chart, darken muted label colour on inset. |
| N11 | LOW | `sync-profile/route.ts:10` and `auth-role.ts:25` | Comment says "verified email" but the code does not check `email_confirmed_at`. Safe only while Supabase email confirmation stays on (it is: 1 unconfirmed account exists). | Turning confirmation off would let someone register the admin email only if it were free, which it is not. | Add `user.email_confirmed_at` to both checks. |

## 4. Go-live pre-flight checklist

| Item | Result | Notes |
|---|---|---|
| Workflow env vs code env reads | PASS | Code reads ANTHROPIC_API_KEY, ANTHROPIC_MODEL, GEMINI_API_KEY, TAVILY_API_KEY, FOOTBALL_DATA_ORG_KEY, ODDS_API_KEY, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY, RESEND_API_KEY, APEX_EMAIL_TO, APP_URL, MANUAL_RUN_ID. All passed in `apex-run.yml`. Optional and unset: APEX_EMAIL_FROM (default onboarding@resend.dev), GEMINI_MODEL_RESEARCH, ADMIN_EMAIL. `settle.yml` passes the three it needs. |
| `gh secret list` names | PASS | 11 names: ANTHROPIC_API_KEY, APEX_EMAIL_TO, APP_URL, FOOTBALL_DATA_ORG_KEY, GEMINI_API_KEY, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_SUPABASE_URL, ODDS_API_KEY, RESEND_API_KEY, SUPABASE_SERVICE_KEY, TAVILY_API_KEY. ANTHROPIC_MODEL is not set, so the default `claude-sonnet-5-5` applies (config trims empty to default). |
| Node and workflow | PASS | Node 22, `npm ci`, timeout 60, concurrency group `apex-run` without cancel. Missing: `permissions: contents: read` (L12). |
| Timeout vs worst case | PARTIAL | S1+S2 up to about 5 min, smoke test up to 6 min, research 25 min budget plus in-flight overshoot of up to about 15 min (4 Tavily x 45 s plus two Gemini chains of 3 x 120 s), extras and persist about 2 min. Realistic worst case about 55 min with every API slow but alive. Under 60, with little margin. A hung Anthropic call (N5) breaks it. |
| Gemini fails live | PASS | Smoke test fails: "research off", all matches labelled "no research", run goes on. One model 429: skipped for the rest of the run. 503: 30 s and 2 min waits then next model. All fail for one match: that match is "no research", failures counted in a note. Claude fills soft factors for at most 5 of those matches. |
| Tavily fails live | PASS | Each search is try/caught; 0 usable pages gives a labelled failure and no Gemini call. Credits counted as 4 per attempt; cap 120. Email still goes out with "WHAT WAS MISSING" notes. |
| Partial failure, email still sent | PARTIAL | Research, odds, one league failing: yes, notes in the email. Persist failure: only a failure email, no results (M4). Email failure: silent (N6). Process kill: nothing (N4). |
| Failure email path | PASS (untested live) | `renderFailureEmail(lastStage, message)`; stage regex is fixed. Not triggered by timeout kills. |
| Odds credit use | PASS | About 247 left. Base 10 leagues x 3 = 30, extras fill to a 40 target; guard at forecast 450. BSA costs 3 credits and matches nothing (N1). A second run on 1 Dec costs about 40 more. |
| Claude cost cap | PASS | 10 verdicts at 600 max tokens plus at most 5 soft fallbacks, call cap 15, hard stop $1.50. Expected well under $0.40. |
| Tavily cap | PASS | 4 per researched match, 15 matches, about 60 credits, cap 120. |
| `runs` row lifecycle | PARTIAL | Normal: running, then completed or failed in the catch. Hard kill: stays `running`, hidden after 90 min (N4). 0 `running` rows now. |
| Test runs fenced | PASS | See is_test row. |
| Email contents | PARTIAL | Subject "APEX - Sun 29 Nov - N BETs (k T1)", BET rows (match, Riga time, line, APEX/bookie/final %, odds, break-even, tier, stake, first reason, labels), SKIP list, "what was missing" notes, cost line, link to /results/{runId} when APP_URL is set. With N1 unfixed the BET list is unpriced Brazilian lines. Order is by probability only (L8). Latest template never delivered (not verified, would need a send). |
| Post-run pages | PASS (by reading) | /run shows the new run (latest completed), BET cards, stat tiles; /results/{id} shows full ladders and sources; /tracking and the public record stay empty until the first settle after kickoffs plus 2.5 h. Settle workflow is a no-op until a real run exists. |
| Schedule collision | FAIL | N2. |
| Live site | PASS | `/` 200, `/login` 200, `/run` 307 to /login, `/tracking` 307, `GET /api/run` 307, `POST /api/run` 307 (no auth, no cookie). Headers as in L13. |
| Vercel `GITHUB_DISPATCH_TOKEN` | UNVERIFIED | Cannot read Vercel env. The Run page warns if it is missing. Not needed if the owner starts the run from GitHub. |
| Resend delivery | UNVERIFIED | Sender `onboarding@resend.dev` only reaches the Resend account address; `APEX_EMAIL_TO` must be that address. |

## 5. Contrast table (WCAG, computed from `globals.css` tokens)

| Text colour | on canvas #f4f1ea | on elevated #fffdf8 | on inset #ebe6da |
|---|---|---|---|
| ink #141a15 | 15.67 | 17.38 | 14.19 |
| ink-secondary #3d453f | 8.78 | 9.74 | 7.95 |
| ink-muted #5d655f | 5.33 | 5.92 | 4.83 |
| ink-faint #8b918a | 2.86 FAIL | 3.17 FAIL | 2.59 FAIL |
| accent green #0b7a43 | 4.80 | 5.33 | 4.35 FAIL |
| tier1 blue #1d5fd1 | 5.16 | 5.72 | 4.67 |
| warning amber #9a5a00 | 4.85 | 5.38 | 4.40 FAIL |
| loss red #b83225 | 5.29 | 5.87 | 4.79 |

Other pairs: accent text on `bg-accent/10` over elevated 4.64 (BET pill in cards, passes); over canvas 4.20 (fails if a pill is ever placed on canvas). White on accent (email button) 5.41.

Notes: `ink-faint` is only used for a ticker dot, an empty-state icon and the fallback tier badge, so it is decorative except the badge fallback. Accent or warning text on inset is borderline; check any place those sit on `bg-inset`. 58 uses of 10-11px text (labels, axis, bar scale) are below a comfortable size at 390px but pass the contrast rule.

Banned items: no backdrop-filter anywhere; no purple or violet; no emoji in src; gradients are only the documented faint accent glow, grid lines on the home hero, login and button sheen. Hex literals remain in chart and login code (N10).

Component read: `BetCard` has a clear hierarchy (match, line in serif, 40px probability, bar with break-even marker, four small numbers, reasons, case against), `role="img"` with a text alternative on the bar, `min-h-[44px]` link, a stacked mobile layout (`grid-cols-2` to `sm:grid-cols-4`, `flex-wrap`). `RunBar` has `role="status" aria-live="polite"`, a 44px button, disabled reasons as text (not only a title). The progress bar has no `role="progressbar"`. `StatTile` is fine, mono numbers with tabular figures. Global focus ring is 2px accent with offset.

## 6. What the owner must do himself

- Decide on the Tuesday schedule (N2): disable the "APEX run" workflow in the Actions tab, or accept run 2.
- Approve one run (CLAUDE.md rule 8), and optionally a cheap probe first: `--limit=1 --league=PL --no-ai --no-extra` (about 4 Tavily credits, 3 odds credits, 1 free Gemini call) to see a real research JSON before the full run.
- Confirm `APEX_EMAIL_TO` is the Resend account address.
- Supabase dashboard: turn on leaked-password protection; confirm "Confirm email" stays on.
- Put `GITHUB_DISPATCH_TOKEN` (fine-grained, Actions write, this repo) into Vercel env if the Run button should work; also `CRON_SECRET` is not needed while the cron route is unused.
- After the run: read the email, open /results/{id}, and tell the team what looked wrong.

## 7. Top 10 remaining actions

1. N1: rank research and verdict slots with priced matches first; fix or skip BSA; stop unpriced Claude BETs becoming picks. Add a test, rerun `--fixtures`, and confirm PL, SA, BL1 matches take the top slots.
2. N2: owner decision on the schedule before triggering.
3. N3: revoke write grants on `runs`, `matches`, `picks`, `settlements` and TRUNCATE/TRIGGER/REFERENCES everywhere for anon and authenticated; filter `loadRunState` by `owner_id is null`. Save the SQL in `supabase/migrations`.
4. N4 and N6: workflow `if: failure() || cancelled()` step that closes `running` rows and emails; non-zero exit when the email fails.
5. N5: Anthropic client timeout and `maxRetries`, plus a verdict-stage deadline.
6. H7: one tiny live probe (owner approval), read the saved `research` JSON.
7. N7: tests for the tier gate, stage regex, research deadline in the run loop, Claude parsing.
8. M4: delete partial rows on persist failure; email the report text even then.
9. M11, M7, M12: aliases, settle only goals-market fixtures with `regularTime`, ROI denominator.
10. L2, L3, L11, L12, N8, N9, N10: revoke `rls_auto_enable`, export the base schema, refresh `.env.example`, add `permissions:` to workflows, copy and a11y tweaks, then write `docs/RUN_REPORT.md` after run 1.

## 8. Spec section 9 phases

| Phase | State | Evidence |
|---|---|---|
| 1 Engine (S1-S6, tests) | Done except live research | 138 tests, replay of 60 matches with ladders, tiers, verdicts; earlier real runs saved to Supabase. S3 live path unproven (H7). |
| 2 Automation and email | Done, one gap | Workflow succeeded on 29 Nov (2m27s) and sent an email; failure email path works for thrown errors; timeout kill not covered (N4). |
| 3 App wired and deployed | Done, unverified button | Vercel site live; pages run, results, tracking, history exist; auth redirects verified. No real run exists yet to display, and the dispatch token is not verifiable. |
| 4 Design revamp | Done with minor debt | Warm paper tokens, four single-job accents, no glass, no emoji. Contrast misses on inset and small text (section 5). |
| 5 Calibration tuning | Out of scope | Needs about 200 settled lines. |
| RUN_REPORT.md | Missing | Due after the real run. |
