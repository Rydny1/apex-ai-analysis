# Soft-factor tags: written BEFORE any tag was run (backtest 2 spec section 4)

Date written: 2026-12-06. Nothing below was changed after the first tag run (the run script prints a hash of this file).

## How a tag is judged

Seasons: tuning 2016/17, 2017/18, 2018/19, 2021/22. Validation 2022/23, 2023/24, 2024/25. Seen before (never decisive): 2025/26, 2026/27.
Tag tests use the 8 APEX leagues (top group). The lower-league group is reported alongside, never used to pass a tag.

**What the odds expect.** For every match: fair chances (power de-vig) of home / draw / away and over / under 2.5 are turned into an
expected home goals and away goals (Poisson, solved to match total-goal chance and home-minus-away win chance). So every match
has an expected goal difference (GD) and expected total goals. **Residual = actual minus expected.**

**Effect of a tag** = mean residual of tagged rows minus mean residual of untagged rows of the same league and era (the control
removes the small common bias of the Poisson fit).

**A tag's own bet** (the bet a user would place if the tag were real), settled at market average pre-match price, quarter lines split:
- goal tags: Over 2.5 (if "more goals") or Under 2.5 (if "fewer goals");
- team tags: the Asian handicap side of the tagged team (if "better than the odds say") or of its opponent (if "worse").
**Edge** of a tag = ROI of its own bet on tagged rows minus ROI of the same bet on untagged rows of the same league and era.

**PASS rule (all four must hold):**
1. Direction: the effect has the written sign in tuning AND in validation.
2. Size: half of the edge (halved for safety) is at least +2.0 ROI points in tuning AND in validation.
3. Tuning evidence: edge z (two-sample) >= 2.0 in tuning.
4. Validation evidence: edge z >= 1.0 in validation (same sign as written).
Everything else FAILS. A tag that passes adds its halved edge as a probability shift on the relevant line (goal tags: the Over/Under chance;
team tags: the team's win-side chance); the engine only uses passed tags.

## Tags, definitions, and the direction written in advance

Table tags use the league table from matches played strictly BEFORE the match day (same-day matches do not count). Let N = teams in
that league-season, G = matches the team played so far, L = matches it still has (its total in the file minus G; the fixture list is
public in advance), rank by points, then goal difference, then goals for. Table tags are not used for SC0, B1, G1 (split or playoff
phases make the table meaningless after the split).

| # | Tag | Applies to | Definition | Direction written in advance |
|---|---|---|---|---|
| 1 | title_race | team | rank <= 2 and within 6 points of the leader (the leader: its lead over 2nd <= 6) and L <= 10 | team does BETTER than the odds (GD residual > 0) |
| 2 | europe_race | team | rank 3 to 8, within 6 points of 4th place, L <= 10 (top group only) | BETTER (GD > 0) |
| 3 | relegation_fight | team | rank >= N-4 (bottom five) and L <= 10 | BETTER (GD > 0) (desperation, weak belief) |
| 4 | nothing_to_play_for | team | L <= 8, at least 7 points behind 7th place, at least 7 points ahead of the first relegated place (rank N-3) | WORSE (GD < 0) |
| 5 | six_pointer | match | both teams are relegation_fight and within 3 points of each other | FEWER goals (total residual < 0) |
| 6 | final_matchday | match | both teams have L = 1 | MORE goals (total residual > 0) |
| 7 | short_rest | team | own last league match 1 to 3 days ago, opponent's 6+ days ago (league games only, cups are not in the files) | WORSE (GD < 0) |
| 8 | three_in_seven | team | team played 2 league matches in the 6 days before (this is its 3rd in 7 days) | WORSE (GD < 0) |
| 9 | long_break | team | 12+ days since its last league match, same season | WORSE (GD < 0) |
| 10 | derby | match | the pair is in the fixed derby list below | FEWER goals (total < 0) |
| 11 | promoted_first8 | team | not in this league's file the season before, G <= 7 (seasons with a direct previous file only: 17/18, 18/19, 22/23, 23/24, 24/25, 25/26, 26/27) | WORSE (GD < 0), "overrated early" |
| 12 | losing_streak_3 | team | lost its last 3 league matches (same season) | BETTER (GD > 0), market over-punishes |
| 13 | winning_streak_5 | team | won its last 5 league matches (same season) | WORSE (GD < 0), market over-rewards |
| 14 | strong_home_fav | match, home | home win average odds <= 1.50 | home does BETTER (home GD residual > 0) |

Primary metric for the sign test: GD residual for team tags (from the tagged team's side); total goals residual for match tags 5, 6, 10;
home GD residual for tag 14. Both metrics are reported for every tag.

## Extra tags that need a free source: skipped, with the reason

| Tag | Decision |
|---|---|
| Played in Europe 2-4 days before / Europe match 2-4 days after | SKIPPED. No European fixture list in the Football-Data files, and the sandbox has no network after the one-time download. A league-only proxy (short_rest) is tested instead. |
| New manager first 5 games | SKIPPED. No machine-readable free source of manager changes inside the sandbox. |
| Top scorer missing / first-choice keeper missing | SKIPPED. No free lineup or injury archive for 2016 to 2025 in a format that can be downloaded once and checksummed. Cannot be backtested honestly. |

## Fixed derby list (Football-Data team names, either venue)

E0/E1 (the first line of the list is the authoritative one; there is no other):
Man United|Man City, Man United|Liverpool, Liverpool|Everton, Arsenal|Tottenham, Chelsea|Tottenham, Arsenal|Chelsea, Newcastle|Sunderland, West Ham|Tottenham, Crystal Palace|Brighton, Aston Villa|Birmingham, Chelsea|Fulham, Sheffield United|Sheffield Weds, Derby|Nott'm Forest, Cardiff|Swansea, Norwich|Ipswich, Wolves|West Brom, Middlesbrough|Sunderland, Preston|Blackburn, Millwall|West Ham, Bristol City|Cardiff.
SP1: Real Madrid|Barcelona, Real Madrid|Ath Madrid, Sevilla|Betis, Barcelona|Espanol, Ath Bilbao|Sociedad, Valencia|Levante, Valencia|Villarreal, Celta|La Coruna, Ath Madrid|Barcelona, Getafe|Vallecano, Betis|Malaga.
I1: Inter|Milan, Roma|Lazio, Juventus|Torino, Juventus|Inter, Genoa|Sampdoria, Verona|Chievo, Juventus|Milan, Napoli|Roma, Fiorentina|Juventus.
D1: Dortmund|Schalke 04, Bayern Munich|Dortmund, Hamburg|Werder Bremen, FC Koln|M'gladbach, Hertha|Union Berlin, Ein Frankfurt|Mainz, Bayern Munich|Schalke 04, Stuttgart|Hoffenheim, Nurnberg|Greuther Furth.
F1: Paris SG|Marseille, Lyon|St Etienne, Nice|Monaco, Lille|Lens, Nantes|Rennes, Marseille|Lyon, Bordeaux|Toulouse, Marseille|Nice.
N1: Ajax|Feyenoord, Ajax|PSV Eindhoven, PSV Eindhoven|Feyenoord, Ajax|Utrecht, Twente|Heracles, Groningen|Heerenveen, Vitesse|Nijmegen, Feyenoord|Den Haag.
P1: Benfica|Sp Lisbon, Benfica|Porto, Porto|Sp Lisbon, Sp Braga|Guimaraes, Boavista|Porto, Belenenses|Benfica, Belenenses|Sp Lisbon.
Lower groups: D2 Hamburg|St Pauli, Hannover|Braunschweig, Hertha|Union Berlin; I2 Genoa|Sampdoria, Verona|Chievo; SC0 Celtic|Rangers, Hearts|Hibernian, Aberdeen|Dundee United, Dundee|Dundee United; F2 Lens|Lille; none for E2, E3, SC1, SP2, B1, G1, T1.
