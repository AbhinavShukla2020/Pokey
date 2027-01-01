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

## Result (January 1, 2027): none of the seven passes

`node bot/eval/preflop-audit/five.mjs DATA`, in percent. "Mean" is over the five judges of `PREFLOP-AGREE.md`. Bold: over a limit (turned 1.5, at large 0.3, false "wrong" 10; graded at least 40, right known at least 50).

| Kind | Hands | `next`: turned / large | `gtopen`: turned / large | Mean: turned / large / false "wrong" | Mean: graded / right known |
|---|---|---|---|---|---|
| 1 small blind first in | all | 0.71 / **0.36** | **3.39 / 1.96** | **3.61 / 1.39** / 1.7 | 60 / 63 |
| | open | 1.23 / **0.62** | **5.86 / 3.40** | **5.95 / 2.29** / 2.8 | 47 / 52 |
| 2 blind against blind, later | all | 1.17 / 0.06 | 1.16 / 0.05 | **3.81 / 1.35** / 4.6 | 56 / 77 |
| | open | 1.44 / 0.09 | 1.44 / 0.07 | **4.75 / 1.67** / 6.3 | 51 / 75 |
| 3 other answers to a 3-bet | all | 0.93 / 0.16 | **2.47 / 0.74** | **3.25 / 0.88** / 3.8 | 55 / 76 |
| | open | 1.14 / 0.21 | **3.15 / 0.92** | **4.20 / 1.14** / 5.2 | 48 / 72 |
| 4 answers to a 4-bet | all | 1.08 / **0.31** | **4.89 / 1.23** | **4.27 / 1.13** / 5.3 | 53 / 74 |
| | open | 1.01 / **0.31** | **5.61 / 1.46** | **4.98 / 1.33** / 6.5 | 49 / 72 |
| 5a 20 bb | open | 0.93 / **0.39** | | **4.62 / 1.61** / 5.5 | 49 / 73 |
| 5b 40 bb | open | 1.31 / 0.22 | | **5.40 / 1.77** / 6.8 | 45 / 70 |
| 5c 200 bb | open | **1.90 / 0.66** | | **7.15 / 2.78** / 9.4 | **38** / 64 |
| 6 a raise and a 3-bet before you | all | 0.10 / 0.01 | 0.37 / 0.08 | 0.66 / 0.11 / 0.9 | 91 / 97 |
| | open | 0.54 / 0.05 | **2.01 / 0.54** | **3.47 / 0.59** / 5.5 | 63 / 89 |
| 7 table of two | all | **2.98 / 1.07** | | **5.52 / 2.21** / 6.7 | 51 / 70 |
| | open | **3.43 / 1.24** | | **6.51 / 2.52** / 8.5 | 46 / 68 |

- Most of the mean comes from two judges: `s103`, the shortest training, and `dec23`, the longest. The mean was laid down beforehand, so that is no excuse.
- **Kind 2 meets every limit with `next` and with GTOpen, and fails by the mean alone; kind 6 passes over all hands and fails once the plain folds are left out.** They are the first to try again, with a longer training in place of `s103` and a plan written before it.
- Not tested, and still graded by our chart alone: one raise at seats other than the big blind, a bigger raise against the big blind, and the 2.5 bb hands without a measured value. See `PREFLOP-AUDIT.md`.

**In the app:** `aloneIn` in `trust.js` names the kind, `aloneOf` in `model.js` leaves out hands measured by themselves (also the cutoff's 30 hands against the button's 3-bet), and `grade()` gives none to the rest. With them go 5-bets and a 4-bet faced by somebody not in the pot yet, which were not counted. "Blind against blind", "Facing a 4-bet" and "Short stacks" are closed, the other drills and the player's own leave such hands out, Study has no quiz there and says why, Quickfire does not ask the small blind's range, and old answers count for nothing. Which chart is read decides about the depth: below 66 and above 140 bb, by what the player to act can win or lose.
Tests: `trainer/test/practice/alone.test.mjs`, `alone.test.cjs`.
