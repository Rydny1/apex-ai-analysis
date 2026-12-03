# APEX backtest report

Written 2026-12-03. Spec: `docs/BACKTEST_SPEC.md`. Everything below comes from the files in `backtest/results/`. Results are shown as % growth of a starting bankroll of 100 (flat 2% of the starting bankroll per bet, so growth is simply profit).

## 1. Verdict

**APEX as built does not work, and the market-probability candidate that replaced it did not pass either.**

On the tuning seasons the model never beat the bookmaker's own probabilities: the best blend weight for the model was 0 in every season, so there was nothing to blend. On the locked 2025/26 season the as-built APEX scored 1 of 6 pass marks and the candidate 2 of 6. The candidate has no model in it (weight 0): it bets the market's own favourite at the best price on offer, and its locked 2025/26 profit was -2.75% per euro staked over 1230 bets (95% range -6.8% to +1.0%), not above zero. The as-built APEX returned -10.45% per euro (95% range -14.7% to -5.9%). How sure are we: sure about the model (it adds nothing on 8 leagues and 3 seasons of evidence), not sure about any edge from prices (one season, wide ranges).
Injuries, morale, news, and the AI research layer could not be tested (see Limits).

## 2. The pass marks (locked season 2025/26)

Judged exactly as frozen in `backtest/FINAL_SETTINGS.md` before the run. The candidate is the only configuration that was meant to pass; the as-built APEX is shown because it is the live system.

| Mark | Candidate (market probability, best price) | APEX v5 as built |
|---|---|---|
| Calibration: each 10-point band with 100+ bets within 3 points | PASS: all tested bands within 3 points (worst gap -1.6 points) | FAIL: off in 60-70%, 70-80% (worst gap -9.2 points) |
| Accuracy: blend log loss lower than the de-vigged odds | NOT APPLICABLE: the model weight is 0, so the blend equals the bookie (log loss 0.7580) | FAIL: blend 0.7768 against bookie 0.7585 (lower is better) |
| Profit above 0% with 300+ bets | FAIL: 1230 bets, ROI -2.75% | FAIL: 1321 bets, ROI -10.45% |
| Beating the final price (Pinnacle close) | PASS: average pick odds 1.498 against Pinnacle close 1.497 on 610 of 1230 picks | FAIL: average pick odds 1.605 against Pinnacle close 1.634 on 634 of 1321 picks |
| Corners calibration, tuning AND locked | FAIL (dropped): tuning pass / fail, locked pass (worst gap +1.9) | FAIL (dropped): tuning pass / pass, locked fail (worst gap -3.1) |
| Shots on target calibration, tuning AND locked | FAIL (dropped): tuning pass / fail, locked pass (worst gap +1.7) | PASS: tuning pass / pass, locked pass (worst gap +1.9) |
| **Marks passed** | **2** | **1** |

Notes: the candidate's "beating the final price" pass is a tie (1.498 against 1.497) at the best price across bookmakers and covers only about half the season, so treat it as mechanical: counting only the marks that are not mechanical, the candidate passes 1 of 6 (calibration); the Bet365 price figures for the as-built APEX are the conservative ones. A fail is a valid result. The too-good guard on the locked results: none. Pinnacle header warnings in the locked files: 2627_E0.csv: Pinnacle closing column PSCH/PCH missing; 2627_E0.csv: Pinnacle closing column PSCD/PCD missing; 2627_E0.csv: Pinnacle closing column PSCA/PCA missing (+53 more).

## 3. What worked and what did not, ranked by money impact

| # | Finding | Evidence |
|---|---|---|
| 1 | Betting at the best price across bookmakers instead of Bet365 lifts profit by about 2.6 to 3.1 points per euro | tuning: exp 13 vs exp 25 (ROI +1.1 / -3.8 became +4.1 / -1.2) |
| 2 | Removing the bookmaker margin with the power method (instead of plain scaling) is slightly more accurate and lifts profit a little | exp 27 against exp 25: log loss 0.7344 / 0.7475 against 0.7357 / 0.7481 |
| 3 | The team ratings model adds no information beyond the market: best blend weight 0 in both tuning seasons | exp 13 and 14 |
| 4 | The as-built APEX model is worse than the bookmaker on accuracy | exp 2 log loss 0.7582 / 0.7673 against bookie 0.7357 / 0.7481 |
| 5 | Dixon-Coles, rating priors, form, rest days, late-season and referee proxies: no improvement that held in both seasons | exp 8 to 12, 19 to 22 |
| 6 | Corners and shots on target are not calibrated well enough in both seasons, so they are dropped | exp 3 onward: gaps of 3.0 to 3.5 points in 2024/25 |
| 7 | Betting on value only (rule b) or only on very safe picks (rule c) gave too few bets or lost in 2024/25 | exp 16, 17, 28, 29 |
| 8 | The as-built APEX was clearly worse on the locked season than in tuning: hit rate 57.3% against 64.0% / 62.3% and profit per euro -10.45% against -0.32% / -2.64%; the market-based candidate moved far less (-2.75% against +3.88% / -0.74%) | locked 2025/26 against tuning, same code |

## 4. Profit and calibration tables

### Tuning seasons (2023/24 / 2024/25)
| Configuration | Bets | Hit rate % | Profit per euro staked % | Log loss, blend | Log loss, bookie |
|---|---|---|---|---|---|
| Bookie only (Bet365 price) (exp 1) | 1097 / 1174 | 70.9 / 67.3 | +1.09 / -3.76 | 0.7357 / 0.7481 | 0.7357 / 0.7481 |
| APEX v5 as built (exp 2) | 1464 / 1450 | 64.0 / 62.3 | -0.32 / -2.64 | 0.7582 / 0.7673 | 0.7357 / 0.7481 |
| Candidate (best price, power de-vig) (exp 27) | 1225 / 1325 | 70.3 / 67.1 | +3.88 / -0.74 | 0.7344 / 0.7475 | 0.7344 / 0.7475 |

### Locked season: candidate, 2025/26, calibration of the picks
| Said | Bets | Said (avg) | Really happened | Gap (points) | Judged |
|---|---|---|---|---|---|
| 60-70% | 860 | 64.2% | 62.6% | -1.6 | within 3 |
| 70-80% | 346 | 74.3% | 74.3% | +0.0 | within 3 |
| 80-90% | 22 | 80.4% | 72.7% | -7.7 | under 100 bets, not judged |

### Locked season: APEX v5 as built, 2025/26, calibration of the picks
| Said | Bets | Said (avg) | Really happened | Gap (points) | Judged |
|---|---|---|---|---|---|
| 60-70% | 1076 | 64.2% | 54.9% | -9.2 | OFF |
| 70-80% | 192 | 73.0% | 69.8% | -3.2 | OFF |
| 80-90% | 5 | 81.7% | 100.0% | +18.3 | under 100 bets, not judged |

### Candidate, 2025/26: profit by market
| Group | Bets | Hit rate | Profit per euro staked | Profit on a 100 bankroll |
|---|---|---|---|---|
| 1X2 | 584 | 72.1% | +4.39% | +51.2 |
| OU2.5 | 632 | 61.1% | -8.75% | -110.5 |
| AH | 14 | 33.3% | -34.33% | -8.2 |

### Candidate, 2025/26: profit by odds range
| Group | Bets | Hit rate | Profit per euro staked | Profit on a 100 bankroll |
|---|---|---|---|---|
| 1.20-1.45 | 462 | 72.9% | -1.20% | -11.1 |
| 1.45-1.75 | 751 | 62.3% | -3.58% | -53.8 |
| 1.75-2.00 | 11 | 30.0% | -44.00% | -8.8 |
| 2.00-2.50 | 5 | 50.0% | +2.00% | +0.2 |
| 2.50+ | 1 | 100.0% | +300.00% | +6.0 |

### APEX v5 as built, 2025/26: profit by market
| Group | Bets | Hit rate | Profit per euro staked | Profit on a 100 bankroll |
|---|---|---|---|---|
| AH | 283 | 49.8% | -6.49% | -30.5 |
| OU2.5 | 737 | 54.8% | -15.01% | -221.2 |
| 1X2 | 301 | 69.4% | -2.40% | -14.5 |

### APEX v5 as built, 2025/26: profit by odds range
| Group | Bets | Hit rate | Profit per euro staked | Profit on a 100 bankroll |
|---|---|---|---|---|
| 1.75-2.00 | 316 | 50.7% | -5.98% | -33.0 |
| 2.00-2.50 | 59 | 46.2% | -6.02% | -6.3 |
| 1.45-1.75 | 562 | 51.5% | -18.40% | -206.4 |
| 1.20-1.45 | 383 | 72.3% | -2.42% | -18.5 |
| 2.50+ | 1 | 0.0% | -100.00% | -2.0 |

### Corners and shots on target calibration (worst gap in points, in brackets)
| Model | 2023/24 | 2024/25 | 2025/26 locked | 2026/27 so far |
|---|---|---|---|---|
| Candidate (ratings model) corners | pass (+2.6) | FAIL (-3.5) | pass (+1.9) | FAIL (-3.0) |
| Candidate (ratings model) shots on target | pass (+2.6) | FAIL (-3.0) | pass (+1.7) | FAIL (+5.2) |
| APEX v5 as built corners | pass (+2.5) | pass (+2.1) | FAIL (-3.1) | pass (+2.5) |
| APEX v5 as built shots on target | pass (+2.7) | pass (+2.3) | pass (+1.9) | FAIL (+4.1) |

Each model fails in at least one season, so neither is reliable enough to bet on yet (mark: pass in tuning AND locked).

### Data defect found in the locked files, and a sensitivity check
62 matches played 28 Nov to 1 Dec 2025 (all 8 leagues) have corrupt Asian handicap away prices in the 2025/26 files (for example Everton v Newcastle, 29 Nov 2025: Bet365 away price 1.88, but best-price column 22 and average about 5.2). The backtest used the files as downloaded, so the official AH row is contaminated: the candidate's 12 Asian handicap bets on those four days returned -34.3% per euro. **The official locked result stays as run (decision D7: a threshold chosen after seeing the locked data would be tuning on the test set; no pass or fail verdict changes).** As a sensitivity check done outside the official run, leaving those bets out gives:

| | Official | Without the corrupt-price bets | Bets removed |
|---|---|---|---|
| Candidate, profit per euro staked 2025/26 | -2.75% | -2.44% | 12 |
| APEX v5 as built, profit per euro staked 2025/26 | -10.45% | -10.33% | 6 |

The tuning seasons contain no such prices. Pinnacle closing prices in the 2025/26 files are empty from about 31 Oct 2025 (Championship and Eredivisie) or mid-January 2026 (the other leagues), and absent in the 2026/27 files, so "beating the final price" covers only 610 of 1230 of the candidate's 2025/26 picks (634 of 1321 for the as-built APEX), roughly the first half of the season.

## 5. Bankroll growth, both staking methods

| Configuration | Season | Bets | Hit rate | Profit per euro staked | Flat 2% growth of 100 | Quarter Kelly growth | Longest losing run | Worst drop from a high |
|---|---|---|---|---|---|---|---|---|
| Candidate | 2025/26 | 1230 | 66.0% | -2.75% | -67.6% | -5.4% | 6 | 72.9% |
| Candidate | 2026/27 | 497 | 69.6% | +1.07% | +10.7% | +0.8% | 5 | 20.2% |
| APEX v5 as built | 2025/26 | 1321 | 57.3% | -10.45% | -100.0% (bust) | -87.3% | 10 | 100.0% |
| APEX v5 as built | 2026/27 | 507 | 65.1% | -0.16% | -1.6% | +17.6% | 4 | 28.5% |

Flat = 2% of the starting bankroll per bet. Quarter Kelly = a quarter of the Kelly stake, capped at 2% of the current bankroll; it places few or no bets when the model has no edge over the price. A bust means the 100 bankroll reached 0 and betting stopped; hit rate and profit per euro still count every bet.

![Bankroll over time](images/backtest/bankroll.png)

![Predicted against real hit rate](images/backtest/calibration.png)

![Profit by market](images/backtest/profit-by-market.png)

![Profit by odds range](images/backtest/profit-by-odds.png)

Chart data is saved as JSON in `backtest/results/dashboard/` (bankroll, calibration, profit by market, profit by odds, pass marks, accumulators) for the app to show later.

## 6. Accumulators

Slips are built from the picks of rule (b) (4 legs) and the safe list, rule (c) (10 legs), in kickoff order, different matches, 1 euro per slip. A void leg counts as odds 1.

| Slip | Season | Slips | Won | Hit rate | Profit per euro | Detail |
|---|---|---|---|---|---|---|
| 4-leg slips, rule (b) | 2023/24 (tuning) | 91 | 18 | 19.8% | +23.4% | 367 bets in order, 91 slips of 4, 3 left over |
| 4-leg slips, rule (b) | 2024/25 (tuning) | 80 | 10 | 12.5% | -27.6% | 322 bets in order, 80 slips of 4, 2 left over |
| 4-leg slips, rule (b) | 2025/26 (locked) | 26 | 2 | 7.7% | -51.2% | 105 bets in order, 26 slips of 4, 1 left over |
| 4-leg slips, rule (b) | 2026/27 (bonus, partial) | 9 | 1 | 11.1% | -43.4% | 39 bets in order, 9 slips of 4, 3 left over |
| 10-leg slips, safe list rule (c) | 2023/24 (tuning) | 7 | 0 | 0.0% | -100.0% | 74 bets in order, 7 slips of 10, 4 left over |
| 10-leg slips, safe list rule (c) | 2024/25 (tuning) | 8 | 2 | 25.0% | +99.1% | 82 bets in order, 8 slips of 10, 2 left over |
| 10-leg slips, safe list rule (c) | 2025/26 (locked) | 7 | 0 | 0.0% | -100.0% | 79 bets in order, 7 slips of 10, 9 left over |
| 10-leg slips, safe list rule (c) | 2026/27 (bonus, partial) | 4 | 0 | 0.0% | -100.0% | 40 bets in order, 4 slips of 10, 0 left over |

## 7. Limits: what could not be tested

- **Champions League** is not in the free files: not backtested.
- **Injuries, morale, manager news, lineups, weather** and the AI research and judgment layer: no historical data to replay without leaking the future. They can only be judged by live tracking.
- **Markets without prices in the files** (both teams to score, team totals, corners, shots on target, other lines): tested for accuracy only, not profit.
- **Asian handicap:** only the main line when it is a whole or half line; quarter lines are skipped.
- **2026/27 so far has no Pinnacle closing prices** in the files (the columns are missing), so "beating the final price" can only be measured on 2025/26; the 2026/27 numbers are for profit and accuracy only.
- **Prices:** profit uses Bet365 pre-match odds or the best pre-match price across bookmakers. Files record one snapshot before the match, not the price you would really get at the moment you place the bet.
- **Corners and shots on target calibration** counts about 20 correlated lines per match, so "100 per band" is easier to reach than 100 independent events.
- The blend weight was learned on one tuning season and used on the other (cross-fitted); with only two tuning seasons it could not be learned strictly forward in time.
- Promoted teams use a fixed prior; teams that change name in the files lose their history.
- One locked season (2025/26) and a partial 2026/27: the profit results have wide ranges.

## 8. Recommended changes to the live APEX (not applied; Rydny decides)

1. **Stop mixing the in-house model into the pick probability.** The model got weight 0 in every season, and as built it is worse than the bookmaker. Use the market probability (power de-vig) as the base. Expected effect: removes the accuracy loss against the bookie (about 0.02 log loss on all three seasons).
2. **Shop for the best price per bet.** The only lever that moved profit in both tuning seasons. Expected effect: about +2.6 to +3.1 points of profit per euro staked compared with one bookmaker in the tuning seasons, if the best price can really be taken.
3. **Do not trust corner or shot picks yet.** Neither model passed calibration in every season (see the table in section 4b; the as-built shots-on-target model passed three seasons and failed the partial 2026/27). Keep them off the BET list until they pass in two full seasons in a row; track them live. Expected effect: avoids picks that are mispriced by 3 to 5 points in some seasons.
4. **Do not use pick rule (b) or (c) as a standalone strategy**; too few bets or negative in 2024/25.
5. **Keep tracking live** (injuries, news and the AI research layer cannot be backtested) and decide on them from live results, not from this report.
6. **Do not rely on any profit figure from one season.** The ranges above include zero.
7. **Add a sanity check on prices** before using them: reject a two-way market whose average or best-price overround is implausible (the corrupt handicap prices above would have been caught) and fall back to a single bookmaker. Expected effect: avoids a few phantom 'value' bets; not applied here.

## 9. Experiment log and how to re-run

- 29 of the allowed 60 experiments were used: `backtest/EXPERIMENTS.md`. Reviews: `backtest/REVIEWS.md`. Decisions made without Rydny: `backtest/DECISIONS.md`. Frozen settings: `backtest/FINAL_SETTINGS.md`.
- Re-run the tuning experiments and confirm the numbers repeat: `npm run backtest -- --check`.
- The locked run happened once (`backtest/FINAL_LOCK`: 2026-12-03T04:26:44.581Z, commit cabde330). It cannot run again except for one bug-fix re-run (spec 3.4).
- Rebuild this report and the charts from the saved results: `npx tsx backtest/report.ts`.
- Data: `backtest/data/raw/` with checksums in `CHECKSUMS.txt`; downloaded once from football-data.co.uk.
