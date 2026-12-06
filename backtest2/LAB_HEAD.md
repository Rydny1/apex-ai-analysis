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
