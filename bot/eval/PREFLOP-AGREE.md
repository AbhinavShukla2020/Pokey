# Grades before the flop with several players in: only where several trainings agree

## The plan, written down before anything was counted (January 1, 2027)

Against limpers, and with a raise and a call before the player, every play has a grade today. It rests on our chart alone: nothing was ever measured there. A rough look on January 1 held the chart against that of December 23:
against limpers 12.8% of the plays we call wrong are the main play there (limit for such marks elsewhere: 10%), with a raise and a call 1.4%; our own main play is made under 15% of the time there in 23.7% and 8.3% of the hands.

**Seen by now:** those figures, and that all six trainings hold all 54 lines at six seats with the same plays on offer. Nothing else. At eight seats only `dec23` was trained on the lines of the extra seats.

**The two kinds**, at six seats and 100 bb, as Practice lists them (`linesOf(6)` in `seats.js`): *limpers* (`vs_limp`, 34 lines) and *a raise and a call* (`squeeze`, 20 lines). By kind of play: fold, call or check, raise. Sizes are never graded there.

**Voters:** the app's chart, `long`, `dec23`, `s102`, `s103`. The last two and `long` are the trainings of January 1 (`FOURBET-AGREE.md`), `s103` a short one. 

**The rule, with a margin on both sides:**
- *right*: all five make the play at least 30% of the time;
- *wrong*: the app's chart makes it at most 5% of the time, each of the others at most 10%;
- everything else, or where a voter does not have the hand: **no grade**.

**The judges, with no say in the rule:** `next` (older code). And each of the other four voters in turn, on the grades that the remaining four give. A mark is *turned* if it says right and the judge makes the play under 15% of the time and has another favourite, or if it says
wrong and the judge makes it at least 15% of the time. It is turned *at large* if it says right and the judge makes it under 5%, or says wrong and it is the judge's favourite.

**Weights:** a line by its weight in Practice, a hand by how often it gets there and its combos, each play of a hand alike. Counted twice: over all hands, and over the *open* ones, without the hands that all five voters fold at least 95% of the time (72o flatters every rule).

**Limits**, for each kind by itself, in both counts, for `next` and for the mean of the five judges: at most 1.5% of the grades turned, at most 0.3% at large, at most 10% of "wrong" turned, at least 40% of the plays graded, and some play can be called right in at least half of the hands.
*Passes*: all of them met. Otherwise the kind has no grades at all, and its drill is closed for an ordinary player. No second rule is tried.

**What this cannot show.** The voters are trainings of one program: the same groups of hands, the same bets, and for other players' limps the same idea of a loose player. They show what is noise in one training, not what all of them get wrong together. GTOpen would be an outside witness for a raise
and a call; its saved solution is there, but not the server that reads it, and it has no limpers at all. So a pass means "steady", and the words must not promise more.

**Everything around the two kinds** that was not counted has no grade: a raise over limpers, a 3-bet with a caller in between, stacks other than 100 bb, a seat that six players do not have, a first raise outside 2 to 3 bb (the charts give one answer for all of those sizes).

## Result (January 1, 2027): neither kind passes

By `preflop-agree/count.mjs`, in percent. "Open" leaves out the hands that all voters fold.

| Kind | Count | Judge | Turned (1.5) | Large (0.3) | "Wrong" that is false (10) | Graded (40) | A right play known (50) |
|---|---|---|---|---|---|---|---|
| limpers | all | `next` | **4.72** | **2.32** | 6.4 | 69 | 72 |
| | all | mean of five | **4.95** | **3.55** | 4.9 | 72 | 76 |
| | open | `next` | **7.72** | **3.98** | **10.5** | 51 | 57 |
| | open | mean of five | **8.74** | **6.17** | 9.1 | 57 | 64 |
| a raise and a call | all | `next` | 0.44 | 0.06 | 0.6 | 72 | 85 |
| | all | mean of five | **1.89** | **0.54** | 2.3 | 74 | 87 |
| | open | `next` | 0.94 | 0.13 | 1.4 | 55 | 76 |
| | open | mean of five | **3.87** | **1.08** | 5.3 | 58 | 79 |

- **Limpers fail everywhere.** `dec23` is furthest off: held against the other four, 28% of the grades of open hands turn. It is by far the longest training (1,980 million deals, the others at most 187) and it knows another limper: one who has learnt to trap (`pot-trust.md`). So this is not only noise. Who limps, and with what, decides the answer, and that is known least of all at a real table.
- **A raise and a call** meets every limit with `next` as the judge, and misses two of them by the mean. The short training `s103` (9.2% of open hands) does most of that, `dec23` the rest. The mean was laid down beforehand, so this is no pass. A new try needs a longer third training in place of `s103`, and
  better an outside witness: the server that reads GTOpen's saved solution.

**What follows in the app:** no grade before the flop once somebody limped or called a raise (`severalIn` in `trust.js`), the small blind's own limp aside. The drills "Playing against limpers", "Squeezing" and "Limpers and big opens" are closed. Old answers of this kind count for nothing.

## Other grades before the flop that rest on our chart alone

By `preflop-agree/alone.mjs`, six seats. It was written after the result above, has no limits and decides nothing. "Measured": our own exact solves put a value on the hand there. "Turned": the mean of the five other trainings, for the grades without such a value, by the same test as above (right, and made under 15% there; wrong, and made 15% or more).
The numbers of the other trainings are not a second opinion of another kind, so a low figure proves little and a high one is a warning.

| Decisions | Lines | Dealt to an ordinary player | Plays graded | of those measured | of the rest turned | of its "wrong" |
|---|---|---|---|---|---|---|
| first in, before the small blind | 4 | yes | 90% | 100% | | |
| the big blind against one raise to 2.5 | 4 | yes | 78% | 57% | 3.8% | 0.3% |
| the button's raise against a blind's 3-bet | 2 | the measured hands | 61% | 43% | 2.8% | 4.6% |
| one raise, other seats | 10 | no | 99% | 0% | 4.6% | 2.9% |
| one raise to 4.5, other seats / big blind | 10 / 4 | no | 99 / 95% | 0% | 3.6 / 6.6% | 2.6 / 4.8% |
| small blind first in | 1 | no | 100% | 0% | 14.4% | 10.1% |
| blind against blind | 7 | no | 70% | 0% | **17.0%** | **14.6%** |
| all other answers to a 3-bet | 12 | no | 53% | 3% | **15.2%** | **13.4%** |
| answers to a 4-bet | 14 | no | 90% | 0% | **15.5%** | **13.4%** |
| stacks of 20, 40, 60 and 150 bb | 40 each | no | 66 to 89% | 0% | **13.5 to 15.6%** | **10.5 to 13.2%** |

"No" means not in the mixes; by name, in Play, in Study's quiz and in own hands these grades are given. GTOpen's prices (`GTOPEN-PRE.md`) are a second source for first raises, answers to one raise and to one 3-bet at 100 bb, but no grade was made to depend on them.
