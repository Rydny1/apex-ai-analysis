# Architecture

The README says what APEX does. This document says how it holds together: the layers and which way dependencies point, the invariants the code relies on, the life of one run from trigger to email, and exactly what happens when each outside service fails.

## Layers and the direction of dependencies

```
scripts/            entry points (run-apex, settle, close-run, claim-manual-run, make-fixtures)
   |
src/lib/engine/     orchestration (run.ts) over pure modules (ladder, stat-model, pipeline/*, verdicts, settle-goals)
   |
src/lib/data/       external data: football-data.org, the-odds-api, cache, fuzzy team matching
src/lib/research/   Tavily client (swappable in one place)
   |
src/lib/config.ts   the only reader of process.env

src/lib/*.ts        app-side reads and pure helpers (run-data, run-state, line-stats, manual-runs, format)
src/app/            Next.js routes and API handlers
src/components/     UI
```

Rules that keep this honest:

- Pure modules never import I/O. `ladder.ts`, `pipeline/*`, `settle-goals.ts`, `line-stats.ts`, `verdicts.ts`, `manual-runs.ts` and `stage.ts` have no network, database or `server-only` imports, so they are unit-testable without stubs.
- Anything that can see the service-role key imports `server-only`. The runner stubs that marker so the same modules work in plain Node.
- One module reads the environment (`config.ts`).
- Browser code never imports `run-data.ts`, `run-state.ts`, `settle-lines.ts` or the admin Supabase client.

## Lifecycle of a run

```
GitHub event (cron or dispatch)
  -> apex-run.yml  -> scripts/run-apex.ts
       insert runs row (status running, is_test = not GITHUB_ACTIONS)
       S1 scan -> S2 odds -> baselines -> preliminary ladder on API data -> rank
       -> S3 research (top 15 matches) -> baselines again -> soft factors
       -> final ladder for all fixtures -> extra odds markets (top 10) -> S5 verdicts
       -> persist matches, lines, odds snapshots -> runs.status = completed -> email
  on any thrown error: runs.status = failed, failure email naming the stage
  if the job is killed or cancelled: close-run.ts marks the orphaned row failed and emails
```

States of `runs.status`: `running`, `completed`, `failed`. The app treats a `running` row older than 90 minutes as dead, not live, so a hard-killed job cannot block the Run button forever.

States of `manual_runs.status`: `queued` (created by the button), `started` (claimed by the queue workflow, or dispatched directly), `done` (the run linked itself and finished). A request nobody claims within 45 minutes is ignored by both the page and the queue.

## Invariants

| Invariant | Where it is enforced |
|---|---|
| Every probability is in 0..1 and every two-sided market sums to 1 | `ladder.ts`, covered by the ladder and replay tests |
| A BET always has a shown tier and a bookmaker price | `gateVerdict()` (Claude) and `autoVerdict()` (rules) |
| Soft factors move a rate by at most 12% | `shiftsFromSoftFactors()` |
| A line is counted once in the track record however many runs contain it | `dedupeLatest()`, and a unique `line_id` on `global_track_record` |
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
| Tavily | no key, no credits, no pages | that match runs on API data, labelled `no research` |
| Gemini | 503 | retry after 30 s and 2 min, then the next model |
| Gemini | 429 | no waiting, the model is skipped for the rest of the run |
| Gemini | every model fails for a match | Claude fallback soft-factor read, within the 15-call cap |
| Claude | invalid reply or error | one retry, then the code verdict, labelled |
| Claude | verdict on a tracked or unpriced line | converted to SKIP with the reason |
| Supabase cache | read or write fails | ignored, never fails a run |
| Resend | send fails | the job exits non-zero so the run does not look green |
| GitHub job | killed at 60 minutes | `close-run.ts` closes the row and sends a failure email |

## Data model

See the README for the table list. Notes a maintainer needs:

- `lines` is the largest table (about 10,000 rows per run). Indexes: `(run_id, rank_in_match)`, `(match_id)`, and a partial index on unsettled rows. Reads over 1000 rows must use `pageAll()`.
- `odds_snapshots` is keyed by football-data fixture id, not by run, so line movement works across runs.
- Result values are `win`, `loss`, `push`, `void`. A `push` returns the stake; `void` is for postponed or cancelled matches.
- `runs.summary` carries notes, counts and real usage: Claude tokens and model, Gemini tokens and models used, Tavily credits, odds credits (base, extras, left).

## Replay mode

`src/lib/engine/replay.ts` holds the loaded fixtures. `fetchMatches`, `fetchLeagueTables`, `fetchLeagueEvents` and `fetchEventMarkets` check `replayData()` first. The run script sets a fixed clock from the fixture capture time, turns off saving and email, and the verdict stage answers from `claude.json` (still passed through `gateVerdict()`), so the full pipeline, including the gates, runs offline in a few seconds.

## Security boundary summary

```
browser (anon / authenticated)  -> SELECT only, filtered by RLS
Next.js server routes           -> service role, only after getRole() === 'admin' for admin data
GitHub Actions runner           -> service role, secrets from repository secrets
queue workflow                  -> service role (Supabase REST) + GitHub's built-in token (actions: write)
```

No personal access token is stored anywhere for the Run button to work.
