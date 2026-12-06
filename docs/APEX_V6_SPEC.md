# APEX v6 spec

Written 2026-12-06. Agreed with Rydny. Replaces `docs/APEX_V5_SPEC.md` as the build plan.
Built only after `docs/BACKTEST_2_SPEC.md` is finished: backtest 2 decides the numbers marked
**[B2]** below. Nothing marked [B2] goes live until backtest 2 has proven it.

## 0. Goal

Money. Highest hit rate **at prices that still pay**. Every feature must add hit rate, price or
reliability. If it does not, it is deleted.

One rule decides if a bet is worth it:

hit rate x odds > 1

## 1. What we learned (do not repeat)

| Learned | Source |
|---|---|
| The bookie's own probability is the most accurate starting point. Our stats model added nothing (blend weight 0) | Backtest 1 |
| The bookie slightly underrates favourites (small "stretch" correction) | Backtest 1, chat lab |
| Old APEX said 64%, won 55%. v6 logic says what it wins: T1 85.7%, T2 (70-80%) 76.0% | Backtest 1, chat lab |
| Picks at 60-70% were the worst band (-3.1%) | Chat lab |
| Corners, shots, cards, fouls not reliable | Backtest 1 |
| Slips of "most likely" legs lose. Slips of proven-edge legs win | Chat lab |
| Portugal big 3 (Benfica, Porto, Sporting) favourites at <=1.45: about 82% hit, positive in 3 eras, singles and slips | Chat lab (backtest 2 confirms) |
| Table/streak soft factors are mostly already in the odds. A few lean real: six-pointers and derbies have fewer goals, promoted teams are overrated early, final day has more goals | Chat lab (backtest 2 confirms) |

## 2. What the great minds add (only what moves hit rate or money)

| Mind | Principle | In APEX v6 |
|---|---|---|
| Einstein | One law, as simple as possible | One way to work out a chance, used for every market: bookie's chance + proven corrections. No second model |
| Musk | Delete parts that do not earn | No 60-70% band, no corners/shots/cards/fouls, no Claude soft-factor call, about 20 lines per match instead of 172 |
| Benter | The market plus many small proven edges, each sized by how big it is | Edge list grows only through the Lab (section 8); stake by edge **[B2 decides flat vs quarter Kelly]** |

## 3. Leagues and markets

- Leagues: Premier League, Championship, La Liga, Serie A, Bundesliga, Ligue 1, Eredivisie,
  Primeira Liga, Champions League. Plus any lower league backtest 2 proves **[B2]**.
- Markets (only where real odds exist): match result, over/under goals, Asian handicap.
- Dropped: Brazil, corners, shots on target, cards, fouls, basketball.

## 4. Pipeline (twice a week: Tuesday and Friday 08:00 Riga, plus the manual button, max 2/week)

| Stage | What | Who |
|---|---|---|
| S1 Scan | Fixtures for the run window | Code |
| S2 Odds | One call per league, region eu. Olybet's prices if the odds feed has them, else market average | Code |
| S3 Base | Power de-vig, then the learned favourite correction per market **[B2 numbers]** | Code |
| S4 Proven tags | Only tags that passed backtest 2 adjust the probability **[B2 list]** | Code |
| S5 News check | Shortlist only (matches with a T1/T2 line). Tavily + Gemini: injuries, rotation, suspensions, expected lineups, off-pitch trouble, each with quote and source. **Does not change the probability** (not proven). It can only flag "risk". **Every T1/T2 pick's flags are saved with its result** (section 7), for the January Lab | Tavily + Gemini (free tier, model chain hydrogen -> 3.8 flash -> 3.5 flash) |
| S6 Pick | T1 = 80%+, **T2 = 70-80%**, chance must beat break-even. Rank most likely first. Proven-edge picks marked EDGE. **T1/T2 picks carry the label "no edge, no stake"** (backtest 2: no proven edge). If the price source leaves few or no T1/T2 picks, the top ones of the run (most likely first, same label) are still shown as information | Code |
| S7 Verdict | Claude Sonnet, top 10 only: BET or SKIP with 3 reasons, reads S5 flags. A SKIP needs a concrete reason | Claude |
| S8 Slips | **None in v6** (backtest 2: slips not proven). Nothing is staked on a slip | Code |
| S9 Output | Email + app. Each pick: match, market, odds, APEX %, break-even %, tier, stake (money + %, EDGE only), reason. T1/T2 rows show odds, chance and break-even, no stake | Code |

Nothing blocks a run. Missing data lowers confidence and adds a label.

## 5. Stakes

- Bankroll is a setting (any amount). Stakes shown as money + %.
- **EDGE picks only** (Portugal big 3 at 1X2 odds of 1.45 or less): **1% of the bankroll per bet**.
- **T1/T2 picks: no stake.** Shown with odds, chance and break-even, labelled "no edge, no stake".
- No slips, so no slip stakes. Never more than 1% of the bankroll on one bet.
- The 1% stays until **60 settled EDGE bets**. Then the report judges it (hit rate and profit per
  euro against the backtest numbers) and Rydny decides on any change. Nothing changes before that.

## 6. Live from run one

- No practice mode. Every pick is live from the first run, tracked and settled like any other.
- The only judging point is bet 60 of the EDGE list (section 5). At about 13 EDGE bets per 6 weeks,
  expect roughly 6 months to get there. Until then the numbers are reported, not acted on.
- T1/T2 picks are tracked and settled too (information only), so the January Lab has real
  live data on them.

## 7. Tracking (weekly, automatic, no re-tuning)

- Settle every pick (and every non-pick line) from results.
- **Save the news-check flags for every T1/T2 pick** (injury, rotation, off-pitch trouble, each with
  its source) next to the result, in the database. The January Lab reads them to test whether a flag
  predicts losses. They do not change picks before then.
- Weekly report in the Tuesday email: hit rate per tier and per EDGE, stated % vs real %, profit.
- **The live system does not change itself week to week.** Tracking only reports. Changes happen
  only in Lab cycles (section 8). This keeps APEX stable and reliable.

## 8. The Lab (iterative improvement, with a closed loop)

The Lab is how APEX improves: invent an idea, build it, test it, keep or kill, repeat.

**When it runs:** once now (inside backtest 2), then **once per half season** (January and July).
Never continuously.

**Ambition:** no limit on how bold an idea can be. Unusual combinations, new angles, things no
tipster or book has tried are welcome. The only limit is proof: every idea must win on data it
was not built on.

**How a Lab cycle closes (whichever comes first):**
1. **Budget:** 80 ideas, or 20 hours.
2. **Plateau:** 10 ideas in a row with no gain on the validation seasons.
3. **Rising bar:** idea number N must beat the current best by a bigger margin as N grows (the bar
   for idea 30 is higher than for idea 3). Ideas that only win in one season are dead.

**What can come out:** at most **3** new edges per cycle. Each must win in the tuning seasons,
win again in the validation seasons, and pass the reviewer. Then it goes live as an EDGE at 1%
and is judged after 60 settled bets, like the first EDGE.

**Why it is bounded:** after about 80 ideas on the same data, most new "wins" are luck. More testing
then makes APEX worse, not better.

## 9. Agents

| Agent | Job | Can edit? |
|---|---|---|
| Builder (main Claude Code) | Builds and runs everything | Yes |
| `backtest-reviewer` (Opus) | Checks leaks, luck, rule breaks, report claims. Verdict PASS or BLOCKED | No |
| `apex-lead` (Opus) | Makes every decision instead of asking Rydny, logs it | No |
| `lab-researcher` (Sonnet) | During Lab cycles only: proposes the next idea from what the log shows, with a one-line reason | No |

Hard limits nobody may break: change pass marks, loosen a guard without the reviewer clearing it,
re-open locked data, add a paid service, delete real data.

## 10. Automatic bet placing: not built

- Claude does not place real-money bets for anyone, in any form (Claude Code, Claude in Chrome, or
  an agent).
- Olybet has no betting API, and bots that click a bookmaker's site usually break its terms and
  get accounts closed.
- So APEX stops at the bet slip: the email shows exactly what to place, at what odds and stake.
  Placing takes about 1 minute.

## 11. Order of work and the approval gate

1. Backtest 2 in full (`docs/BACKTEST_2_SPEC.md`), including lower leagues and the Lab cycle.
2. Write `docs/BACKTEST_2_REPORT.md` and `docs/V6_PROPOSAL.md`: final verdicts, results, every
   [B2] number, every Lab idea kept or killed, and the exact changes proposed for v6.
3. **STOP. Rydny approves the proposal.** This is the only question asked in the whole job.
4. Build APEX v6 with the approved changes. Live from run one, no practice mode.
5. App wiring, then the design revamp (`CLAUDE.md` rules).

## 12. App and design

After v6 works: app pages show T1/T2/EDGE picks, the EDGE bet count toward 60, news-check flags, backtest results
(JSON already saved by backtests). Design revamp per `CLAUDE.md` comes last.
