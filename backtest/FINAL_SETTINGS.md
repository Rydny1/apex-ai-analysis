# Frozen settings for the single locked run (2025/26 and 2026/27 so far)

Frozen 2026-12-03, before the locked files were parsed. The machine-readable copy is `FINAL_SETTINGS.json`; the code
refuses to run if it differs from the experiment registry. `backtest/FINAL_LOCK` records the time, the git commit and a
hash of the code, these settings and the data checksums.

The rule for choosing (decision D2, `DECISIONS.md`): freeze a configuration only if it has ROI above 0% with 300+ bets in
BOTH tuning seasons and its average pick odds beat Pinnacle closing in both. If none qualifies, freeze the honest candidate.
**None qualified.** The best two-season candidate, experiment 27, already failed one tuning season (ROI +3.9% in 2023/24,
-0.7% in 2024/25). It is frozen anyway as the honest candidate, and the report says so.

Both configurations run in the same single invocation. Nothing is tuned on the locked data.

## Configuration 1: candidate (experiment 27)
- Probability: the de-vigged market-average pre-match odds, power de-vig. **The APEX model weight is 0** (the learned blend gave
  the model zero weight in every tuning season), so this is not "APEX": it is the market's own probability.
- Pick rule (a): highest probability, odds 1.25 or more, probability 60% or more, one bet per match, from 1X2, over/under 2.5, Asian handicap main line.
- Price: best pre-match price across bookmakers (Football-Data Max columns). Caveat: that price is often not obtainable in
  practice (stale quotes, limits), so beating the closing price at this price is close to automatic.
- Staking: flat 2% of the starting bankroll per bet. Quarter Kelly (cap 2%) reported alongside.

## Configuration 2: APEX v5 as built (experiment 2)
- Model: last 10 matches of this season per team, shrinkage k = 5, league means, Poisson goals, negative binomial corners and shots on target. No AI research, no soft factors (not backtestable).
- Blend with the bookie: fixed 0.6 on APEX, 0.4 on the de-vigged market average (proportional de-vig).
- Pick rule (a), Bet365 pre-match price, flat 2% (Kelly alongside).

## Benchmarks reported next to both
- Bookie only (proportional de-vig), and Pinnacle closing odds (accuracy only).
- Corners and shots on target: dropped from the product (they failed calibration in 2024/25 in the base model); their locked-season numbers are reported for information only.
