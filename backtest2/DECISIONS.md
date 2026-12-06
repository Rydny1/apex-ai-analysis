# Backtest 2 decisions (apex-lead, fixed before any tag, edge scan or Lab idea ran) 2026-12-06

Each was put to the `apex-lead` agent; its answer is the decision. Agent files are not registered as subagent types in this session,
so each lead / reviewer call is a general-purpose agent told to read and follow `.claude/agents/<name>.md` (read-only).

- D1 Tag pass rule: keep TAGS.md exactly (direction both periods; halved ROI edge >= +2.0 pts in both; tuning edge z >= 2.0; validation z >= 1.0). Reason: false-pass chance about 5% over 14 tags.
- D2 EDGE scan bar: tuning n>=150, ROI>0, z>=3.0; validation n>=60, ROI>0, z>=1.0; positive in >=3 of 4 tuning seasons and >=2 of 3 validation seasons. ~400 cells. Portugal big 3 at <=1.45 is a named hypothesis: tuning ROI>0, validation ROI>0, n>=100 combined, positive in >=3 of 4 tuning seasons AND >=2 of 3 validation seasons (fixed count, not "most").
- D3 Lab gain: qualifying idea needs tuning n>=100, ROI>0, z>=1.5+0.03N; validation n>=60, ROI>0, z>=1.0+0.03N, >=2 of 3 validation seasons positive, <50% bet overlap with kept edges. Qualifier resets plateau counter; 10 non-qualifiers in a row stops; max 3 edges kept (reviewer must pass them). ADDED: `lab-researcher` sees full TUNING numbers but only KEPT/KILLED for validation, never validation ROI or z.
- D4 Pick engine: literal rule (corrected chance >= 70% AND beats break-even) is the headline. "No break-even filter" is a diagnostic only, never used for staking or slips. Quarter-line AH excluded from picks and calibration; whole-line AH push is void (not in hit rate or calibration, stake returned in profit).
- D5 Staking: every stake in a run window is sized from the bankroll at the moment the window opens. The -10% week stop is checked when each window opens; a stop skips the next window. If the 6% cap would be broken, take picks in rank order (EDGE first, then by corrected chance) until 6% is used. Kickoff-order settlement is only for worst drop and losing runs. Flat T2 1%, T1 1.5%, EDGE 2%; quarter Kelly capped 2%, skip below 0.25%.
- D6 Slips: only EDGE picks in the window, ranked by corrected chance; a window with fewer than k EDGE picks on different matches gets no k-leg slip; skip a next pick on a match already used; at most one 2-leg and one 3-leg slip per window; compare to same legs as singles at equal total stake.

## Post-review log (reviewer milestone 1 came back AFTER the engine, tag, edge and staking runs, so it is not a clean "before" checkpoint)
- TAGS.md was written 2026-12-06 before any tag ran; sha256 prefix 4e8067c1a80a is printed in results/tags.txt. backtest2/ was committed afterwards (e5fbe8b), after the runs, so only the hash and file times are evidence of order.
- BLOCKER fixed (features.ts): in the in-progress 2026/27 season "matches left" was computed from the partial file. Now 2*(N-1) for double round-robin leagues. Only "seen" numbers changed (tuning and validation unchanged, no verdict changed). Old output kept in results/tags_before_fix.txt where it exists.
- Control group fix (tags.ts): untagged control rows now exclude the opponent row of every tagged match. No tag verdict changed (all 14 still FAIL).
- lib.ts eraOf now throws on an unknown season.
- Disclosed, not changed (changing definitions after the run would be tuning): promoted_first8 also marks teams relegated from E0 into E1 as "promoted"; the E0 derby list lacks Middlesbrough|Sunderland (2 matches); promoted_first8 runs on the top group only; the probability shift of a passing tag would have to be estimated on tuning only (moot, no tag passed); the tag pass rule measures edge against the untagged control, not against zero.
- Market note: average-price margin rises from about 5.0-5.3% (2016-2025) to 6.7% in 2025/26 and 2026/27, so break-even picks nearly vanish in the seen seasons; Pinnacle closing odds are missing for half of 2025/26 and all of 2026/27.
- Agent calls: apex-lead and reviewer first ran as general-purpose agents following their .md files (agent types were not yet registered); from Lab idea 1 on the real `lab-researcher`, `apex-lead`, `backtest-reviewer` types are used.

## D7 Lab cycle close (apex-lead, 2026-12-06)
- Question: ten ideas in a row without a qualifying gain (ideas 2, 5, 9 had fewer than 100 tuning bets and idea 1 had 54). Close now or discount the narrow ones?
- Decision: close the cycle now under the literal plateau rule (10 in a row). Not extended. For the January cycle only: an idea whose tuning sample is under 100 bets is rejected before it runs and does not count toward the streak.
- Reason: changing the stop rule after seeing ten failures moves the goalposts; idea 6 (tuning z +2.1, validation z -1.9) shows what a lucky tuning win looks like; the five proper tests (n 472-1261) were flat or negative. About 19.8 of the 20 hours were unused; the stop was by the plateau rule, not by time.
