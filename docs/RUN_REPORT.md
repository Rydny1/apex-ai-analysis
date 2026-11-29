# APEX v5 run report

Written 2026-11-29 after the first real GitHub run, and updated the same day after the follow-up changes listed under "Changes after the run". Plain facts, short.

## Summary

| Item | State |
|---|---|
| Phase 1 Engine (S1-S7) | Done. Tested on saved responses (`--fixtures`) and one real run |
| Phase 2 Automation + email | Done. Workflow ran on GitHub, email sent to your inbox |
| Phase 3 App wired + deployed | Done. Live at https://apex-ai-analysis.vercel.app |
| Phase 4 Design revamp | Done. Light warm palette, four accent colours, one job each |
| Phase 5 Calibration tuning | Not started on purpose (needs about 200 settled lines) |
| Tests | 146 pass, `tsc` and lint clean |
| Real run | GitHub run 46224521815, success, 1 run saved (`is_test = false`) |

## What was built

- **Engine** (`scripts/run-apex.ts`, `src/lib/engine/`): scan 10 leagues, odds with fuzzy team matching, research (Tavily finds pages, Gemini reads them and also scores soft factors), stat models (shrinkage, Poisson grid, negative binomial), a 172-line market ladder per match blended with the bookmaker, Claude verdict for the top 10 only, rule-made "auto verdict" for the rest.
- **Automation**: `apex-run.yml` (Tue and Fri 06:00 UTC + manual), `settle.yml` (daily, settles goals markets from final scores), failure close-out step, Resend email (BET first, then SKIP with reasons, then what was missing).
- **App**: `/run` (schedule, "N of 2 left", Run now, live progress, latest BET cards), `/results/[runId]` (BET, SKIP, every match with research and soft factors), full ladder page per match, `/history`, `/tracking` (public record plus admin calibration by market group), guest demo.
- **Safety**: admin-only run pages, 2-per-7-days manual cap, browser roles have no write grants, profiles can only be written by the server, odds budget guard, cost caps, research time budget, replay mode so tests never spend credits.
- **Two lead reviews** by a separate agent: `docs/LEAD_REVIEW_1.md` and `docs/LEAD_REVIEW_2.md`. All blockers and high findings were fixed except the ones listed under "Open".

## The real run (a7eb571b, 29 Nov)

| Number | Value |
|---|---|
| Fixtures scanned and priced | 60 matches, 10,320 lines (172 per match) |
| With bookmaker odds | 49 (11 Brazilian fixtures had no odds event) |
| With research | **5 of 15 attempted** |
| BET / SKIP | 7 / 53 |
| Claude | 15 calls, about $0.17 (18,278 in, 5,686 out, cached 8,200). Cap was 15, so it hit the cap |
| Gemini | free tier, 12 calls, 34k in, 10k out, only `gemini-3.5-flash` answered |
| Tavily | 44 credits |
| Odds API | 40 credits (27 base + 13 extras), 194 left this month |

### The 7 BET picks

| Match | Line | Final | Odds | Break-even | Stake |
|---|---|---|---|---|---|
| Brentford v Arsenal | Brentford +1.5 | 81.7% | 1.32 | 75.8% | 1.5u |
| Roma v Monza | Over 2.5 goals | 79.7% | 1.33 | 75.2% | 1.5u |
| Crystal Palace v Hull | Hull +1 (push refunds) | 78.4% | 1.51 | 66.2% | 1.5u |
| EC Vitoria v Santos | Vitoria +1 (push refunds) | 78.8% | 1.29 | 77.5% | 1u |
| Feyenoord v Ajax | Over 2.5 goals | 77.4% | 1.38 | 72.5% | 1u |
| ADO Den Haag v Utrecht | Over 2.5 goals | 73.6% | 1.62 | 61.7% | 1.5u |
| Hoffenheim v Augsburg | Over 2.5 goals | 76.6% | 1.32 | 75.8% | 1u |

All are priced. Several edges are small (1 to 5 points over break-even): the stakes and Claude's "case against" lines say so. Read them as model estimates, not tips. The full list with reasons is in the email and on `/results/a7eb571b-8123-463a-96ce-2aeaeb68b6d1`.

## What failed or is labelled

| Issue | Detail | Status |
|---|---|---|
| Research failed for 10 of 15 matches | Each said "every Gemini model failed". Most likely the free tier's per-minute quota (429): three matches were researched at once and the 429 rule blocks a model for the rest of the run. Only `gemini-3.5-flash` ever answered | Changed after the run: research now goes one match at a time, and the error now says "out of quota". **Not re-tested live** (rule 8). First scheduled run will show if it is enough |
| 5 soft-factor reads came from Claude, not Gemini | That is the spec fallback, and it used part of the 15-call Claude cap | Expected to drop once research works |
| 11 Brazilian fixtures have no odds | The odds API lists only 6 Brazil events. Not a name-matching bug. These matches have unpriced lines, so they can never be a BET | By design |
| Early test runs | An accidental local run (research on) spent about 27 odds credits and some Tavily credits before the no-paid-test rule | Spent, flagged `is_test` |
| Corners, shots, cards, fouls | Priced in the ladder but **not settled** yet: the score does not contain them | Phase 5 / later |
| Public track record is empty | All earlier runs are flagged `is_test` on purpose, so the record starts with this real run | Fills as matches settle |

## Changes after the run

| Change | Detail |
|---|---|
| Run button fixed | It was disabled because Vercel had no `GITHUB_DISPATCH_TOKEN`. The only token available was the GitHub CLI login, which has full account access (`repo`, `delete_repo`, `workflow`), and I did not copy that into another service. The button now writes a `queued` row to `manual_runs`. `manual-queue.yml` checks the queue every 5 minutes, claims the oldest request atomically, and starts the run with GitHub's built-in token. A direct dispatch is still used when a token is set |
| Palette | Back to dark green and white. Three greens: dark green surfaces, the normal green for BET and wins, and neon lemon-green as a quiet third colour (thin lines, glows, the live dot, the T1 badge). Contrast of text tokens verified at 4.5:1 or better on the cards |
| Shape and spacing | Cards, tables, lists and controls have an 8px radius. The header carries a faint neon rule |
| Copy | Home, About, empty states, demo notice and tracking intro rewritten in a plain, specific voice. Several false statements removed (old stack versions, API-Football, closing-line value, a placeholder email address and LinkedIn link) |
| Docs | README rewritten for a senior developer; ARCHITECTURE rewritten; v4 documents marked historical; `.env.example` updated |

## What you need to do

| # | Action | Why |
|---|---|---|
| 1 | Nothing, for the Run button. It no longer needs a token | The button queues a request and the `manual-queue` workflow starts the run within about 5 minutes. A `GITHUB_DISPATCH_TOKEN` is now optional and only makes it instant |
| 2 | Decide about the schedule | The Tuesday 1 Dec 06:00 UTC cron will fire a second real run by itself (about 40 odds credits, about $0.17 Claude). Disable the workflow in GitHub if you do not want it yet |
| 3 | Check `APEX_EMAIL_TO` is the address of your Resend account | `onboarding@resend.dev` only delivers to the account owner. It worked for this run |
| 4 | Turn on leaked-password protection in Supabase Auth settings | Supabase advisor warning, a dashboard switch |
| 5 | Watch the credits | Odds API about 194 left this month (resets with the month). A run costs about 40 |

## Open items (not blocking)

- Settlement uses the full-time score, which can differ from 90 minutes in knockout matches (Champions League).
- `persist` is not one transaction: a crash mid-save can leave partial rows.
- Odds credit forecast ignores manual runs.
- A few contrast and test gaps from review 2 (listed in `docs/LEAD_REVIEW_2.md`).
- Gemini free tier sends prompts to Google for training. Only public football data goes in.

## How to test without spending

```powershell
npx tsx scripts/run-apex.ts --fixtures
npm test
```

`--fixtures` replays saved responses from `tests/fixtures/`. No paid call, no save, no email. The odds and Claude fixtures were rebuilt from rows already in Supabase, not raw API JSON.
