# Decisions log

Every decision made during the backtest without asking Rydny (docs/BACKTEST_SPEC.md section 4c). Each one was put to the
`apex-lead` agent; its answer is the decision. Columns: question, options, decision, reason.

## D1 - which half-life is the base (after experiments 4-7), 2026-12-03
- Question: half-lives 60/120/270/365 vs 180 for the ratings model. Log loss 2023/24 / 2024/25: 60d 0.7502/0.7605, 120d 0.7469/0.7567, 180d 0.7461/0.7555, 270d 0.7459/0.7550, 365d 0.7458/0.7549.
- Options: keep 180, move to 270, move to 365.
- Decision (apex-lead): keep 180 days (experiment 3) as the base.
- Reason: 180 to 365 is flat (differences of 0.0002 to 0.0006 are noise); picking the best of five would tune on noise; 365 sits on the edge of the allowed range; only 60 is clearly worse. Re-test 270 once later if the blend or Dixon-Coles tips the balance.

## D2 - last experiments and which configuration to freeze, 2026-12-03
- Question: after 25 experiments (model adds nothing beyond the market; rule (a) at best price ROI +4.1% / -1.2%), what to test before the single final run, and what to freeze.
- Options: stop now and freeze; test a better de-vig method; test more corner/SOT tuning.
- Decision (apex-lead): (1) run the overdue reviewer checkpoint first; then exp 26 Shin de-vig and exp 27 power de-vig on top of exp 25, then exp 28 rule (b) at best price with the winning method (winner = lower bookie log loss in both seasons; if neither wins both, power). No more corner/SOT experiments: they are dropped (fail 2024/25 in the base), locked-season numbers reported for information only. Keep 2 experiments in reserve. (2) Freeze a configuration only if ROI > 0% with 300+ bets in BOTH tuning seasons and average pick odds above Pinnacle close in both; else freeze the honest candidate: market probability with the winning de-vig method, best price, rule (a), flat 2% (Kelly alongside), and say in FINAL_SETTINGS.md that it already failed one tuning season. It is not "APEX" (model weight 0); the report says so. (3) The as-built v5 model (exp 2 settings) is run as a second configuration in the same single --final run; both configurations are frozen in FINAL_SETTINGS and covered by the FINAL_LOCK hash; bookie-only and Pinnacle closing reported as benchmarks. Reviewer must confirm both are frozen before the run.
- Reason (lead): the de-vig method is the only lever left that attacks a real known bias; rule (b) is the only spec rule that bets on value; cherry-picking a corner config would be tuning on noise; the live-system verdict needs the as-built model on the locked data, still one run with settings frozen in advance.

## D3 - the frozen configurations, 2026-12-03
- Question: after experiments 26 (Shin), 27 (power) and 28 (rule b, best price, power) which configuration is frozen?
- Results (2023/24 / 2024/25): bookie log loss proportional 0.7357/0.7481, Shin 0.7347/0.7476, power 0.7344/0.7475 (power best in both seasons, so power wins). Exp 27 ROI +3.9 / -0.7 (1225 / 1325 bets); exp 28 ROI +2.8 / -6.7 (367 / 322 bets).
- Decision (following apex-lead D2, no new question needed): no configuration has ROI above 0% in both seasons, so freeze the honest candidate (experiment 27) plus the as-built v5 (experiment 2), both in one final run. See FINAL_SETTINGS.md.

## D4 - accumulators on locked data, 2026-12-03
- Question: rule (b) and (c) picks are not produced by the two frozen configs. Where do accumulator numbers come from?
- Options: tuning seasons only; add report-only configs to the same single final run.
- Decision (apex-lead): add exp 28 (rule b) and a new exp 29 (rule c, one change from exp 27, run on both tuning seasons first) to the same single final run as report-only configurations, frozen before FINAL_LOCK. Pass marks are still judged on exp 27 only. Accumulators on tuning AND locked seasons; if rule c has too few legs for a 10-leg slip, the report says so.
- Reason: accumulator numbers that never touch the locked data would be a tuning result dressed up as final; freezing before the lock keeps it one run with nothing tuned on locked data. Uses one of the 2 reserve experiments (29 of 60).

## D5 - which locked season judges the profit mark, 2026-12-03
- Decision (apex-lead): the mark "profit above 0% on the locked season with 300+ bets" is judged on 2025/26 alone. 2026/27 is the bonus forward check, reported separately, never pooled. If 2026/27 has fewer than 300 bets: report ROI and bet count and say "too few bets to judge", no pass or fail. If 2025/26 itself has fewer than 300 bets the mark is a FAIL.
- Reason: section 2 names 2025/26 the locked test season; pooling a partial season would change the pass mark.

## D6 - if Pinnacle closing odds are missing or renamed in the locked files, 2026-12-03
- Decision (apex-lead): accepted Pinnacle closing column names are written into the code before the run (PSCH/PSCD/PSCA, PC>2.5/PC<2.5, PCAHH/PCAHA; the builder also accepts PCH/PCD/PCA for the same bookmaker). Only picks that have a Pinnacle close are measured, and the report states how many picks that covered. If no pick has one, "Beating the final price" is reported as "NOT MEASURED, not a pass". Market-average closing (AvgC*) may be shown as information only and never replaces the mark. A header check before the lock refuses only if core columns are missing; absent Pinnacle columns are a warning, written into FINAL_LOCK.
- Reason: swapping the benchmark would quietly change a section 6 pass mark; fixing the names in advance stops choosing after the files are opened.

## D7 - corrupt Asian handicap prices in the locked files: re-run or not, 2026-12-03
- Question: 62 matches (28 Nov to 1 Dec 2025, all leagues) have corrupt AH away prices in the 2025/26 files, which made all 14 of the candidate's AH picks phantom value bets. Use the one bug-fix re-run (add an overround sanity check, re-run --final once, report both) or keep the single run?
- Corrected figures (reviewer): candidate ROI -2.44% (official -2.75%), as-built -10.33% (official -10.45%). No pass/fail verdict changes. Tuning seasons are clean.
- Decision (apex-lead): do NOT re-run. final.json stays the official result; the report discloses the defect and shows the corrected figures as a sensitivity check done outside the official run; "sanity-check the de-vigged average/max overround, fall back to Bet365" goes into the recommended live-APEX changes, unapplied.
- Reason: no verdict changes; a threshold chosen after seeing the locked data is a choice made on the test set; the one re-run is kept for a bug that could change the result.
