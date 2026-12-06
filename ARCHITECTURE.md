# Architecture

The README says what APEX does. This document says how it holds together: the layers and which way dependencies point, the invariants the code relies on, the life of one run from trigger to email, and exactly what happens when each outside service fails.

## Layers and the direction of dependencies

```
scripts/            entry points (run-apex, settle, close-run, claim-manual-run, make-fixtures)
   |
src/lib/engine/v6/  orchestration (run.ts) over pure modules (devig, consensus, picks) plus news, read, email, report
src/lib/engine/     settle-goals, settle-lines, replay, stage (the older ladder, stat-model and pipeline/* stay only for the backtests)
   |
src/lib/data/       external data: football-data.org, the-odds-api, cache, fuzzy team matching
src/lib/research/   Tavily client (swappable in one place)
   |
src/lib/config.ts   the only reader of process.env

src/lib/*.ts        app-side reads and pure helpers (run-data, v6-stats, public-stats, auth-user, run-state, manual-runs, format)
src/app/            Next.js routes and API handlers
src/components/     UI
```

Rules that keep this honest:

- Pure modules never import I/O. `v6/devig.ts`, `v6/consensus.ts`, `v6/picks.ts`, `settle-goals.ts`, `v6-stats.ts`, `manual-runs.ts` and `stage.ts` have no network, database or `server-only` imports, so they are unit-testable without stubs.
- Anything that can see the service-role key imports `server-only`. The runner stubs that marker so the same modules work in plain Node.
- One module reads the environment (`config.ts`).
- Browser code never imports `run-data.ts`, `run-state.ts`, `settle-lines.ts` or the admin Supabase client.

## Lifecycle of a run

```
GitHub event (cron or dispatch)
  -> apex-run.yml  -> scripts/run-apex.ts
       insert runs row (status running, is_test = not (GITHUB_ACTIONS or APEX_REAL_RUN))
       S1 scan -> S2 odds (one call per league) -> S3 consensus and S4 picks (code)
       -> info picks if fewer than 5 -> S6 news flags (picks only, EDGE first) -> S7 Claude read (top 10)
       -> persist matches and lines -> runs.status = completed, engine = v6 -> email
  on any thrown error: runs.status = failed, failure email naming the stage
  if the job is killed or cancelled: close-run.ts marks the orphaned row failed and emails
```

States of `runs.status`: `running`, `completed`, `failed`. The app treats a `running` row older than 90 minutes as dead, not live, so a hard-killed job cannot block the Run button forever.

States of `manual_runs.status`: `queued` (created by the button), `started` (claimed by the queue workflow, or dispatched directly), `done` (the run linked itself and finished). A request nobody claims within 45 minutes is ignored by both the page and the queue.

## Invariants

| Invariant | Where it is enforced |
|---|---|
| Every chance is in 0..1 and each book's complete market sums to 1 after de-vig | `v6/devig.ts`, `v6/consensus.ts`, tests |
| Only EDGE gets a stake, and the read or the news never changes it | `v6/picks.ts` (`stakePct`), `v6/run.ts` |
| One pick per match, none of draws, quarter-line handicaps or other totals | `v6/picks.ts` (`ruleAPick`) |
| A news flag without a source link is dropped | `v6/news.ts` |
| A line is counted once in the track record however many runs contain it | `dedupeFixtures()` (v6) and `dedupeLatest()`, and a unique `line_id` on `global_track_record` |
| Development data never reaches public numbers | `runs.is_test`, filtered in settlement, `getSettledLines()` and the public record |
| Browser roles cannot write any table | revoked grants, recorded in `supabase/migrations/` |
| No more than 2 manual runs in a rolling 7 days | check, insert, re-count and roll back in `POST /api/run` |
| Tests never spend a paid call | replay mode, stubbed `fetch`, CLAUDE.md rule 8 |

## Failure modes

| Dependency | Failure | Result |
|---|---|---|
| football-data.org | one league fails | noted in the run, other leagues continue |
| football-data.org | every league fails | the only run-ending outage: failed row, failure email |
| the-odds-api | league call fails or credits spent | that league runs without odds, labelled |
| the-odds-api | monthly forecast over 450 | extra markets stop, the run continues |
| Tavily | no key, no credits, no pages | the match gets no news flags, labelled `no news check` |
| Gemini | 503 or 429 | retry or skip the model, then no flags |
| Claude | invalid reply or error | one retry, then a code-made note, labelled `code read`; an EDGE stake is unaffected |
| Supabase cache | read or write fails | ignored, never fails a run |
| Resend | send fails | the job exits non-zero so the run does not look green |
| GitHub job | killed at 60 minutes | `close-run.ts` closes the row and sends a failure email |

## Data model

See the README for the table list. Notes a maintainer needs:

- `lines` is the largest table (about 10,000 rows per run). Indexes: `(run_id, rank_in_match)`, `(match_id)`, and a partial index on unsettled rows. Reads over 1000 rows must use `pageAll()`.
- `odds_snapshots` (v5 only) is keyed by football-data fixture id, not by run, so line movement works across runs.
- Result values are `win`, `loss`, `push`, `void`. A `push` returns the stake; `void` is for postponed or cancelled matches.
- `runs.summary` carries notes, counts and real usage: Claude tokens and model, Gemini tokens and models used, Tavily credits, odds credits (base, extras, left).

## Replay mode

`src/lib/engine/replay.ts` holds the loaded fixtures. The fetchers check `replayData()` first. The run script sets a fixed clock from the fixture capture time and turns off email; saving needs `--save`. Claude and news answers come from fixtures when they exist, otherwise the code fallback is used. The odds fixture is a trimmed recording, so a replay shows `few bookmakers` labels: that is the fixture, not the engine.

## Speed and updates

`vercel.json` pins functions to Frankfurt, next to the Supabase database. `proxy.ts` and `auth-user.ts` verify the sign-in token with `getClaims` (local check on asymmetric keys). The v6 record is cached for two minutes in `public-stats.ts`. `UpdateWatcher` reloads an open page once when `/api/version` reports a newer build.

## Security boundary summary

```
browser (anon / authenticated)  -> SELECT only, filtered by RLS
Next.js server routes           -> service role, only after getRole() === 'admin' for admin data
GitHub Actions runner           -> service role, secrets from repository secrets
queue workflow                  -> service role (Supabase REST) + GitHub's built-in token (actions: write)
```

No personal access token is stored anywhere for the Run button to work.
