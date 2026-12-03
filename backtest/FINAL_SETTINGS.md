# Frozen settings for the single locked run (2025/26 and 2026/27 so far)

Frozen 2026-12-03, before the locked files were parsed. The machine-readable copy is `FINAL_SETTINGS.json`; the code
refuses to run if it differs from the experiment registry. `backtest/FINAL_LOCK` records the time, the git commit, a hash of
the code and one of these settings, and any header warnings about the locked files.

How the configurations were chosen (decisions D2 to D6 in `DECISIONS.md`): a configuration is frozen as "the candidate" only if
it has ROI above 0% with 300+ bets in BOTH tuning seasons and its average pick odds beat Pinnacle closing in both. **None
qualified.** The best two-season candidate, experiment 27, already failed one tuning season (ROI +3.9% in 2023/24,
-0.7% in 2024/25). It is frozen anyway as the honest candidate, and the report says so.

All four configurations run in the same single invocation. Nothing is tuned on the locked data.

## Configuration 1: candidate (experiment 27). The only one that judges the pass marks
- Probability: the de-vigged market-average pre-match odds, power de-vig. **The APEX model weight is 0** (the learned blend gave
  the model zero weight in every tuning season), so this is not "APEX": it is the market's own probability.
- Pick rule (a): highest probability, odds 1.25 or more, probability 60% or more, one bet per match, from 1X2, over/under 2.5, Asian handicap main line (whole and half lines).
- Price: best pre-match price across bookmakers (Football-Data Max columns). Caveat: that price is often not obtainable in
  practice (stale quotes, limits), so beating the closing price at this price is close to automatic. The Bet365 figures are shown beside it.
- Staking: flat 2% of the starting bankroll per bet. Quarter Kelly (cap 2%) reported alongside.

## Configuration 2: APEX v5 as built (experiment 2)
- Model: last 10 matches of this season per team, shrinkage k = 5, league means, Poisson goals, negative binomial corners and shots on target. No AI research and no soft factors (not backtestable).
- Blend with the bookie: fixed 0.6 on APEX, 0.4 on the de-vigged market average (proportional de-vig).
- Pick rule (a), Bet365 pre-match price, flat 2% (Kelly alongside).
- It is the verdict on the live system, so its pass marks are reported too. Its bookie benchmark is the proportional de-vig.

## Configurations 3 and 4: report-only, for the accumulators (decision D4)
- Experiment 28: pick rule (b), odds 1.45 to 2.00, probability 60%+, best profit per euro; power de-vig, best price. Used for the 4-leg slips.
- Experiment 29: pick rule (c) safe list, odds 1.20 to 1.45, probability 80%+; power de-vig, best price. Used for the 10-leg slips. If it has too few legs for a 10-leg slip, the report says so.
- They never judge a pass mark.

## How each section 6 pass mark is judged on the locked data (written before the run)
| Mark | Rule |
|---|---|
| Calibration | Each 10-point band with 100+ bets within 3 points of the real hit rate, on the picks of 2025/26. No band with 100+ bets = fail. |
| Accuracy vs bookie | Blend log loss lower than the de-vigged pre-match odds, on 2025/26. For configuration 1 the model weight is 0, so blend equals bookie: reported as "not applicable (no model)", not as a pass. |
| Profit | ROI above 0% on 2025/26 with 300+ bets (decision D5). 2026/27 is the bonus forward check, reported separately, never pooled; under 300 bets there it is "too few bets to judge". |
| Beating the final price | Average pick odds higher than Pinnacle closing odds for the same picks. Only picks that have a Pinnacle close are measured and the count is shown. If none do, "NOT MEASURED, not a pass" (decision D6). Market-average closing is information only. |
| Corners / shots on target | Calibration pass on the tuning seasons AND the locked season, or they are dropped. Both already failed 2024/25 in the tuning seasons, so they are dropped; the locked numbers are for information only. |

The too-good guard (spec 3.6) is applied to the locked results by the code (`flags` in `final.json`): ROI above 10% over 300+ placed bets, or beating Pinnacle closing log loss by more than 0.002, means stop and look for a leak before reporting.

## Benchmarks reported next to every configuration
- Bookie only (proportional de-vig), and Pinnacle closing odds (accuracy only).
