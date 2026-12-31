# Hard questions in 3-bet pots and on turns, and the shortcut on the flop

December 31, 2026. Goes on from HARD-FLOP.md.

## The plan, written before anything was counted

**1. The shortcut.** In "Which is the better call / check-raise?" on the flop five orders were kept near half, but not somebody who puts two of them together. Three such players, over about 300 dealt questions of each kind:
- *draw over nothing*: one hand has a gutshot or better and the other has neither a pair nor such a draw: the draw. Else the stronger hand now.
- *draw over a small pair*: a flush draw or an open-ended one before everything below top pair. Else the stronger hand now.
- *ladder*: top pair or better, then flush draws and open-ended ones, then second and lower pairs, then gutshots and ace high, then the rest. On the same step the stronger hand now.

If one of them is right in more than 60% of the questions of a kind, that kind does not count as hard as it is, and the mix is made again with that player among those that are held to 60%. If that cannot be done, it is said here and the share of these questions on Hard goes down.

**2. The count.** Clear, hard and "everybody right" (none of the five players of `habits.js` is graded wrong) by pot and decision, as in HARD-FLOP.md:
- 3-bet pots: stored flops, the 3-bettor's bet, the answer to it, the answer to a raise. Practice does not deal these pots by default, because who holds what there is not settled (trust.js). So this is only what there would be. **Nothing is built for them, whatever comes out.**
- Turns and rivers: every hand of the decisions in the bank of `late-pack.mjs` (616 streets, 1200 hands). The bank itself was chosen for hard hands, so what counts is the share of each kind of spot and not how many there are.

**3. What is built:** the thinnest kind of turn spot for which the bank can give questions. Thin is where the bank has the fewest hard hands for its drill. First two hands compared in one stored decision, by the rules of HARD-FLOP.md: right by `grade()` for one, graded wrong for the other, a reason out of `meet()`, no simple order and none of the three players above right in more than 60%. Enough: at least 60 different pairs, half of them hard, on at least 30 different turns.

## What was counted

**1. The shortcut: these flop questions do not count as hard as they were called.** Right in %, all / hard pairs / easier pairs (600 dealt questions):

| Player | better call (182) | better check-raise (218) | better call against a raise (200) |
|---|---|---|---|
| draw over nothing | 77 / 54 / 100 | 69 / 45 / 97 | 68 / 38 / 100 |
| draw over a small pair | 70 / 41 / 100 | 72 / 57 / 89 | 76 / 54 / 100 |
| ladder | 91 / 82 / 100 | 79 / 70 / 89 | 88 / 76 / 100 |

All three are over the limit in all three questions. Who sorts the hands on the ladder gets nearly everything right. So the mix has to be made again.

**2. 3-bet pots** (every fifth stored flop; "clear", "hard" per decision). The thinnest is the 3-bettor's own bet: 1 to 11 hard hands on a flop, and in most pots none at all on many flops. Facing the bet and facing a raise there is enough. Nothing is built for them.

| Spot | decisions | hands each | clear | everybody right | hard | decisions with a hard one | answers |
|---|---|---|---|---|---|---|---|
| btn-bb3 3-bettor's bet | 35 | 348 | 14.1 | 3% | 3.0 (21%) | 12 | check 362, raise 133, raise hard 104, check hard 1 |
| btn-bb3 facing a raise | 31 | 288 | 201.8 | 60% | 32.7 (16%) | 24 | fold 3323, fold hard 453, call 2260, call hard 303, raise 673, raise hard 258 |
| btn-bb3 facing the bet | 34 | 571 | 523.3 | 56% | 91.4 (17%) | 34 | fold 7489, fold hard 1109, call 9644, call hard 1899, raise 659, raise hard 98 |
| btn-bb34 3-bettor's bet | 3 | 247 | 19.7 | 0% | 5.3 (27%) | 2 | check 42, raise 17, raise hard 16 |
| btn-bb34 facing a raise | 2 | 129 | 89.0 | 57% | 10.0 (11%) | 1 | raise 43, fold 92, fold hard 13, call 43, call hard 4, raise hard 3 |
| btn-bb34 facing the bet | 3 | 302 | 288.3 | 55% | 56.3 (20%) | 3 | call 498, call hard 88, fold 305, raise 62, raise hard 13, fold hard 68 |
| btn-sb3 3-bettor's bet | 36 | 280 | 19.9 | 9% | 3.2 (16%) | 16 | check 464, raise 253, raise hard 111, check hard 3 |
| btn-sb3 facing a raise | 30 | 230 | 123.2 | 63% | 17.8 (14%) | 20 | fold 1934, fold hard 353, call 1427, call hard 119, raise 336, raise hard 63 |
| btn-sb3 facing the bet | 34 | 454 | 417.0 | 55% | 75.9 (18%) | 34 | fold 6152, fold hard 1117, call 7517, call hard 1384, raise 510, raise hard 81 |
| co-bb3 3-bettor's bet | 7 | 237 | 6.0 | 48% | 1.7 (29%) | 4 | check 4, raise 38, raise hard 12 |
| co-bb3 facing a raise | 5 | 222 | 91.6 | 70% | 11.6 (13%) | 3 | fold 216, fold hard 29, call 167, raise 75, raise hard 9, call hard 20 |
| co-bb3 facing the bet | 7 | 494 | 441.1 | 50% | 114.3 (26%) | 7 | call 1804, call hard 463, fold 1228, raise 56, fold hard 327, raise hard 10 |
| co-bb34 3-bettor's bet | 3 | 171 | 33.0 | 6% | 11.3 (34%) | 1 | check 44, raise 55, raise hard 34 |
| co-bb34 facing a raise | 2 | 59 | 14.5 | 66% | 2.0 (14%) | 1 | fold 7, call 22, call hard 4 |
| co-bb34 facing the bet | 3 | 258 | 247.3 | 52% | 57.7 (23%) | 3 | call 406, call hard 77, fold 322, raise 14, fold hard 96 |
| co-btn3 3-bettor's bet | 32 | 249 | 15.5 | 19% | 9.8 (63%) | 22 | raise 413, raise hard 276, check 84, check hard 38 |
| co-btn3 facing a raise | 30 | 234 | 207.3 | 60% | 29.8 (14%) | 27 | call 2549, call hard 325, fold 3327, raise 343, fold hard 504, raise hard 65 |
| co-btn3 facing the bet | 32 | 161 | 114.9 | 52% | 25.3 (22%) | 30 | call 1531, fold 1532, fold hard 410, raise 613, raise hard 150, call hard 250 |
| co-btn34 3-bettor's bet | 3 | 125 | 9.0 | 7% | 6.0 (67%) | 2 | raise 23, raise hard 18, check 4 |
| co-btn34 facing a raise | 3 | 115 | 97.7 | 46% | 35.3 (36%) | 3 | call 58, fold 165, fold hard 78, call hard 11, raise 70, raise hard 17 |
| co-btn34 facing the bet | 3 | 84 | 71.7 | 55% | 17.3 (24%) | 3 | fold 67, fold hard 30, call 93, raise 55, raise hard 11, call hard 11 |
| co-sb3 3-bettor's bet | 7 | 190 | 13.1 | 20% | 4.9 (37%) | 3 | raise 80, raise hard 34, check 12 |
| co-sb3 facing a raise | 3 | 157 | 105.0 | 70% | 15.0 (14%) | 2 | fold 173, fold hard 36, call 94, raise 48, raise hard 4, call hard 5 |
| co-sb3 facing the bet | 7 | 316 | 289.1 | 48% | 73.0 (25%) | 7 | call 1109, call hard 236, fold 900, fold hard 275, raise 15 |
| hj-bb3 3-bettor's bet | 7 | 209 | 5.4 | 8% | 3.1 (58%) | 3 | check 12, raise 26, raise hard 22 |
| hj-bb3 facing a raise | 4 | 193 | 72.5 | 62% | 11.0 (15%) | 2 | fold 163, fold hard 37, call 89, raise 38, raise hard 4, call hard 3 |
| hj-bb3 facing the bet | 7 | 358 | 327.4 | 52% | 74.4 (23%) | 7 | call 1363, call hard 318, raise 21, fold 908, raise hard 4, fold hard 199 |
| hj-btn3 3-bettor's bet | 7 | 211 | 17.1 | 31% | 4.4 (26%) | 4 | raise 113, raise hard 31, check 7 |
| hj-btn3 facing a raise | 7 | 322 | 230.7 | 53% | 51.0 (22%) | 7 | call 544, call hard 114, fold 897, fold hard 205, raise 174, raise hard 38 |
| hj-btn3 facing the bet | 7 | 235 | 201.1 | 48% | 50.7 (25%) | 7 | call 614, raise 136, raise hard 38, call hard 100, fold 658, fold hard 217 |
| hj-co34 3-bettor's bet | 3 | 81 | 0.7 | 0% | 0.7 (100%) | 1 | raise 2, raise hard 2 |
| hj-co34 facing a raise | 2 | 77 | 71.5 | 58% | 23.5 (33%) | 2 | fold 93, fold hard 32, call 34, call hard 14, raise 16, raise hard 1 |
| hj-co34 facing the bet | 3 | 80 | 68.0 | 51% | 18.0 (26%) | 3 | raise 31, call 101, call hard 12, fold 72, fold hard 33, raise hard 9 |
| sb-bb3 3-bettor's bet | 2 | 523 | 12.5 | 0% | 0.0 (0%) | 0 | raise 3, check 22 |
| sb-bb3 facing a raise | 2 | 365 | 363.0 | 60% | 27.0 (7%) | 2 | fold 371, call 311, raise 44, call hard 42, raise hard 4, fold hard 8 |
| sb-bb3 facing the bet | 2 | 277 | 229.5 | 47% | 45.5 (20%) | 2 | call 253, raise 21, call hard 57, fold 185, raise hard 3, fold hard 31 |
| utg-bb3 3-bettor's bet | 7 | 176 | 5.9 | 22% | 0.9 (15%) | 1 | check 26, raise 15, raise hard 6 |
| utg-bb3 facing a raise | 3 | 154 | 49.3 | 66% | 10.3 (21%) | 1 | fold 90, call 45, fold hard 27, raise 13, raise hard 2, call hard 2 |
| utg-bb3 facing the bet | 7 | 197 | 168.0 | 54% | 32.6 (19%) | 7 | call 771, call hard 174, fold 390, fold hard 54, raise 15 |
| utg-btn3 3-bettor's bet | 7 | 177 | 4.1 | 31% | 0.9 (21%) | 2 | raise 15, raise hard 6, check 14 |
| utg-btn3 facing a raise | 7 | 195 | 168.1 | 61% | 32.9 (20%) | 7 | fold 629, fold hard 129, call 447, call hard 86, raise 101, raise hard 15 |
| utg-btn3 facing the bet | 7 | 161 | 129.7 | 54% | 20.9 (16%) | 7 | fold 335, fold hard 63, call 456, raise 117, raise hard 28, call hard 55 |
| utg-btn34 3-bettor's bet | 3 | 75 | 5.0 | 0% | 4.3 (87%) | 2 | raise 15, raise hard 13 |
| utg-btn34 facing a raise | 3 | 69 | 57.3 | 52% | 15.3 (27%) | 3 | fold 106, fold hard 32, call 50, call hard 13, raise 16, raise hard 1 |
| utg-btn34 facing the bet | 3 | 58 | 50.7 | 75% | 4.7 (9%) | 3 | call 81, fold 62, fold hard 9, raise 9, raise hard 2, call hard 3 |
| utg-co3 3-bettor's bet | 7 | 176 | 7.9 | 22% | 4.1 (53%) | 5 | raise 47, raise hard 27, check 8, check hard 2 |
| utg-co3 facing a raise | 7 | 225 | 164.9 | 58% | 29.0 (18%) | 7 | fold 607, fold hard 117, call 489, call hard 78, raise 58, raise hard 8 |
| utg-co3 facing the bet | 7 | 174 | 142.3 | 51% | 33.9 (24%) | 7 | fold 407, fold hard 143, raise 144, call 445, call hard 54, raise hard 40 |
| utg-hj3 3-bettor's bet | 7 | 105 | 7.6 | 11% | 4.9 (64%) | 5 | raise 44, raise hard 31, check 9, check hard 3 |
| utg-hj3 facing a raise | 7 | 113 | 96.7 | 62% | 13.0 (13%) | 7 | call 327, call hard 52, fold 326, fold hard 39, raise 24 |
| utg-hj3 facing the bet | 7 | 151 | 115.9 | 57% | 21.9 (19%) | 7 | fold 368, fold hard 87, raise 144, call 299, call hard 34, raise hard 32 |
| utg-sb3 3-bettor's bet | 7 | 130 | 4.0 | 0% | 3.1 (79%) | 4 | check 6, raise 22, raise hard 22 |
| utg-sb3 facing a raise | 3 | 115 | 101.3 | 48% | 24.7 (24%) | 3 | fold 190, fold hard 65, call 68, call hard 5, raise 46, raise hard 4 |
| utg-sb3 facing the bet | 7 | 165 | 149.6 | 55% | 36.0 (24%) | 7 | fold 454, fold hard 110, call 574, call hard 139, raise 19, raise hard 3 |

**Turns and rivers of the bank:**

| Spot | decisions | hands each | clear | everybody right | hard | decisions with a hard one | answers |
|---|---|---|---|---|---|---|---|
| river: bet the street before, got called | 20 | 159 | 22.6 | 62% | 3.1 (14%) | 9 | raise 372, check 79, check hard 41, raise hard 21 |
| river: called the street before, first to act | 16 | 125 | 9.7 | 1% | 3.8 (39%) | 14 | check 147, check hard 53, raise 8, raise hard 8 |
| river: facing a bet | 189 | 191 | 86.0 | 70% | 8.2 (9%) | 138 | fold 7686, fold hard 652, raise 3058, call 5517, raise hard 332, call hard 560 |
| river: nobody bet the street before | 86 | 234 | 28.8 | 33% | 16.2 (56%) | 69 | raise 2279, raise hard 1381, check 196, check hard 16 |
| turn: bet the street before, got called | 136 | 281 | 31.0 | 39% | 4.3 (14%) | 77 | check 2761, raise 1461, raise hard 282, check hard 305 |
| turn: facing a bet | 188 | 286 | 222.6 | 66% | 20.8 (9%) | 173 | fold 19838, fold hard 2609, call 19143, raise 2865, raise hard 257, call hard 1038 |
| turn: nobody bet the street before | 95 | 377 | 29.1 | 45% | 1.0 (4%) | 28 | check 2167, raise 597, raise hard 93, check hard 6 |

**The thinnest is the turn after a flop nobody bet** (drill `turn-probe`): 1.0 hard hand in a decision, and 67 of 95 decisions have none. In 45% of the clear hands every simple player is right.

## What was built

**"Which is the better bet?" on the turn after a checked flop** (`flopQuestion()` in `two-flop.js`, drill `turn-probe` on Hard, 40% of the questions). Two hands in one decision solved ahead (`data/late/`): one bets by `grade()`, for the other a bet is graded wrong and the check right. The reason comes from `meet()`. Where the solved turns are missing nothing is asked. The list has 64 such decisions. In 130 dealt questions: 130 different pairs, 68 of them hard, on 50 different turns. The goal was 60, half and 30.

**The mix of all four questions, made again.** Shares of right answers; for the first five orders over the questions where the order prefers a hand, for the others the stronger hand decides where they say nothing.

| Question | Asked | Hard | stronger | bigger draw | higher cards | connected | suited | draw over nothing | draw over a small pair | ladder | any draw first |
|---|---|---|---|---|---|---|---|---|---|---|---|
| better call against a bet | 124 | 64 | 47% | 53% | 62% | 64% | 50% | 54% | 50% | 51% | 54% |
| better check-raise | 136 | 66 | 51% | 48% | 49% | 50% | 50% | 53% | 45% | 45% | 57% |
| better call against a raise | 130 | 55 | 45% | 57% | 51% | 53% | 54% | 53% | 58% | 58% | 55% |
| better bet on the turn | 130 | 68 | 48% | 55% | 55% | 61% | 50% | 50% | 46% | 46% | 50% |

The three players of the plan are now at 45 to 58%. **Not everything is under 60%:** for the call against a bet the higher cards (62%) and the more connected hand (64%) are over it, and for the bet on the turn the more connected hand (61%). In the run before, with nearly the same settings, these were 59, 52 and 52%. With 110 to 130 questions a share can be off by about 9 points either way, so this neither proves that they are under the limit nor that they are over it.

**Decided after seeing results:**
- A fourth player was added, *any draw first* (a gutshot or better before everything below top pair, else the stronger hand). After the first two changes it was right in 82% of the calls against a raise. It is in the table.
- How often a pair has to go against one of these players (`EVEN` in `two-flop.js`) was set in four rounds of measuring, and the table is the last round. It was not measured again with new questions.
- If 14 flops have no pair of the wanted kind, one is taken that is only hard, or only easier.

## Not covered

- 3-bet pots: only counted, nothing built.
- (Until the second part below:) Turns after a bet flop and rivers got no such question. The count says pairs are there: at least 104 of 138 turn decisions after a bet flop have a hard one with a reason.
- (Until the second part below:) Endless does not ask the turn question, only the drill does.
- "Hard" is measured with five simple players, no real one.

## Second part: betting again, and a check with new questions (plan, written before that check)

**1. "Which is the better hand to bet again?"** The turn after a flop bet that got called, in the drill `turn-barrel`, by the same rules as the turn after a checked flop. Its settings may be tried out on seeds 1 to 99. After that nothing is changed.

**2. The check.** `trainer/two-hand-count.mjs`, 300 questions of each of the five kinds, seed 20270101, which no setting was ever tried on. All nine simple players. Counted twice:
- in visits of ten questions, after each of which the counts that keep the mix even start again. This is what a player gets, and it is the one that decides. All tables above come from one long run, which flatters the mix;
- in one long run, to compare with the table above (seed 20270102).

**The rule:** a player right in more than 65% of one kind, in visits of ten, means that the mix of that kind is changed and checked again with yet another seed. Between 60 and 65% it is reported and left alone. With 300 questions a share can be off by about 6 points either way.

### The check: two kinds fail

300 new questions of each kind, seed 20270101, visits of ten. Right in %, over the questions where the player prefers a hand (150 to 300, fewer for "suited"):

| Question | Hard | stronger | bigger draw | higher cards | connected | suited | draw over nothing | draw over a small pair | ladder | any draw first |
|---|---|---|---|---|---|---|---|---|---|---|
| call against a bet | 149 | 47 | 51 | **67** | **67** | 64 | 50 | 51 | 51 | 44 |
| check-raise | 158 | 47 | 46 | 38 | 56 | 50 | 54 | 42 | 43 | 58 |
| call against a raise | 143 | 37 | **66** | 52 | 59 | **67** | 48 | 53 | 54 | 51 |
| bet, checked flop | 146 | 51 | 59 | 59 | 61 | 51 | 54 | 51 | 51 | 49 |
| bet again | 146 | 51 | 63 | 57 | 58 | 57 | 54 | 49 | 49 | 54 |

The players who put two things together hold: none is over 58%. But by the rule above both kinds of call have to be changed: the higher and the more connected hand against a bet, the bigger draw and the suited hand against a raise. The table before this one came from one long run, where the counts have time to even things out. In visits of ten they do not.

**The change:** the counts of these two kinds no longer begin at nothing but as if those orders had already been right too often (`LEAN` in `two-flop.js`), tried out on seeds 1 to 99. Then the check for these two with seed 20270103. The long run (seed 20270102) had not started and is made with the final mix.

That alone left the higher cards at 66% on a tuning seed. So in four of ten easier calls against a bet the hand with the higher cards is now wrong (`EVEN.lower`). This was fixed before the check with seed 20270103.

### Checked again

Seed 20270103, 300 each, visits of ten: the call against a bet was in order (highest: connected 62%). In the call against a raise the bigger draw was still at 65%, right at the limit, and the stronger hand at 36%. The cause was a mistake in the choice of easier pairs: "who takes every draw is wrong" also let pairs through where both hands have a draw and the bigger one is right. For calls it now has to be the bigger draw that is wrong. That changed both kinds of call, so both were counted once more.

**The final mix, seed 20270105, never used before,** 300 each, visits of ten:

| Question | Hard | stronger | bigger draw | higher cards | connected | suited | draw over nothing | draw over a small pair | ladder | any draw first |
|---|---|---|---|---|---|---|---|---|---|---|
| call against a bet | 162 | 46 | 54 | 55 | 64 | 54 | 51 | 47 | 48 | 50 |
| call against a raise | 139 | 53 | 47 | 61 | 59 | 56 | 59 | 54 | 55 | 50 |

The check-raise and both bets on the turn are as in the table of seed 20270101; their choice was not changed after it. In all five kinds together no player is over 64%. Between 60 and 65%: the more connected hand for the call against a bet (64) and for the bet after a checked flop (61), the bigger draw for the second bet (63, over 126 questions), the higher cards for the call against a raise (61). By the rule these are left alone. For the check-raise the higher cards are right in 38%, so who always took the lower cards would get 62%.

**Different from the plan:**
- The call against a raise was also counted on seed 20270104 (highest: higher cards 59%). That run overlapped with an edit of the code, so it does not count here.
- The long run for comparison (seed 20270102) was not made: the older table it was meant for belongs to a mix that is gone.

**In Endless:** of the questions with two hands after the flop three in ten are now about a turn. They come in 11% of the deals after the flop, on Hard in 22% (5.5% and 11% where Endless deals both). Before it was 8% and 4%, on Hard too. A turn is asked only where it is solved ahead.
