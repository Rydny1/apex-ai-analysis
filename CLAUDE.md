# CLAUDE.md - how to work on APEX

APEX is Rydny's football prediction system. Next.js on Vercel, Supabase (auth, Postgres, RLS),
GitHub Actions as the run engine, Gemini for research, Claude for judgment, Resend for email.

The build plan lives in `docs/APEX_V5_SPEC.md`. Read it fully before writing code. Build phase by
phase. Do not start a phase until the one before it meets its "done" check.

## The one rule that matters

**Results over everything.** The last version looked great on paper and produced zero picks in
practice. A feature that does not end up as a pick in the email does not count. Before you say
something is done, run it for real and show the output.

## Rules

1. **Nothing blocks.** Missing data, a failed API call or a chaotic match never kills a match or a
   run. It lowers confidence, adds a label, and the run carries on. Only a total data outage may end
   a run, and even then it saves and emails what it has.
2. **Code does the maths, AI does the reading.** Probabilities, averages, de-vigging, ranking,
   tiers: plain TypeScript with unit tests. Gemini finds raw numbers and news. Claude judges.
   Never ask a model for a number that code can compute.
3. **Validate every model response** with Zod before it touches the pipeline. Bad JSON = retry once,
   then fall back and label it. Never crash.
4. **Ask Rydny before** adding any paid service, changing the stack, or deleting data.
5. **Secrets** live in `.env.local`, Vercel env and GitHub secrets only. Never in client code, logs,
   commits or chat. The service-role key is used only in the runner and server routes.
6. **Ship-safe** applies to everything: RLS on every table, server-side auth on every route, rate
   limits and AI spend caps, input validation, indexes on columns you filter by, no N+1 queries,
   failure monitoring.
7. **Tests:** `npm test` (vitest) must pass. Every maths function gets a test with a hand-checked
   number.
8. **No paid test runs while building.** Claude, the odds API (500 credits/month) and Tavily
   (1,000/month) all cost money or limited credits. While building, test with saved responses:
   record one real response per API into `tests/fixtures/` once, then replay them
   (`--fixtures` flag on the run script). Only one real, paid run at the very end, after
   everything is built. Need another real run before that? Ask Rydny first.
9. **Commits:** small, one idea each, clear message.

## Talking to Rydny

- Plain, short, simple words. No jargon. Tables and bullets over paragraphs.
- Never use long dashes (em or en). Short hyphens only.
- Pick one option and defend it. Name the trade-off. Push back when he is wrong.
- Do not re-explain the APEX architecture back to him.
- Wrong numbers have cost him before: check API limits, prices and model ids live, never from memory.

## Design rules (app and email)

- Colours live as tokens in `src/app/globals.css`. Never hardcode a hex in a component.
- Palette (final, set 2026-11-29): dark green and white. Three greens: dark green surfaces
  (`--bg-canvas/elevated/inset`), the normal green `--accent` (BET, wins, links, progress) and
  neon lemon-green `--neon` as a quiet third colour (thin lines, soft glows, the live dot, the T1
  badge). Neon is a garnish, never a fill and never body text. Amber and red only for warnings
  and losses. Cards and controls have an 8px radius.
- Copy voice: specific and true. Numbers over adjectives, a headline that carries the news, no
  claim the code does not back.
- Fonts already loaded: Inter (body), Fraunces (headings), JetBrains Mono (numbers, odds, %).
- Apple-like restraint: real typography, lots of space. A small set of accent colours, each with one clear job (see spec section 10).
- Banned: purple gradients, glassmorphism, emoji in the UI, generic three-card grids, stock
  "AI dashboard" look, decorative motion that slows reading.
- Numbers are the product. Make %, odds and BET/SKIP the easiest things to read on the page.
