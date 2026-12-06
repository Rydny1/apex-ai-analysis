# Backtest 2 report

## 1. Verdict

**The bookmaker's price is the best estimate APEX has. No correction, tag or lower league beat it. The only possible edge, Portugal's big 3 (Benfica, Porto, Sporting) at odds of 1.45 or less, is small and unproven. So v6 stakes only that, 1% per bet, live from run one, until 60 settled bets judge it. Everything else becomes information, not a bet.**

| Question | Answer |
|---|---|
| Does a correction on the bookie's chance help? | No. Gain in log-loss is about 0.0005 at most, negative on validation and seen for several groups. |
| Do any of the 14 tags work? | No. 0 of 14 pass. |
| Does any league, bet type and odds band beat the market? | No. 0 of 318 cells pass. None even reached tuning z 3. |
| Are lower leagues worth adding? | No. Rule A there: hit 80.9% / ROI -0.7% (tuning), hit 82.8% / ROI +1.6% (validation, z 0.7). |
| Is Portugal big 3 an edge? | Maybe. Passes its own named test. Weak: validation z 0.5. See section 5. |
| Do slips beat singles? | Not proven. Same legs, higher variance. |
| Did the Lab find anything? | No. 10 ideas, 0 kept. One looked good on tuning and flipped on validation (idea 6). |

Seasons used: tuning 2016/17, 2017/18, 2018/19, 2021/22. Validation 2022/23, 2023/24, 2024/25. Seen-before (opened in backtest 1, never decisive): 2025/26, 2026/27. Empty-stadium seasons 2019/20 and 2020/21 are out. The real final test is the live EDGE list, judged at 60 settled bets.

## 2. Decisions taken (apex-lead, Rydny not asked)

| # | Decision | Why |
|---|---|---|
| 1 | No favourite correction. Power de-vig only. | Log-loss gain is 0.0005 at most, too small to matter, and negative for some groups on validation and seen (`results/final.txt`). |
| 2 | Tag list in v6 is empty. | 0 of 14 pass. |
| 3 | EDGE list = Portugal big 3 at odds 1.45 or less, live from run one at 1%, judged at 60 settled bets. | Passes the named test, but fragile. |
| 4 | Lower leagues out. | No edge, 0.4 picks a week in seen. |
| 5 | No slips in v6. | No proof they add edge. |
| 6 | Flat staking. 1% per EDGE pick, until 60 settled bets. T1/T2 get no stake. | Plain T1/T2 flat staking lost money (section 6). |
| 7 | T1/T2 kept as information only: shown, tracked, settled, labelled "no stake", never in slips. | Honest and costs nothing. |
| 8 | Lab closed at idea 10 (plateau rule: 10 in a row with no gain). About 0.2 of the 20 hours used. | D7 in `backtest2/DECISIONS.md`. |

All rules were written before the runs (D1 to D6). No pass mark was changed.

## 3. Picks by tier (rule A: chance at least 70% AND beats break-even)

Hit rate is next to profit. "Stated" is the chance APEX claimed. Tuning rows are in-sample (corrections learned there).

**Top leagues (E0 E1 SP1 I1 D1 F1 N1 P1)**

| Era | Tier | Picks (per week) | Stated | Real hit rate | Avg odds | ROI | z | Longest losing run |
|---|---|---|---|---|---|---|---|---|
| Tuning | T1 (80%+) | 559 (3.1) | 85.1% | 84.3% | 1.18 | -0.8% | -0.4 | 3 |
| Tuning | T2 (70-80%) | 381 (2.1) | 75.8% | 72.4% | 1.32 | -4.2% | -1.4 | 5 |
| Tuning | All | 940 (5.2) | 81.3% | 79.5% | 1.24 | -2.2% | -1.3 | 4 |
| Validation | T1 | 310 (2.3) | 85.1% | 82.3% | 1.18 | -3.2% | -1.2 | 3 |
| Validation | T2 | 357 (2.6) | 75.2% | 78.7% | 1.33 | +5.0% | 1.7 | 4 |
| Validation | All | 667 (4.9) | 79.8% | 80.4% | 1.26 | +1.2% | 0.6 | 4 |
| Seen | All | 5 (0.1) | 82.0% | 100% | 1.22 | +22.2% | n/a | 0 |

Read this table plainly:
- Stated and real hit rate agree within about 1 to 3.5 points. The chances are honest.
- ROI is near zero. That is what a fair price minus the bookie's margin looks like. The T2 +5.0% on validation is one noisy cell (tuning T2 was -4.2%). Do not call T2 profitable.
- Seen has 5 picks. The 100% means nothing.
- Calibration check, top: stated 74.3% vs real 73.3% (tuning) and 74.2% vs 74.6% (validation) in the 70-80% band; stated 84.2% vs real 84.5% and 84.0% vs 83.8% in the 80-90% band. See `docs/images/backtest2/calibration.png`.

**Lower leagues (E2 E3 SC0 SC1 D2 I2 SP2 F2 B1 G1 T1)**

| Era | Picks (per week) | Stated | Real hit rate | Avg odds | ROI | z |
|---|---|---|---|---|---|---|
| Tuning | 330 (1.8) | 81.7% | 80.9% | 1.23 | -0.7% | -0.3 |
| Validation | 454 (3.3) | 82.0% | 82.8% | 1.23 | +1.6% | 0.7 |
| Seen | 23 (0.4) | 85.1% | 91.3% | 1.18 | +7.6% | 1.1 |

No edge.

**Why seen has almost no picks.** The bookie margin in the top-8 leagues rose from about 4.8-5.6% (2016/17 to 2024/25) to about 6.7% in 2025/26 and 6.8% in 2026/27 (recomputed from the raw average 1X2 prices by the reviewer; not saved in `results/`). Rule A needs the chance to beat break-even, and a thicker margin removes most of those picks. So rule A is margin-sensitive: **the live price source decides whether APEX makes any picks at all.** Pinnacle closing odds are missing for more than half of 2025/26 and all of 2026/27.

Diagnostic only (rule B, no break-even filter): top tuning 2,024 picks, hit 78.6%, ROI -1.2%; validation 1,476 picks, hit 78.7%, ROI +0.4%; seen 665 picks, hit 76.7%, ROI -2.6%. Per-season ROI of rule A (top) runs from -4.4% to +5.1% across the seven non-seen seasons. That is the normal spread of luck.

## 4. Tags (14, written down before the run, `backtest2/TAGS.md`)

Rule: effect must have the written direction in both periods, tuning z at least 2, validation z at least 1, and the bet edge must be real. **0 of 14 pass.**

| Tag | Tuning effect (z) | Validation effect (z) | Tuning bet edge, ROI pts (z) | Validation bet edge, ROI pts (z) | Bet hit rate (tuning / validation) | Verdict |
|---|---|---|---|---|---|---|
| title_race | -0.072 (-0.8) | -0.136 (-1.2) | 1.9 (0.4) | -5.9 (-0.9) | 50.7% / 46.8% | FAIL |
| europe_race | -0.101 (-1.9) | -0.039 (-0.7) | -4.2 (-1.5) | 0.7 (0.2) | 47.1% / 49.8% | FAIL |
| relegation_fight | 0.027 (0.6) | 0.013 (0.3) | 1.5 (0.7) | 1.3 (0.5) | 51.3% / 51.1% | FAIL |
| nothing_to_play_for | 0.090 (1.4) | 0.040 (0.5) | -3.6 (-1.1) | 0.1 (0.0) | 47.9% / 49.2% | FAIL |
| six_pointer | 0.000 (0.0) | -0.180 (-0.8) | 6.4 (0.6) | 22.5 (1.8) | 55.0% / 63.0% | FAIL |
| final_matchday | 0.074 (0.7) | -0.010 (-0.1) | 6.7 (1.5) | 4.4 (0.8) | 65.4% / 62.0% | FAIL |
| short_rest | -0.022 (-0.2) | 0.207 (1.4) | -3.2 (-0.5) | -14.4 (-1.7) | 48.4% / 40.6% | FAIL |
| three_in_seven | -0.105 (-1.3) | 0.055 (0.6) | 4.3 (1.0) | -3.0 (-0.6) | 52.5% / 48.0% | FAIL |
| long_break | -0.001 (-0.0) | -0.003 (-0.1) | -0.0 (-0.0) | -0.2 (-0.1) | 50.1% / 49.9% | FAIL |
| derby | -0.091 (-1.2) | -0.155 (-1.7) | 6.6 (1.3) | 12.1 (1.9) | 48.8% / 51.7% | FAIL |
| promoted_first8 | -0.078 (-1.0) | -0.059 (-0.9) | 3.1 (0.7) | 3.5 (1.0) | 51.4% / 51.6% | FAIL |
| losing_streak_3 | 0.075 (1.8) | 0.027 (0.5) | 0.9 (0.4) | 0.5 (0.2) | 51.0% / 50.3% | FAIL |
| winning_streak_5 | -0.132 (-1.7) | -0.054 (-0.6) | 0.2 (0.1) | 0.7 (0.2) | 50.3% / 50.9% | FAIL |
| strong_home_fav | -0.099 (-2.3) | -0.076 (-1.5) | -1.1 (-0.5) | -2.0 (-0.8) | 48.6% / 46.7% | FAIL |

Chart: `docs/images/backtest2/tags.png`. No tag "leans real". Closest calls:
- **Derby** (fewer goals): right direction in tuning and validation (hit rate of the bet 48.8% and 51.7%), but the bet edge flipped to -7.5% (z -0.8) in the seen seasons. Bet edge +6.6 and +12.1 ROI points, but tuning z only 1.3 (needs 2) and the validation edge rests on about 300 rows. Fail.
- **Six-pointer**: no effect in tuning (n = 80), so the validation edge is noise. Fail.
- **Strong home favourite**: effect negative in every era. Fail.

Not tested, with reasons in TAGS.md: Europe midweek, new manager, top scorer, keeper, injuries, lineups. The data files do not carry them.

Limits: the same-day mirrored rows (both teams tagged) pull the effect towards zero a little. `promoted_first8` in E1 also marks teams that fell from E0. The E0 derby list lacks Middlesbrough v Sunderland (2 tuning rows). None of this is likely to flip a verdict (promoted_first8 was not re-run with a changed definition).

## 5. EDGE list per season

Scan: 318 cells (league x bet type x odds band). **0 pass** the bar (tuning n 150+, z 3+, validation n 60+, z 1+, positive in 3 of 4 and 2 of 3 seasons). Not one cell reached tuning z 3. At odds near 1.25 and n near 200, z 3 needs about 10% ROI. Best tuning cells, to show what luck looks like:

| Cell | Tuning n, ROI (z) | Validation n, ROI (z) |
|---|---|---|
| P1 favourite 1.30 or less | 192, hit 88.0%, +5.2% (1.8) | 166, hit 88.0%, +5.0% (1.6) |
| E1 favourite 1.45 to 1.65 | n 200, hit 68.0%, +6.6% (z 1.3) | n 154, hit 60.4%, -5.2% (z -0.8) |
| E1 under 2.5 at 2.0 to 3.0 | n 357, hit 49.3%, +6.2% (z 1.1) | n 323, hit 41.8%, -8.6% (z -1.4) |

**Portugal big 3 as favourites at 1X2 odds 1.45 or less** (named test, plain bar from D2: ROI above 0 in tuning and validation, at least 100 bets, 3 of 4 and 2 of 3 seasons positive). **Passes**, mechanically.

| Era | Bets | Hit rate | Fair chance | Avg odds | ROI | z | Seasons positive |
|---|---|---|---|---|---|---|---|
| Tuning | 286 | 84.3% | 78.1% | 1.26 | +5.7% | 2.0 | 3 of 4 |
| Validation | 221 | 82.4% | 79.1% | 1.25 | +1.7% | 0.5 | 2 of 3 |
| Seen | 108 | 84.3% | 78.9% | 1.24 | +4.6% | 1.0 | n/a |

Chart: `docs/images/backtest2/big3.png`. Why this is not proof:
- Validation z is 0.5. 2024/25 lost 3.7%.
- It fails the general scan bar.
- The idea came from a chat lab that had already looked at these seasons, so validation is not a clean test. Pooled, about 615 bets, about 4% ROI, z about 2. That is a lead, not a result.
- Our price vs Pinnacle close: tuning 1.262 vs 1.275, validation 1.248 vs 1.247, seen 1.258 vs 1.264 (seen covers only 39 of 108 bets). We do not beat the sharp price. The edge, if real, comes from a hit rate above what the market says.

## 6. Slips versus singles, and staking

**Slips** (big 3 legs only, best chances in the window, different matches, same total stake):

| Slip | Era | Slips | Slip hit rate | Slip ROI | Same legs as singles: hit rate, ROI |
|---|---|---|---|---|---|
| Double | Tuning | 101 | 73.3% | +11.1% | 86.6%, +6.5% |
| Double | Validation | 74 | 70.3% | +2.8% | 84.5%, +1.9% |
| Double | Seen | 36 | 75.0% | +9.9% | 87.5%, +6.2% |
| Treble | Tuning | 48 | 54.2% | +10.2% | 82.6%, +4.2% |
| Treble | Validation | 45 | 64.4% | +24.9% | 84.4%, +4.6% |
| Treble | Seen | 23 | 65.2% | +24.8% | 82.6%, +3.2% |

Longest losing runs: doubles 4 / 3 / 1, trebles 6 / 4 / 2 (tuning / validation / seen). A slip of positive legs just multiplies the per-leg edge and the swings. The +24.9% treble figure is mostly luck. **No proof slips add edge.** Not built in v6.

**Staking** (start at 100, stake sized from the bank at window open, 6% cap per window):

| Set | Era | Method | Bets | Hit rate | Growth | Worst drop |
|---|---|---|---|---|---|---|
| EDGE (big 3) | Tuning | Flat 2% | 286 | 84.3% | +36.6% | 8.2% |
| EDGE | Tuning | Quarter Kelly | 286 | 84.3% | +32.3% | 7.5% |
| EDGE | Validation | Flat 2% | 221 | 82.4% | +6.4% | 14.7% |
| EDGE | Validation | Quarter Kelly | 221 | 82.4% | +9.1% | 13.0% |
| EDGE | Seen | Flat 2% | 108 | 84.3% | +9.8% | 9.6% |
| EDGE | Seen | Quarter Kelly | 108 | 84.3% | +7.9% | 8.7% |
| Rule A T1+T2 | Tuning | Flat 1% / 1.5% | 676 | 81.1% | -20.2% | 25.5% |
| Rule A T1+T2 | Validation | Flat | 488 | 81.6% | -0.7% | 11.5% |
| Rule A T1+T2 | Tuning | Quarter Kelly | 348 | 81.6% | -2.9% | 4.9% |

- The flat run takes fewer bets than there are picks (676 vs 940 in tuning) because the 6% window cap leaves out the lowest-ranked ones.
- Plain T1/T2 flat staking is a bad idea. That is why they get no stake.
- Flat versus Kelly on EDGE is not a clean test: the 2% cap binds on most bets, and results go both ways. No winner. Flat chosen for simplicity.
- The week stop at -10% never fires by construction (one Tuesday and one Friday window, each capped at 6%). "Stopped 0" proves nothing. Do not claim it protected anything.
- Chart: `docs/images/backtest2/bankroll.png`.

## 7. Lab log

Ten ideas, filters on line context, run on tuning first. Bar for idea N: tuning z at least 1.5 + 0.03N and validation z at least 1.0 + 0.03N. **0 kept.** The cycle stopped at idea 10 (10 in a row with no gain).

| # | Idea | Tuning | Validation |
|---|---|---|---|
| 1 | Dead-rubber Over 2.5, late season, both mid-table | n 54, hit 50.0%, ROI -5.5% | n 36, hit 47.2%, ROI -11.5% (too few to count) |
| 2 | Home favourite vs a tired away side | n 6, hit 83.3%, ROI +23.8% | n 3 (too few to count) |
| 3 | Back home team after 3 straight losses | n 478, hit 48.7%, ROI 0.0% | n 345, hit 43.8%, ROI -9.1%, z -1.6 |
| 4 | Draw when expected goals low and sides balanced | n 472, hit 29.9%, ROI -5.9% | n 336, hit 31.5%, ROI -0.7%, z -0.1 |
| 5 | Lower-league home draw-no-bet with table gap | n 29, hit 50.0%, ROI -4.8% | n 33, hit 52.2%, ROI -3.0% (too few to count) |
| 6 | AH underdog +1.5 against a favourite at 1.30 or less | n 346, hit 55.5%, ROI +11.2%, z 2.1 | n 201, hit 44.3%, ROI -12.9%, z -1.9 |
| 7 | Under 2.5 against a favourite at 1.30 or less | n 706, hit 41.8%, ROI -3.1% | n 456, hit 34.0%, ROI -20.5% |
| 8 | Lower-league home favourites at 1.45 to 1.70 | n 861, hit 61.9%, ROI -1.3% | n 646, hit 60.4%, ROI -3.9% |
| 9 | High expected-goals Over in April-May | n 0 (conditions contradicted each other, weak design) | n/a |
| 10 | Lower-league home underdog AH +0.25 or +0.5 | n 1,261, hit 52.4%, ROI -7.0%, z -2.8 | n 1,100, hit 53.5%, ROI -4.7% |

Idea 6 is the textbook lucky tuning win. It went from +11.2% to -12.9%. That is why we do not trust a single good tuning number. Chart: `docs/images/backtest2/lab.png`. Next Lab cycle rule (D7): an idea with under 100 tuning bets is rejected before it runs and does not count in the streak. The Lab only used 10 of the allowed 80 ideas. Bold ideas were welcome, but nothing passed the plateau test.

## 8. What could not be tested, and process notes

- Europe midweek, new manager, top scorer, keeper tags; injuries, lineups, Champions League: no data.
- Seen seasons: prices carry a bigger margin, 5 picks only, Pinnacle close missing for more than half of 2025/26 and all of 2026/27. They are not a judge.
- The big 3 idea is not a clean test (see section 5).
- Reviewer milestone 1 ran late and returned BLOCKED. Milestone 2 also returned BLOCKED. All blockers were fixed and all results re-run on the current code (`backtest2/REVIEWS.md`). No verdict changed. The Lab started before milestone 2 cleared; Lab ideas stand because they used tuning numbers only and no verdict moved.
- Fixes after review: games-left in the half-played season and in SC1, tag control rows, picks per week (real calendar weeks), worst drop (kickoff order), Kelly chance (no double count). Disclosed and not changed, so we do not tune after the fact: promoted_first8 definition, the missing derby pair, the tag pass rule.
- Pre-registration: `backtest2/` was committed only after the runs (commit e5fbe8b), so the commit does not prove the tags were written first. The TAGS.md hash (4e8067c1a80a) and file times are the only evidence.
- All data: `backtest2/data/raw/` (checksums in CHECKSUMS.txt). No keys, no network after the one-time download.
