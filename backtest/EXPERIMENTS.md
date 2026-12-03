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
| 2 | 2026-12-03 | - | BASELINE (c): current APEX v5 model as built (last 10 matches this season, k = 5), fixed blend 0.6, pick rule (a), flat 2% | 1464 / 1450 | 64.0 / 62.3 | -0.3 / -2.6 | -9.2 / -74.4 | -35.8 / -8.2 | 0.7582:0.7357 / 0.7673:0.7481 | 0.8265:0.8074:0.8022 / 0.8334:0.8173:0.8138 | pass / fail(-4.4) | 1.576v1.600 / 1.576v1.603 | pass / pass | pass / pass | - |
| 3 | 2026-12-03 | 2 | Team ratings model (attack and defence from all history, half-life 180 days, no Dixon-Coles) instead of the v5 last-10 model | 1317 / 1391 | 67.3 / 65.1 | -0.2 / -3.4 | -5.7 / -93.2 | -37.4 / -8.2 | 0.7461:0.7357 / 0.7555:0.7481 | 0.8165:0.8074:0.8022 / 0.8239:0.8173:0.8138 | pass / pass | 1.498v1.518 / 1.497v1.520 | pass / fail(-3.5) | pass / fail(-3.0) | - |
| 4 | 2026-12-03 | 3 | Half-life 60 days (was 180) | 1348 / 1387 | 66.4 / 63.6 | 0.1 / -3.7 | 3.5 / -99.6 | -43.7 / 11.8 | 0.7502:0.7357 / 0.7605:0.7481 | 0.8199:0.8074:0.8022 / 0.8283:0.8173:0.8138 | pass / pass | 1.528v1.550 / 1.527v1.552 | fail(3.2) / fail(-4.5) | pass / pass | - |
| 5 | 2026-12-03 | 3 | Half-life 120 days (was 180) | 1331 / 1393 | 66.9 / 63.8 | -0.6 / -5.1 | -15.8 / -139.9 | -47.7 / -34.9 | 0.7469:0.7357 / 0.7567:0.7481 | 0.8172:0.8074:0.8022 / 0.8251:0.8173:0.8138 | pass / pass | 1.504v1.525 / 1.502v1.526 | pass / fail(-4.0) | pass / fail(-3.1) | - |
| 6 | 2026-12-03 | 3 | Half-life 270 days (was 180) | 1319 / 1398 | 67.5 / 64.4 | 0.1 / -4.6 | 3.2 / -128.0 | -29.9 / -19.1 | 0.7459:0.7357 / 0.7550:0.7481 | 0.8163:0.8074:0.8022 / 0.8233:0.8173:0.8138 | pass / pass | 1.499v1.519 / 1.494v1.517 | pass / fail(-3.3) | fail(3.0) / pass | - |
| 7 | 2026-12-03 | 3 | Half-life 365 days (was 180) | 1321 / 1371 | 67.7 / 65.6 | 0.7 / -2.9 | 17.2 / -78.0 | -25.8 / -8.6 | 0.7458:0.7357 / 0.7549:0.7481 | 0.8163:0.8074:0.8022 / 0.8232:0.8173:0.8138 | pass / pass | 1.500v1.520 / 1.491v1.514 | pass / fail(-3.1) | fail(3.1) / pass | - |
| 8 | 2026-12-03 | 3 | Dixon-Coles low-score correction, rho fitted from past matches only | 1306 / 1378 | 67.7 / 65.1 | 0.4 / -3.4 | 11.2 / -91.5 | -32.9 / -8.1 | 0.7457:0.7357 / 0.7555:0.7481 | 0.8161:0.8074:0.8022 / 0.8239:0.8173:0.8138 | pass / pass | 1.499v1.519 / 1.497v1.520 | pass / fail(-3.5) | pass / fail(-3.0) | - |
| 9 | 2026-12-03 | 3 | Rating prior weight 8 pseudo-matches (was 4) | 1185 / 1247 | 68.8 / 65.1 | 1.2 / -4.4 | 27.9 / -108.1 | -19.7 / -11.7 | 0.7473:0.7357 / 0.7562:0.7481 | 0.8170:0.8074:0.8022 / 0.8242:0.8173:0.8138 | fail(4.1) / pass | 1.485v1.504 / 1.481v1.504 | pass / pass | pass / fail(-3.0) | - |
| 10 | 2026-12-03 | 3 | Rating prior weight 2 pseudo-matches (was 4) | 1415 / 1467 | 66.4 / 64.4 | -0.8 / -3.9 | -21.7 / -113.2 | -47.9 / -30.8 | 0.7459:0.7357 / 0.7556:0.7481 | 0.8167:0.8074:0.8022 / 0.8242:0.8173:0.8138 | pass / pass | 1.512v1.533 / 1.506v1.529 | fail(3.2) / fail(-4.5) | pass / pass | - |
| 11 | 2026-12-03 | 3 | Promoted-team prior strength 0.20 (was 0.12) | 1319 / 1391 | 67.4 / 65.1 | 0.0 / -3.3 | 0.8 / -90.6 | -35.7 / -8.2 | 0.7460:0.7357 / 0.7554:0.7481 | 0.8164:0.8074:0.8022 / 0.8239:0.8173:0.8138 | pass / pass | 1.499v1.519 / 1.497v1.520 | pass / fail(-3.5) | pass / fail(-3.0) | - |
| 12 | 2026-12-03 | 3 | Corner and shot dispersion scaled by 1.15 (was 1.0) | 1317 / 1391 | 67.3 / 65.1 | -0.2 / -3.4 | -5.7 / -93.2 | -37.4 / -8.2 | 0.7461:0.7357 / 0.7555:0.7481 | 0.8165:0.8074:0.8022 / 0.8239:0.8173:0.8138 | pass / pass | 1.498v1.518 / 1.497v1.520 | pass / pass | fail(3.1) / pass | - |
| 13 | 2026-12-03 | 3 | Blend weight learned per market group (linear blend, fitted on the other tuning season) instead of fixed 0.6 | 1097 / 1174 | 70.9 / 67.3 | 1.1 / -3.8 | 24.0 / -88.2 | 0.0 / 0.0 | 0.7357:0.7357 / 0.7481:0.7481 | 0.8074:0.8074:0.8022 / 0.8173:0.8173:0.8138 | fail(5.3) / fail(3.1) | 1.433v1.449 / 1.441v1.460 | pass / fail(-3.5) | pass / fail(-3.0) | - |
| 14 | 2026-12-03 | 13 | Learned blend done on log-odds (logistic) instead of probabilities | 1097 / 1174 | 70.9 / 67.3 | 1.1 / -3.8 | 24.0 / -88.2 | 0.0 / 0.0 | 0.7357:0.7357 / 0.7481:0.7481 | 0.8074:0.8074:0.8022 / 0.8173:0.8173:0.8138 | fail(5.3) / fail(3.1) | 1.433v1.449 / 1.441v1.460 | pass / fail(-3.5) | pass / fail(-3.0) | - |
| 15 | 2026-12-03 | 3 | Corners and shots from the v5 last-10 shrinkage instead of the ratings fitter | 1317 / 1391 | 67.3 / 65.1 | -0.2 / -3.4 | -5.7 / -93.2 | -37.4 / -8.2 | 0.7461:0.7357 / 0.7555:0.7481 | 0.8165:0.8074:0.8022 / 0.8239:0.8173:0.8138 | pass / pass | 1.498v1.518 / 1.497v1.520 | pass / fail(-5.1) | fail(7.3) / fail(3.4) | - |

Log note (2026-12-03): experiments 8-15 were accidentally launched twice at the same time, so rows 8-12 were written twice by
two processes. The numbers in the duplicates were identical (the run is deterministic); the duplicate rows were removed. No experiment was run twice with different settings.
