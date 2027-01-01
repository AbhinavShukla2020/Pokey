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
