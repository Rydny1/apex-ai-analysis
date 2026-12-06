# Reviewer log (backtest-reviewer)

## Milestone 1 - BLOCKED, fixed
Ran late (after tags, edge, staking). Fixed: games-left bug in the half-played 2026/27 season (features.ts), tag control rows contaminated by opponent mirror rows (tags.ts), eraOf now throws on an unknown season. All 14 tags still FAIL after the fixes. Disclosed, not changed (changing a definition after seeing results would be tuning): promoted_first8 also marks teams relegated from E0 into E1; E0 derby list lacks Middlesbrough|Sunderland; promoted_first8 is top group only; tag pass rule is edge against the untagged control.

## Milestone 2 (tags, edge) - BLOCKED, fixed
Found and fixed:
- Output files older than the code. Re-ran engine, tags, edge, staking, leak (7 of 7 pass) and the charts on the current code. Old files kept as `*_before_fix2.txt`. Verdicts did not change: 0 of 14 tags, 0 of 318 scan cells, Portugal big 3 still passes its named test.
- staking.txt was cut short. Now complete.
- SC1 plays 36 games with 10 teams, so the games-left rule was wrong there. SC1 now has no table tags (lower group only, information only).
- Picks per week used 38 weeks per season. Now counts real calendar weeks with matches. Only the "per week" column changed (for example top rule A tuning 6.2 became 5.2 per week).
- Worst drop was taken at window end. Now taken after every bet in kickoff order (EDGE tuning 8.1% became 8.2%, rule A tuning 24.9% became 25.5%).
- EDGE Kelly chance double-counted. Uplift is now hit rate minus mean corrected chance (2.40 points, was 3.08).
Disclosed, not changed:
- E0 derby pair Middlesbrough|Sunderland missing (2 tuning rows, cannot change the verdict).
- promoted_first8 in 2016/17 and 2021/22 has no previous file; those rows sit in the control.
- Mirrored rows dilute team tags that tag both sides.
- The -10% week stop can never fire (a week holds one Tuesday and one Friday window, each capped at 6%). "Stopped 0" proves nothing.
- Kelly hits its 2% cap on most EDGE bets, so flat versus Kelly is not a real test.
- Lab ideas 1-3 started before this review was cleared. Lab ideas stand: they use tuning numbers only, and no tag or scan verdict changed after the re-run.
Claims the report must not make (all respected): big 3 is proven; slips add edge; Kelly beats flat; T2 is profitable; seen-era rule A numbers (5 picks); any tag "leans real"; lower leagues earn a place.

## Final check
See the end of this file once run.

## Final check
Reviewer final check: BLOCKED on unsourced margin shares, Lab validation numbers shown as "not run", and a log-loss claim that was too strong. All fixed in the report and proposal. Hit rates added next to profit in the tag, scan, Lab and slip tables. Practice-length limit stated (6 weeks is about 13 bets).
