# APEX: brief for external review

Written 2026-12-06 by Rydny (owner) with Claude. You are being asked to review a football betting
prediction system called APEX: its goal, what was built, how it was tested, what the numbers
say, and where it should go next. Please be critical. Disagree where you see mistakes. The goal is
better results, not agreement.

---

## 1. The owner and the goal

- Owner: Rydny, computer science student in Riga, Latvia. Bets on football with Olybet (a Baltic
  bookmaker). Grew up with the African "bet slip" culture: combining 5 to 50 matches for big odds.
- **Main goal: make money from football betting with a system that picks matches with a high hit
  rate (ideally 80% or more) at odds that still pay.**
- He wants the system to:
  - pick the most likely outcomes first, then check there is some edge,
  - use real data and also "soft factors" (motivation, team dynamics, injuries, form, must-win
    games), because he believes human intuition about football is real and can be measured,
  - run automatically twice a week and email picks,
  - improve itself over time (an iterative "Lab"),
  - be efficient, cheap (free tiers where possible) and reliable.
- Constraints:
  - One bookmaker (Olybet). No interest in shopping prices across several bookmakers.
  - No automatic bet placing (Claude will not place real-money bets, Olybet has no betting API,
    bots usually break bookmaker terms).
  - Budget: about EUR 1 per month for AI. Gemini free tier (no Google Search), Tavily free tier
    (1,000 searches a month), the-odds-api free tier (500 credits a month), football-data.co.uk
    free CSV files.
  - He decided against a practice period: v6 goes live from the first run.

---

## 2. The system today (APEX v6, approved design, being built)

**Stack:** Next.js app on Vercel, Supabase (Postgres, auth), GitHub Actions runs the engine on a
schedule (Tuesday and Friday 08:00 Riga), Resend for email, Claude Sonnet for a final BET/SKIP
verdict on the top 10 matches, Gemini (free) + Tavily (free) for news reading.

**Engine, step by step**

| Stage | What it does |
|---|---|
| S1 Scan | Fixtures for the run window, 9 competitions (Premier League, Championship, La Liga, Serie A, Bundesliga, Ligue 1, Eredivisie, Primeira Liga, Champions League) |
| S2 Odds | One odds call per league (the-odds-api, region eu). Market average, Olybet if available |
| S3 Base probability | Bookmaker odds with the margin removed (power method). No correction (backtest 2 found none worth keeping) |
| S4 Tags | Empty. None of 14 soft-factor tags passed |
| S5 News check | Shortlist only: injuries, suspensions, expected lineups, off-pitch trouble, each with a quote and source. Does not change the probability. Saved for later testing |
| S6 Picks | T1 = 80%+ chance, T2 = 70-80%. Shown as information only, no stake. One EDGE rule: Portugal big 3 (Benfica, Porto, Sporting) as favourites at odds 1.45 or lower, 1% of bankroll per bet, judged after 60 bets |
| S7 Verdict | Claude: BET or SKIP with reasons, top 10 matches |
| S8 Output | Email + app. Each pick: match, market, odds, chance, break-even, tier, stake, reason |
| Tracking | Every pick settled automatically, weekly summary |
| Lab | Self-improvement loop twice a season, stops at 80 ideas or 10 in a row with no gain. Next one (January) tests whether the news flags predict results |

**Markets:** match result, over/under goals, Asian handicap (only markets with real odds).
**Removed:** corners, shots, cards, fouls, Brazil, basketball, slips, lower leagues, our own stats
model, the 60-70% band.

**Agents used to build and test (Claude Code)**

| Agent | Job |
|---|---|
| Builder | Builds and runs everything |
| Reviewer (Opus, read-only) | Looks for data leaks, luck, rule breaks, claims that do not match numbers. Verdict PASS or BLOCKED |
| Lead (Opus, read-only) | Makes decisions instead of the owner, logs them |
| Lab researcher (Sonnet, read-only) | Proposes the next idea in a Lab cycle |

---

## 3. How we got here (the last few days)

### 3.1 The old system (v4.3)
Ran but produced zero picks, ever. 7 bugs found:
1. One signal fed empty data, then the code required 3 signals when only 2 were possible. Every
   match became NO-PICK.
2. Odds requested with an invalid sport key and exact team-name matching. No odds found.
3. A "value gate" hid every pick without a 2-3% edge over the bookmaker.
4. Only one market (over 2.5) ever priced.
5. Calls spaced 6 seconds apart inside a 5-minute server limit: runs timed out.
6. The AI reading of news was paid for and thrown away.
7. About six separate checkpoints each killed matches.

### 3.2 v5 (rebuilt)
Picks working, 172 betting lines per match including corners, shots, cards, fouls, bookmaker
blend 60/40 with our own stats model, Gemini research, Claude verdict, automation, email.
First real run: 60 matches, 7 BET picks.

### 3.3 Backtest 1 (v5 on past data)
- Data: football-data.co.uk, 8 leagues, 2022/23 warm-up, 2023/24 + 2024/25 tuning, 2025/26 locked
  (run once), 2026/27 bonus. About 11,000 matches.
- Rules: no peeking at future data (with a leak test), locked season run once, one change per
  experiment, fixed pass marks, independent reviewer agent.
- Results:

| | Result |
|---|---|
| v5 hit rate | 64.0% / 62.3% tuning, **57.3% locked** |
| v5 calibration | Said 60-70%, won **54.9%** (9 points off) |
| v5 profit per euro | -0.3% / -2.6% tuning, **-10.45% locked** (flat-stake bankroll went to zero) |
| Our stats model blended with the bookmaker | Best weight for our model: **0** in every season |
| Bookmaker probability alone, best price | -2.75% per euro on the locked season |
| Best price across bookmakers | +2.6 to +3.1 points per euro (owner chose not to use) |
| Corners, shots on target | Off by 3 to 5 points in some seasons: dropped |
| Accumulators | 4-leg lost in 3 of 4 seasons; 10-leg "safe" slips won 0 times in 3 of 4 seasons |

### 3.4 Chat lab (Claude ran quick tests directly)
Data: a free copy of football-data.co.uk with average odds, 2000 to 2026, 38 leagues.
Tuning 2016-2021, test 2022-2026, survivors checked again on 2009-2015.

| Round | Idea | Result |
|---|---|---|
| 1 | Bet favourites | Odds 1.30 or lower win 80-84%, profit about 0% |
| 2 | Does Elo, form, streaks add to the odds? | Elo, form: no. Tiny real effects: favourites slightly underrated, lucky-streak teams slightly overrated |
| 3 | Turn those into bets with a 70%+ filter | Almost no bets clear break-even after the margin |
| 4 | Over/under shorter side | -1.6% to -6.2% |
| 5 | Fade lucky streaks / back unlucky favourites | -0.2% to -10.9% |
| 6 | Scan all leagues, favourites 1.45 or lower | 4 leagues positive in both periods (about what luck gives) |
| 7 | Re-test those 4 on 2009-2015 | Sweden -4.5%, China -0.4%, Serie A -5.9%, **Portugal +1.0%** |
| 8 | Why Portugal | Benfica 81.9% hit +1.6%, Porto 81.5% +1.5%, Sporting 81.6% +4.4% (2009-2026) |

APEX v6 logic on 29,711 matches (8 APEX leagues, 2016-2026):

| Band | Picks/week | Said | Won | Avg odds | Profit per euro (test period) |
|---|---|---|---|---|---|
| 60-70% | 20 | 64% | 64.0% | 1.52 | -3.1% |
| 70-80% | 8 | 74% | 76.0% | 1.32 | +0.5% |
| 80-90% | 3.6 | 84% | 85.1% | 1.18 | 0.0% |
| 90%+ | 1.3 | 92% | 90.3% | 1.08 | -2.4% |

Overall hit rate went from about 62% (v5) to about 69.5% (v6 logic), about 78% with T2 raised to
70%. Profit about -2% (the bookmaker margin).

Slips from "most likely" picks: mostly negative and unstable across periods.
Slips from Portugal big 3 legs only:

| Period | Singles | Doubles | Trebles |
|---|---|---|---|
| 2009-2016 | 80.2% hit, +1.1% | 69.9% won, +10.1% | 53.7% won, +4.0% |
| 2016-2022 | 82.1% hit, +3.5% | 65.0% won, +4.1% | 50.7% won, +5.5% |
| 2022-2026 | 82.7% hit, +2.1% | 67.6% won, +2.1% | 56.9% won, +10.0% |

Soft factors computed from data (14 tags on 29,711 matches): none passed the strict rule. Leaning
real but small: relegation six-pointers and derbies have fewer goals, promoted teams overrated in
their first 8 games, final matchday has more goals. Adding them did not change picks or profit.

Basketball (dropped): NBA 23,551 games with spreads and totals. One small fatigue edge (home team
on the second night of back-to-back games vs a rested away team, away covers 53-55%), only
profitable at about 1.91 odds. EuroLeague: no free historical spreads/totals; home teams looked
slightly underrated on a small, old sample.

### 3.5 Backtest 2 (Claude Code, strict rules)
- Seasons: tuning 2016/17-2018/19 + 2021/22, COVID seasons excluded, validation 2022/23-2024/25,
  2025/26-2026/27 reported as "seen before".
- Top 8 leagues and 11 lower leagues.

| Question | Answer |
|---|---|
| Favourite correction | Log loss improves by 0.0005 at most: dropped |
| 14 soft-factor tags | 0 pass |
| Edge scan (league x bet type x odds band) | 0 of 318 pass |
| Lower leagues | No edge. Rule A: 80.9% hit, -0.7% tuning; 82.8%, +1.6% (z 0.7) validation |
| Portugal big 3 at 1.45 or lower | Tuning 84.3% hit, +5.7% (z 2.0). Validation 82.4%, +1.7% (z 0.5) |
| Slips | Not proven. Validation trebles +24.9% judged as luck |
| Lab | 10 ideas, 0 kept, stopped by the "10 in a row with no gain" rule. Idea 6 (Asian handicap +1.5 underdog vs short favourite) went +11.2% tuning to -12.9% validation |

Known weaknesses of backtest 2:
- The Portugal idea came from a chat lab that had already seen these seasons, so its test is not
  fully clean.
- The bookmaker margin rose from about 5% to about 6.7% in 2025/26 and 2026/27. Only 5 top-league
  picks passed the rule there.
- Two reviewer milestones returned BLOCKED (fixed and re-run; no verdict changed).
- Not testable with the files: Europe midweek games, new manager, missing top scorer or keeper,
  injuries, lineups, Champions League.

### 3.6 Expectations for v6 (owner's numbers, honest)

| Item | Expectation |
|---|---|
| T1/T2 picks | about 85% / 76% hit, about -1 to -2% per euro, fewer picks due to higher margins |
| Portugal EDGE bets | 60-70 per season, about 82% hit |
| Money from EDGE at 1% stakes | about +1% of bankroll per season if the edge is real, about -1% if not |
| Running cost | about EUR 1 per month |

Self-rating: engineering and honesty 9/10, hit rate 8/10, money proven 3/10, overall 6/10.

---

## 4. The owner's beliefs (please engage with these directly)

1. "A 90% hit rate at good odds should be possible. We built AI for the impossible."
2. "Motivation is real: when a big club must win, they win. Squad value, form, team dynamics
   matter, and normal bettors use them through intuition."
3. "Intuition is mechanical: decisions backed by firm belief. Smart people can explain it; normal
   people cannot, but it still works."
4. "Some platforms really win 80% of the time" (he has watched them).
5. "Slips (accumulators) are how people win big; friends have won odds of 20, 50, 200."
6. "Basketball might be more predictable and more profitable than football." (tested, dropped)
7. "Lower leagues might be more predictable." (tested: no edge)

---

## 5. Questions for you (answer as many as you can, with numbers where possible)

### A. The core verdict
1. Two backtests say public data cannot beat the bookmaker's price. Is that conclusion right, or
   did we test wrong? Which test would you have designed differently?
2. Our own stats model got blend weight 0. Is that expected for a Poisson / team-rating model on
   public results, or did we build it badly? What model would have a real chance?
3. Is a bookmaker's de-vigged probability really the best free estimate? Is power de-vig the
   right method, or should we use Shin, odds-ratio, or another method?
4. Did we lose an edge by refusing best-price shopping? How big is the difference between one
   soft bookmaker like Olybet and the market average, in your experience?

### B. Hit rate
5. How can a system get a higher hit rate **without** taking odds so short that they lose money?
   Is there any real way to get 80%+ hit rates at odds of 1.40 or more?
6. What hit rates and profit do the best known tipsters, syndicates or models actually achieve,
   with sources? How do their numbers compare with ours (T1 85%, T2 76%, about -1 to -2%)?
7. What do the platforms that claim 80% wins really do? How should we check them (we use: hit
   rate x average odds > 1)?
8. Which markets naturally allow high hit rates (double chance, over 0.5/1.5, Asian handicap +1.5,
   draw no bet, team to score)? Are any of them softer than match result?

### C. Bookmakers
9. How do bookmakers set prices (sharp vs soft books, copying Pinnacle, adjusting for public
   money)? Where are soft bookmakers like Olybet most likely to be wrong?
10. Which bookmakers or exchanges have the lowest margins for a bettor in Latvia, and which accept
    winning players without limiting them? (Please say if you are unsure; the owner has been hurt
    by wrong figures before.)
11. What do sharp bettors and syndicates do that APEX does not? Rank by how much it would help a
    one-person system on free data.

### D. Soft factors and intuition
12. Our table-based tags (title race, relegation fight, derby, rest, streaks, promoted teams)
    found nothing. Is that because the market prices them, or because our definitions were too
    blunt? How would you define "motivation" so it can be measured?
13. Which soft factors that are NOT in public spreadsheets (injuries of key players, rotation
    before European games, manager pressure, dressing-room trouble, travel, weather) have the best
    evidence of moving results more than the odds expect?
14. How should we test our news flags in the January Lab so the result is trustworthy with only a
    few hundred matches?
15. Can intuition be measured at all? How would you design a test of a person's or an AI's "gut
    calls" against the odds?

### E. Portugal big 3 and edges
16. Is the Portugal big 3 edge believable? Why might the market underprice Benfica, Porto and
    Sporting as short favourites? Is this a known effect in other leagues with dominant clubs?
17. 60 bets to judge it: is that enough? What sample size would you use, given about an 82% hit
    rate and a 2-5% edge?
18. Where else would you look for narrow, real edges with free data?

### F. Slips
19. Slips multiply edges and margins. Is there any slip structure that is mathematically sound for
    a retail bettor? When, if ever, would you recommend 3+ leg slips?
20. Our Portugal-only doubles and trebles were positive in all 3 periods. Real or luck?

### G. The Lab (self-improvement)
21. Our Lab stops at 80 ideas, 10 in a row without gain, with a rising bar for later ideas. Are
    those good stop rules? How would you prevent the Lab from finding lucky "edges"?
22. The Lab stopped after 10 ideas because none worked. Should the plateau rule only start after a
    minimum number of ideas?
23. What ideas would you put first in the January Lab?

### H. Architecture and engineering
24. Is the v6 architecture (bookmaker base, news check, Claude verdict, edge list, tracking)
    the right shape? What would you delete or add?
25. Is the Claude BET/SKIP verdict worth keeping (about EUR 1 a month), or is a simple code rule
    as good? How should we test that?
26. With free tiers only (Gemini free, Tavily 1,000/month, 500 odds credits/month), what would
    you change to get more useful data per run?
27. Should we use closing-line value (whether odds move our way before kickoff) as the main live
    score instead of profit? How, on a free odds plan?

### J. Moving the engine to trading
The owner is considering taking the same knowledge, engineering and testing discipline (backtests
with locked data, reviewer agents, a bounded self-improvement Lab, honest probabilities) and
applying it to trading (stocks, ETFs, forex or crypto). Unlike betting, brokers and crypto
exchanges offer official APIs, so the whole loop (signal, order, risk control, tracking) could
be fully automated.

32. Compared with APEX on football, how would the same approach likely perform in trading? Please
    put it in numbers: realistic yearly return ranges, hit rates, drawdowns, and what share of
    retail algorithmic traders beat a simple index fund over 3-5 years (with sources).
33. Which part of APEX transfers best (data pipeline, backtest rules, leak tests, reviewer agents,
    the Lab, calibration), and what breaks (for example: markets change over time, much stronger
    competition, costs, slippage)?
34. Which market would you start in for a one-person system with little money and free or cheap
    data, and why: stocks, ETFs, forex, crypto, or prediction markets?
35. What would a minimal, honest first version look like (strategy type, data source, broker or
    exchange with an API, paper trading first or not, position size and risk limits)?
36. Football betting vs automated trading: which has the better expected money per hour of work
    for this owner over the next 12 months? Put rough numbers on both.
37. What are the legal, tax and account-risk points for a self-employed person in Latvia trading
    or betting with automation? Say where you are unsure.

### I. Strategy and money
28. Given everything above, is APEX worth continuing as a money project, or mainly as a portfolio
    project? What would make it worth real money?
29. If you had one month and the same free tools, what exactly would you build or test to give
    APEX the best chance of real profit?
30. What is the single biggest mistake you see in our approach?
31. What questions should we have asked that we did not?

---

## 6. How to answer

- Be blunt and specific. Numbers beat opinions.
- If you state a figure (hit rates, margins, bookmaker policies), say where it comes from and how
  sure you are.
- Say clearly if you think the owner's beliefs in section 4 are right, partly right, or wrong, and
  why.
