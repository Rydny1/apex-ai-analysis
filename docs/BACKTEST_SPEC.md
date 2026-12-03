# APEX backtest spec

Written 2026-12-02, updated same day. Agreed with Rydny. This file is the rulebook for the backtest. The pass marks
in section 6 are fixed before any run and must not be changed by whoever builds the backtest.

## 0. Fixes first (before building the backtest)

1. **Drop Brazil Serie A** (`BSA`) from `config.leagues` and the odds key map. The odds API covers
   too few of its games.
2. **Drop fouls and cards** everywhere: ladder lines, research extraction, settlement, UI.
   Corners and shots on target stay for now. The backtest decides their future.
3. **Stakes in money, not units.** Add a `bankroll` setting the admin edits in the app (any amount,
   no fixed default assumption; seed it with 100 only so the field is not empty). Every stake is a %
   of the bankroll and is shown as both, for example `€10 (2%)` on a €500 bankroll. Remove the word
   "unit" from the app and the email.
4. Update `docs/APEX_V5_SPEC.md` so it matches these four fixes, and say so at the top of section 2.

Test these with unit tests and `--fixtures` only. No paid calls.

## 1. Goal

Answer with real past data, before more money is risked:
- When APEX says X%, does it happen X% of the time?
- Does blending with the bookie help, and with what weight per market?
- Which pick rule makes money: highest chance, or the 1.45 to 2.00 band with best profit per euro?
- Do corners and shots on target work, or are they noise?
- Which data-based "soft factor proxies" (section 4) add anything?

## 2. Data

- Source: Football-Data.co.uk free CSV files. Download once, save to `backtest/data/raw/` with a
  checksum list (`backtest/data/raw/CHECKSUMS.txt`). Never re-download during experiments.
- Leagues (APEX leagues that exist in the files): Premier League `E0`, Championship `E1`,
  Bundesliga `D1`, Serie A `I1`, La Liga `SP1`, Ligue 1 `F1`, Eredivisie `N1`, Primeira Liga `P1`.
  Champions League is not in these files: note it as "not backtested" in the report.
- Seasons (Rydny's choice: 2022/23 to now, about 11,000 matches):
  - `2022/23`: **warm-up only.** See "What warm-up means" below. No bets, no scoring.
  - `2023/24`, `2024/25`: **tuning seasons.** All experiments run here, and every result must
    hold in both seasons, not just one.
  - `2025/26`: **locked test season.** Run once at the end (section 5).
  - `2026/27` so far: **bonus forward check**, run once together with the locked season.
  - Nothing before 2022/23 is downloaded or used.
- **What warm-up means:** the ratings model learns each team's attack and defence from past
  matches. On the first day of the first tuning season it needs history to start from, otherwise
  every team looks the same and the first months of predictions are junk that would drag the
  results down unfairly. So `2022/23` is only fed in as history. Nothing is predicted or scored on
  it. Promoted teams with no history start from a league-wide "promoted team" rating.
- Columns to use (verify names in the files' notes, they vary by season): results, half-time
  results, shots on target, corners, referee, pre-match odds (Bet365 or market average) for 1X2,
  over/under 2.5 and Asian handicap, Pinnacle closing odds. Corner odds only if present.
- Prices for profit = pre-match odds (closest to what Rydny can actually get). Pinnacle closing
  odds = benchmark only (accuracy comparison and "did we beat the final price").
- Markets without odds in the files (BTTS, team totals, corners lines): test **accuracy only**,
  not profit, and say so.

## 3. Sandbox rules (hard rules)

1. Everything lives in `backtest/`. The backtest imports the real engine maths from
   `src/lib/engine/` (same code as live). It never writes to `src/` except through a normal,
   tested change to a shared function, logged in the experiment log.
2. **No keys, no network** after the one-time download. The backtest script starts with a cleared
   environment and refuses to run if it finds `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`,
   `TAVILY_API_KEY`, `ODDS_API_KEY` or a Supabase key in its env. No Supabase reads or writes.
   Results go to local files only (`backtest/results/`).
3. **No peeking.** Every prediction is built with an `asOf` = kickoff time, and the data store
   only returns matches that finished strictly before it. Add a leak test: insert a fake future
   match with an absurd score and assert that no prediction changes.
4. **Locked season guard.** `2025/26` and `2026/27` files are only loaded by
   `npm run backtest -- --final`. That command can run once: it writes `backtest/FINAL_LOCK` with
   the timestamp and a hash of the code. A second `--final` run is refused, with one exception
   (approved by Rydny 2026-12-03): if a bug is found after `--final`, it is fixed and the final run
   is repeated once. Both results are then reported side by side, and the re-run is logged.
5. **One change per experiment.** Every run appends one row to `backtest/EXPERIMENTS.md`: number,
   date, the one thing changed, settings, all section 6 numbers. Max 60 experiments on the tuning
   seasons. If the cap is hit, stop and report.
6. **Too good = bug.** If any experiment beats the Pinnacle closing odds on accuracy by a clear margin, or shows profit per euro staked (ROI) above +10% over 300+ bets, stop and look for a leak before continuing. Bankroll growth over a whole season is NOT the trigger. (Wording fixed 2026-12-03, approved by Rydny.)
7. Same random seed everywhere. Re-running an experiment must give the same numbers.

## 4. What to test, in order (one at a time)

1. **Baselines first:** (a) bookie only (de-vigged pre-match odds), (b) Pinnacle closing only,
   (c) the current APEX v5 model as built. Everything else is compared to these.
2. **Team ratings model:** attack and defence rating per team from all past matches, older games
   counting less (fading weight, tune the half-life between 60 and 365 days), home advantage per
   league, Dixon-Coles low-score correction for goals. Same rating idea for shots on target and
   corners (count models, negative binomial).
3. **Blend weight with the bookie:** learn it per market group on the tuning season (simple
   logistic blend of the two log-odds), instead of the fixed 0.6.
4. **Pick rules:** (a) highest chance with odds >= 1.25 (current), (b) odds 1.45 to 2.00, chance
   >= 60%, best profit per euro, (c) safe list: odds 1.20 to 1.45, chance >= 80%.
5. **Soft factor proxies from data** (the parts of "soft factors" that the files can measure):
   rest days and fixture congestion, table situation late in the season (title, Europe,
   relegation, nothing to play for), recent form beyond the ratings, referee cards and corners
   tendency (corners only). Keep a proxy only if it improves accuracy on the tuning season.
   Injuries, morale and news cannot be backtested: they get judged by live tracking later.
6. **Staking:** starting bankroll 100 (the number does not matter, results are reported as %).
   Compare flat 2% of the starting bankroll per bet vs quarter Kelly capped at 2% of the current
   bankroll. Report % growth, worst losing run, and worst drop from a high point.
7. **Accumulators:** simulate the 4-leg slip (different matches, from rule 4b) and a 10-leg slip
   from the safe list. Report how often they won and profit per euro.

## 4b. Independent reviewer

A second agent checks the work, like peer review. It is defined in
`.claude/agents/backtest-reviewer.md` and is read-only: it never edits code or results.
It is called at milestones, not on a timer. Call it at these 4 checkpoints, plus any time a result
surprises you (a big jump in profit or accuracy from one change). Paste its verdict into
`backtest/REVIEWS.md`, and fix anything it marks BLOCKER before moving on:
1. After the data download and the no-peeking leak test pass.
2. After every 15 experiments.
3. Before the `--final` run (checks the frozen settings and that the locked seasons were never
   touched).
4. On the finished report (every claim matches a number in `backtest/results/`).
If you disagree with a BLOCKER, write why in `REVIEWS.md` and ask the reviewer again. Two
disagreements on the same point = stop and leave it for Rydny.

## 4c. Decisions without Rydny (added 2026-12-03, approved by Rydny)

Rydny does not answer questions during the backtest. Every decision goes to a separate subagent,
`apex-lead` (`.claude/agents/apex-lead.md`, a senior quant lead, read-only). It decides, the builder
carries it out, and the builder logs each one in `backtest/DECISIONS.md` (question, options,
decision, reason). Two reviewer disagreements on the same point also go to the lead.

The lead may decide anything EXCEPT these four, which are the only things allowed to stop the work:
1. Changing the section 6 pass marks.
2. Loosening a guard without the reviewer confirming there is no leak.
3. Re-running the locked seasons (one exception: a bug found after `--final` is fixed and re-run
   once, both results reported side by side).
4. Adding a paid service, or deleting real data.

## 5. Final run

When tuning is done: freeze the chosen settings, write them in `backtest/FINAL_SETTINGS.md`, then
run `--final` once on `2025/26` and `2026/27` so far. Report those numbers as the real result.

## 6. Pass marks (fixed now, do not change)

| Measure | Pass |
|---|---|
| Calibration | Each 10-point probability band with 100+ bets within 3 points of the real hit rate |
| Accuracy vs bookie | APEX blend has a better (lower) log loss than the de-vigged pre-match odds alone |
| Profit, main markets | Above 0% on the locked season, 300+ bets, with the chosen pick rule |
| Beating the final price | Average pick odds higher than Pinnacle closing odds for the same pick |
| Corners / shots on target | Calibration pass on the tuning AND locked season, or they are dropped |

A fail is a valid result. Report it plainly.

## 7. Report (`docs/BACKTEST_REPORT.md`)

Plain words, no jargon, tables over paragraphs. Must contain:
1. One-paragraph verdict: does APEX work, on what, and how sure are we.
2. Every pass mark from section 6: pass or fail, with the number.
3. What worked, what did not, ranked by money impact.
4. Calibration table and profit table per market and per odds band.
5. Bankroll growth for both staking methods as % over the period, worst losing run, and
   **charts** saved as PNG in `docs/images/backtest/` and shown in the report: bankroll over time,
   calibration (predicted vs real), profit by market and by odds band. Also save the chart data as
   JSON in `backtest/results/dashboard/` so the app can show it later.
6. Accumulator results.
7. Limits: what could not be tested (Champions League, injuries, news, morale, markets without
   odds) and why.
8. Recommended changes to the live APEX, ranked, each with its expected effect. **Do not apply
   them.** Rydny decides.
9. The full experiment log summary and how to re-run everything.
