# APEX Lab log (cycle 1, inside backtest 2)

Rules (APEX v6 section 8 + DECISIONS.md D3): one idea at a time, any bold angle, only proof counts. Bar for idea N: tuning z >= 1.5 + 0.03 N
and validation z >= 1.0 + 0.03 N, positive in 2 of 3 validation seasons, under 50% overlap with kept edges. Stop at 80 ideas, 20 hours, or 10 in a
row with no gain. Max 3 edges out. **This file shows tuning numbers and the verdict only** (validation hidden from the idea generator).

Tuning seasons: 2016/17, 2017/18, 2018/19, 2021/22. All profit at the market-average pre-match price, 1 unit per bet, push = stake back.

## What is already known (tuning only)
- Bookie chance is almost right: the favourite correction is tiny (result market: +1.3 points at 70%; over/under none; Asian handicap none).
- Soft-factor tags (14 tested, top leagues): none showed a reliable edge; derby and six-pointer had fewer goals only in some seasons.
- Portugal big 3 at odds <= 1.45 is already on the EDGE list (do not re-propose it).
- Scan of league x bet type x odds band (318 cells): best tuning cells were P1 favourite <=1.30 (ROI +5.2%, z 1.8), E1 favourite 1.45-1.65 (+6.6%, z 1.3), E1 under 2.5 at 2.0-3.0 (+6.2%, z 1.1). None cleared z 3.
- Margins: average price carries about 5% margin in 2016-2025 files, 6.7% in 2025/26.

## Facts an idea can use (all known before kickoff)
league, season month, weekday, market (H D A over under AH home AA away), odds, de-vigged chance p, corrected chance, handicap line, is-favourite flag,
expected total goals and goal difference implied by the odds, draw odds, home odds, away odds, team table rank / points / games left / days since last
match / played 2 in last 6 days / 3 losses in a row / 5 wins in a row / promoted flag, derby flag, fraction of season played. Prices are market averages only.
Not available: injuries, lineups, weather, referee, shots, corners, cards, European fixtures.
Lab started 2026-12-06T05:18:36Z

## Idea 1: Dead-rubber Over 2.5 (late season, both mid-table)
- Reason: No tag used table position with games left; neither side has anything at stake.
- Tuning result: n 54, hit 50.0%, avg odds 1.92, ROI -5.5%, z -0.4 (bar 1.5), tuning seasons positive 2/4
- Verdict: KILLED. (Validation numbers are withheld from this file; see the final report.)

## Idea 2: Home favourite 1.30-1.70 vs a tired away side (played 2 in last 6 days), home rested 5+ days
- Reason: Objective schedule fact not yet used; clear rest gap on top of a short-priced favourite.
- Tuning result: n 6, hit 83.3%, avg odds 1.50, ROI 23.8%, z 0.9 (bar 1.6), tuning seasons positive 3/4
- Verdict: KILLED. (Validation numbers are withheld from this file; see the final report.)

## Idea 3: Back home team after 3 straight league losses, odds 1.60-2.40, 25%+ of season played
- Reason: Market may overreact to a losing streak; flag is common enough for 150+ bets.
- Tuning result: n 478, hit 48.7%, avg odds 2.07, ROI 0.0%, z 0.0 (bar 1.6), tuning seasons positive 2/4
- Verdict: KILLED. (Validation numbers are withheld from this file; see the final report.)

## Idea 4: Draw when expected goals <= 2.40, home/away chances within 0.06, draw odds 3.10-3.90
- Reason: Draw market untested; mirrors the low-scoring E1 under cell.
- Tuning result: n 472, hit 29.9%, avg odds 3.15, ROI -5.9%, z -0.9 (bar 1.6), tuning seasons positive 2/4
- Verdict: KILLED. (Validation numbers are withheld from this file; see the final report.)

## Idea 5: Lower leagues: home at AH 0 (DNB), odds 1.70-2.30, home top 6, away bottom half, 25%+ played
- Reason: Lower-league group rule on the draw-no-bet price; table gap on thin markets.
- Tuning result: n 29, hit 50.0%, avg odds 1.92, ROI -4.8%, z -0.3 (bar 1.6), tuning seasons positive 2/4
- Verdict: KILLED. (Validation numbers are withheld from this file; see the final report.)

## Idea 6: AH underdog +1.5 when the favourite is <= 1.30, dog odds 1.80-2.20
- Reason: Short favourites looked slightly underpriced; untested other side.
- Tuning result: n 346, hit 55.5%, avg odds 2.01, ROI 11.2%, z 2.1 (bar 1.7), tuning seasons positive 3/4
- Verdict: KILLED. (Validation numbers are withheld from this file; see the final report.)

## Idea 7: Under 2.5 when the favourite is <= 1.30, under odds 2.00-2.60
- Reason: Same structural claim as idea 6 on the goals market: blowouts overpriced.
- Tuning result: n 706, hit 41.8%, avg odds 2.34, ROI -3.1%, z -0.7 (bar 1.7), tuning seasons positive 2/4
- Verdict: KILLED. (Validation numbers are withheld from this file; see the final report.)

## Idea 8: Lower leagues pooled: home favourite at 1.45-1.70, 25%+ of season played
- Reason: Pooled lower-league version of the best untouched favourite cell.
- Tuning result: n 861, hit 61.9%, avg odds 1.60, ROI -1.3%, z -0.5 (bar 1.7), tuning seasons positive 2/4
- Verdict: KILLED. (Validation numbers are withheld from this file; see the final report.)

## Idea 9: Over 2.5, expected goals >= 3.1, N1/D1/D2/B1, April-May, over odds 1.65-2.00
- Reason: Month-of-season effect on the goals market untested; late-season open play.
- Tuning result: n 0, hit n/a, avg odds n/a, ROI n/a, z n/a (bar 1.8), tuning seasons positive 0/4
- Verdict: KILLED. (Validation numbers are withheld from this file; see the final report.)

## Idea 10: Lower leagues: home underdog AH +0.25 or +0.5, odds 1.85-2.15
- Reason: Underdog side of the handicap in thin markets; wide net with no table filter.
- Tuning result: n 1261, hit 52.4%, avg odds 1.95, ROI -7.0%, z -2.8 (bar 1.8), tuning seasons positive 0/4
- Verdict: KILLED. (Validation numbers are withheld from this file; see the final report.)
