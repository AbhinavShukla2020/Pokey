# Grades before the flop that rest on our chart alone: five kinds, the rule of PREFLOP-AGREE.md

## The plan, written down before the rule was tried on any of them (January 1, 2027)

`PREFLOP-AGREE.md` closed limpers and callers, and counted how often other trainings turn the other grades that stand on our chart alone. Five kinds were at 13 to 17%. Here each gets the same rule once, with the same limits, and is graded by that rule or not at all.

**Seen by now.** That count. And for six seats and 100 bb a first table of `preflop-audit/audit.mjs`: how often the chart's grades are contradicted today, by our own trainings and by GTOpen (`preflop-audit/gtop.mjs`): small blind first in 8.7 and 8.3% of the decisions played as the other source plays them would be called wrong, the big blind after a limp 9.7
and 12.6%, answers to a 4-bet 7.9 and 7.7%, to other 3-bets 5.5 to 5.9 and 4.4 to 5.4%. What *the rule* leaves, and how it does, was not seen for any kind: a run that would have said so was stopped before it printed. Opening shares by seat at 20, 40, 100 and 200 bb were seen for all six trainings; at 200 bb the chart opens 8% from the first seat, `next` and `dec23` 17%.

**The kinds.** Six seats, as Practice lists the lines (`linesOf(6)`), with its weights. Raises in the chart's own size.

| | Kind | Lines |
|---|---|---|
| 1 | small blind first in | 1 |
| 2 | blind against blind, all later decisions, but the big blind's answer to a raise (no grade today) | `bvb` without those two |
| 3 | answers to a 3-bet, without the two measured lines (button's raise, a blind's 3-bet to 10) | `vs_3bet`, 12 |
| 4 | answers to a 4-bet | `vs_4bet`, 14 |
| 5a, 5b, 5c | stacks of 20, 40 and 200 bb: `rfi`, `vs_open`, `vs_3bet`, `vs_4bet`, `bvb` together | each depth a kind of its own |

There are charts for four depths only: under 28 bb the one for 20 is read, under 66 the one for 40, from 141 on the one for 200. So 60 and 150 bb, which the earlier count names, are no kinds of their own.

**The rule, the voters, the judges, the weights, the two counts and the limits** are those of `PREFLOP-AGREE.md`, word for word. A hand with a measured value of its own (`close-opens`, `bb-exact`, `vs-threebet`) keeps its grade whatever comes out, and is left out of the count.
**One judge more, which can only make it stricter:** `gtopen`, for kinds 1 to 4. It is another program and had no vote. Each limit has to be met by it too, over the hands that get there by its own solution at least one time in fifty. It does not know other stacks, so a pass of 5a to 5c would mean "steady" and no more.

**What follows.** A kind that passes is graded by the rule's verdicts only. A kind that fails has no grade anywhere, and its drill is closed for an ordinary player; the page says why. With it goes what nobody counted but rests on less: for 3 a line of two raises in other sizes and a 3-bet faced by somebody not in the pot yet only if the coordinator agrees (not one of the five),
for 4 a 5-bet, for 5 stacks that differ from seat to seat outside 66 to 140 bb. No second rule is tried.

## Two more kinds, written down before they were counted (January 1, 2027)

The count of the kinds above was seen by now: none passes. For these two, seen is only the first table of the audit for kind 6 (2.0 and 1.5% of the decisions would be called wrong) and nothing for kind 7.

| | Kind | Lines |
|---|---|---|
| 6 | a raise and a 3-bet before somebody who is not in the pot yet, six seats, 100 bb | every opener before the small blind, every 3-bettor after them, every seat after that, everybody else folded: 20 lines, one weight for all |
| 7 | the table of two, 100 bb: every decision of `bvb` with the small blind on the button, its answer to one raise included | 7, with the weights that `bvb` has at six |

Same rule, voters, judges, two counts and limits; `gtopen` is a judge for 6 and knows no table of two. If a training holds no charts for two players it can neither vote nor judge; if fewer than all five voters and `next` hold them, 7 is unchecked and gets no grades.
