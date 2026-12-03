# Experiment log

One row per experiment, appended by `npm run backtest -- --exp N`. Rules (docs/BACKTEST_SPEC.md section 3.5):
one change per experiment, at most 60, tuning seasons only (2023/24 and 2024/25), every result must hold in both.
Columns with two numbers read **2023/24 / 2024/25**. "Growth" is % growth of a 100 bankroll. "LL" is log loss
(lower is better): APEX blend and the bookie (de-vigged market average) on all priced items, then the same
items that also have a Pinnacle closing price, with Pinnacle closing as a third number.
"Odds v close" is the average odds of the picks against the average Pinnacle closing odds of the same picks.
Corners and SOT columns are the calibration pass mark (10-point bands with 100+ lines within 3 points).

Guard wording (spec section 3.6, fixed 2026-12-03, approved by Rydny): "too good" means ROI (profit per euro staked) above +10%
over 300+ bets, or beating Pinnacle closing log loss by more than 0.002. Growth of a 100 bankroll is reported but is not a trigger.

Engine change logged here (spec section 3.1): `generateLadder()` in src/lib/engine/ladder.ts gained an optional
`goalGrid` argument so the Dixon-Coles score grid can be used. Default behaviour is unchanged and tested.

| # | Date | Parent | The one change | Picks | Hit % | ROI % | Growth % flat | Growth % Kelly | LL blend:bookie | LL on Pinnacle items blend:bookie:Pinnacle | Pick calibration | Odds v close | Corners cal | SOT cal | Flags |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 2026-12-03 | - | BASELINE (a): bookie only. The v5 engine with blend weight 0, so every line uses the de-vigged market-average probability | 1097 / 1174 | 70.9 / 67.3 | 1.1 / -3.8 | 24.0 / -88.2 | 0.0 / 0.0 | 0.7357:0.7357 / 0.7481:0.7481 | 0.8074:0.8074:0.8022 / 0.8173:0.8173:0.8138 | fail(5.3) / fail(3.1) | 1.433v1.449 / 1.441v1.460 | pass / pass | pass / pass | flagged under the old guard wording (growth), cleared 2026-12-03, see REVIEWS.md review 2 |
