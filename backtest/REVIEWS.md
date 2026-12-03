# Reviewer log

Every verdict from the independent reviewer (docs/BACKTEST_SPEC.md section 4b), pasted in full.

Note on how it was run: the named agent `backtest-reviewer` was not registered in the building session (the
session's working folder was another project, so `.claude/agents` of this repo was never loaded). Each review
therefore used a general-purpose Opus agent told to read `.claude/agents/backtest-reviewer.md` and follow it exactly,
read-only. Same role, same rules, same answer format.

## Review 1 - after the data download and the leak test (2026-12-03)

VERDICT: PASS WITH NOTES (no BLOCKER)

- Data access, ratings, rho fit, v5 rows: only history before the kickoff day. No full-season or closing-price inputs.
- Locked seasons: nothing loads them; tuning loader holds 2223, 2324, 2425 only. Checksums of 24 tuning files OK.
- NOTE: `--final` guard and FINAL_LOCK not built yet. **Response:** build backtest/final.ts and make `npm run backtest -- --final` work before checkpoint 3.
- NOTE: learned blend weights are cross-fitted across seasons (2023/24 scored with weights from 2024/25). **Response:** kept, because it is one shared setting per market group, but it is stated plainly in the report limits. Walk-forward is impossible here because the warm-up season is not scored.
- NOTE: the 3-hour rule was not tested directly. **Response:** fixed, two direct store tests added.
- NOTE: proxies `lateSeason` and `refereeCorners` did nothing. **Response:** will be implemented before their experiments are run; none is run until then.
- NOTE: no code version in logged rows. **Response:** fixed, every result stores the git commit.
- NOTE: DNB picks had no closing price. **Response:** fixed, AH 0 is keyed as DNB.
- NOTE: logit blend did not renormalise 1X2. **Response:** fixed.
- NOTE: corner/SOT calibration counted both sides. **Response:** fixed, one side per line.
- NOTE: sandbox does not block net, tls, http2, child_process. **Response:** accepted, no backtest code uses them; child_process is used only to read the git commit.
- NOTE: maths spot checks all correct; goalGrid engine change is safe.
