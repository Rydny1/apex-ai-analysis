# APEX backtest 2 spec

Written 2026-12-06. Replaces the earlier backtest 2 draft. Agreed with Rydny. Base rules from
`docs/BACKTEST_SPEC.md` apply (sandbox, no keys, no network after download, no peeking, one change
per experiment, logging, reviewer and lead). Do not ask Rydny anything.

## 1. Goal

Decide every **[B2]** item in `docs/APEX_V6_SPEC.md`:
1. The favourite correction numbers per market.
2. Which soft-factor tags are real and worth money.
3. Which edges go on the EDGE list (Portugal big 3 first).
4. Whether lower leagues earn a place.
5. Slips: only from EDGE picks, which size (2 or 3 legs).
6. Staking: flat % vs quarter Kelly.
Then run one bounded Lab cycle (section 7) to look for more.

## Order of work (step by step)

1. Copy `docs/agents/lab-researcher.md` to `.claude/agents/`. Read this file, `docs/BACKTEST_SPEC.md`
   (base rules) and `docs/APEX_V6_SPEC.md`.
2. Download all data once with checksums (section 2).
3. Write `backtest/TAGS.md` with each tag's expected direction. Reviewer milestone 1.
4. Build the engine (section 3) and run it on top leagues. Then lower leagues.
5. Test the tags (section 4). Reviewer milestone 2.
6. Test the EDGE list (section 5), slips and staking (section 6).
7. Run the Lab cycle (section 7). Reviewer every 20 ideas.
8. Write `docs/BACKTEST_2_REPORT.md` and `docs/V6_PROPOSAL.md`. Reviewer final check.
9. **STOP and wait for Rydny's approval.** Do not build v6 before that.

## 2. Data

- Football-Data.co.uk CSV files, downloaded once with checksums.
- APEX leagues: E0, E1, SP1, I1, D1, F1, N1, P1. Lower leagues: E2, E3, SC0, SC1, D2, I2, SP2, F2,
  B1, G1, T1.
- Seasons:
  - `2016/17` to `2018/19` + `2021/22`: **tuning**.
  - `2019/20` and `2020/21`: **excluded** (empty stadiums changed home advantage).
  - `2022/23` to `2024/25`: **validation**. Every result must hold here too.
  - `2025/26` and `2026/27` so far: **already opened once in backtest 1**, so they are not a clean
    test. Report results on them, labelled "seen before", never decisive.
  - **The real final test is live results of the EDGE list** (APEX v6 sections 5 and 6).
- Prices: market average pre-match odds for profit. Pinnacle closing only as a benchmark.

## 3. The engine to test (same as APEX v6 S3 to S6)

1. Power de-vig of the bookie's odds.
2. Favourite correction per market group (match result, over/under, Asian handicap), learned on
   tuning seasons only.
3. Proven tags (section 4).
4. Tiers: T1 80%+, T2 70-80%. One pick per match: the most likely line that beats break-even.
5. Report per tier: picks per week, stated % vs real %, hit rate, average odds, profit per euro,
   longest losing run.

## 4. Soft-factor tags

Write each tag with its expected direction in `backtest/TAGS.md` before running.

Table-based (from a running league table): title race, Europe race, relegation fight, nothing to
play for, relegation six-pointer, final matchday. Schedule-based: short rest vs rested opponent,
3 games in 7 days, after a long break (12+ days). Other: derby (fixed list per league), promoted
team first 8 games, losing streak 3+, winning streak 5+, strong home favourite.
Extra if a free source works (skip with a reason if not): played in Europe 2-4 days before,
Europe match 2-4 days after, new manager first 5 games, top scorer missing, first-choice keeper
missing.

Judge each tag on goal difference and total goals against the odds' expectations, and on its own
bets. A tag passes only if: same direction as written, in tuning AND validation, and big enough
to matter (after halving its size for safety). Starting candidates from the chat lab: six-pointer
(fewer goals), derby (fewer goals), promoted early (overrated), final day (more goals).

## 5. EDGE list candidates

1. **Portugal big 3** (Benfica, Porto, Sporting) as favourites at odds <=1.45. Singles, doubles and
   trebles in the same run window.
2. Any league + favourite-odds band that is positive in tuning AND validation (scan all leagues,
   expect some by luck, so the rising bar from APEX v6 section 8 applies).
3. Lower leagues: the full engine run on them, compared side by side with top leagues.

## 6. Slips and staking

- Slips only from EDGE picks, 2 and 3 legs, different matches, built per run (Tuesday window and
  Friday window). Compare with the same legs as singles.
- Staking: flat (1-2% by tier) vs quarter Kelly capped at 2%, with the caps (6% per run, stop
  week at -10%). Report % growth, worst drop, longest losing run.

## 7. One Lab cycle (closed loop)

After sections 3 to 6, run one Lab cycle exactly as APEX v6 section 8:
- `lab-researcher` proposes the next idea, builder tests it, reviewer checks it, lead decides.
- No limit on boldness: unusual ideas are welcome. The only limit is proof.
- Stop at 80 ideas, 20 hours, or 10 ideas in a row with no gain on validation.
- Rising bar: later ideas need a bigger gain.
- Max 3 new edges out. Each must win in tuning and validation and pass the reviewer.
- Log every idea in `backtest/LAB.md`: idea, reason, result, kept or killed.

## 8. Report: `docs/BACKTEST_2_REPORT.md`

Plain words, verdict first, hit rate always next to profit, charts in `docs/images/backtest2/`,
chart data as JSON in `backtest/results/dashboard/`.
1. Verdict.
2. Every **[B2]** decision for APEX v6, with the number behind it.
3. Tier table: picks per week, stated vs real %, hit rate, odds, profit.
4. Tags: passed or failed, and why.
5. EDGE list: each edge with hit rate, profit, per season.
6. Slips vs singles. Staking comparison.
7. Lab log summary: ideas tried, kept, killed.
8. What could not be tested and why.
Also write `docs/V6_PROPOSAL.md`: the exact changes to APEX v6, each with the number that
justifies it. Recommend, do not apply. Wait for Rydny's approval.
