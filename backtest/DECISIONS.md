# Decisions log

Every decision made during the backtest without asking Rydny (docs/BACKTEST_SPEC.md section 4c). Each one was put to the
`apex-lead` agent; its answer is the decision. Columns: question, options, decision, reason.

## D1 - which half-life is the base (after experiments 4-7), 2026-12-03
- Question: half-lives 60/120/270/365 vs 180 for the ratings model. Log loss 2023/24 / 2024/25: 60d 0.7502/0.7605, 120d 0.7469/0.7567, 180d 0.7461/0.7555, 270d 0.7459/0.7550, 365d 0.7458/0.7549.
- Options: keep 180, move to 270, move to 365.
- Decision (apex-lead): keep 180 days (experiment 3) as the base.
- Reason: 180 to 365 is flat (differences of 0.0002 to 0.0006 are noise); picking the best of five would tune on noise; 365 sits on the edge of the allowed range; only 60 is clearly worse. Re-test 270 once later if the blend or Dixon-Coles tips the balance.

