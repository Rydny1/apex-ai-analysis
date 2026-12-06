# V6 proposal (recommend only, nothing applied)

Source: `docs/BACKTEST_2_REPORT.md`. Spec sections refer to `docs/APEX_V6_SPEC.md`. These are the decisions apex-lead made. Rydny approves before any build.

## Headline
The bookmaker's price is the best chance estimate APEX has. v6 should trust it, stake only one small unproven edge (1% per bet, live from run one, judged at 60 settled bets), and show everything else as information.

## Changes

| # | Spec part | Change | Number behind it |
|---|---|---|---|
| 1 | S3 chance engine | **No favourite correction.** Power de-vig only. Drop the logistic recalibration. | Log-loss gain 0.0005 at most, too small to matter, negative for some groups on validation and seen. Stated vs real in 70-80% band: 74.2% vs 74.6% (validation). 80-90%: 84.0% vs 83.8%. |
| 2 | S4 tags | **Tag list empty.** Keep the pass-through code, ship no tag. A tag enters only after a Lab cycle proves it. | 0 of 14 pass. Derby came closest: bet edge +6.6 / +12.1 ROI points, tuning z 1.3 (needs 2). |
| 3 | S6 EDGE list | **One entry: Portugal big 3 (Benfica, Porto, Sporting) as 1X2 favourites at odds 1.45 or less.** No practice mode: live from run one at 1%, judged at 60 settled bets (roughly 6 months at about 2.2 bets a week, estimated from about 71 bets a season). The ROI error on 13 bets is about 13 points, so only the 60-bet count can judge it. | Hit rate 84.3% / 82.4% / 84.3% (tuning / validation / seen), ROI +5.7% / +1.7% / +4.6%, z 2.0 / 0.5 / 1.0. 0 of 318 scan cells pass. Fragile: price is no better than Pinnacle close. |
| 4 | Leagues | **Lower leagues out.** Top 8 only. | Rule A lower: hit 80.9% / 82.8%, ROI -0.7% / +1.6%, z -0.3 / 0.7. Only 0.4 picks a week in seen. |
| 5 | S8 slips | **Not built.** Revisit in a Lab cycle once the EDGE holds up live. | Validation treble: slip hit rate 64.4%, ROI +24.9%, vs legs as singles hit 84.4%, ROI +4.6% (luck). Doubles: hit 70.3%, ROI +2.8% vs singles hit 84.5%, ROI +1.9%. |
| 6 | Staking | **Flat. 1% of bankroll per EDGE pick, from run one, until 60 settled EDGE bets.** T1/T2 picks get 0%, never a real stake. Keep the 6% cap per window. | EDGE flat (hit rate 84.3% / 82.4% / 84.3%): growth +36.6% / +6.4% / +9.8%, worst drop 8.2% / 14.7% / 9.6%. T1/T2 flat (hit rate 81.1%): -20.2% growth, 25.5% worst drop (tuning). Kelly vs flat is untested (cap binds). |
| 7 | T1/T2 picks | **Information only.** Published, tracked, settled, labelled "no stake". Never feed slips. | Hit rate about 80% with ROI about 0%: honest chances, no money edge. |

## Build notes
- Show hit rate beside profit everywhere.
- The live price source must be fixed before the first run. The bookie margin rose from about 5% to 6.7-6.8% in the newest data, and rule A found 5 top-league picks (23 lower-league) in two seasons. Whichever source v6 uses decides whether T1/T2 appear at all. If it leaves few or no T1/T2 picks, still show the top ones each run as information.
- Do not rely on the -10% week stop as protection. With the 6% window cap it cannot trigger. Keep it as a guard but do not credit it.
- Add the Lab rule from D7: reject any idea with under 100 tuning bets.
- No practice mode (Rydny's decision, 2026-12-06). The EDGE list is judged at 60 settled bets. At about 13 bets per 6 weeks that is roughly 6 months. Write the judging marks (hit rate and profit against the backtest numbers) before bet 1.
- Save the news-check flags (injury, rotation, off-pitch trouble, with source) and the result for every T1/T2 pick, for the January Lab.

## Not recommended
Slips, Kelly, lower leagues, any tag, any correction, any claim that big 3 is proven.
