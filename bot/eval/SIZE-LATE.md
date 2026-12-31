# Is the mark for a bet SIZE true on turns and rivers?

Plan, 30 December 2026. Written and committed before any mark was looked at. Script: `size-late.mjs`, counting: `size-late-count.mjs`.

## Why

- With exact sizes a turn or river answer is graded with its size. Whether the SIZE part of that is true was never measured by itself.
- What is known is about all marks together: against six bet sizes 2.8% turned on turns (limit 1.5; failed), 1.39% on rivers (`deep-allin.md`, `typed-flops.md`).

## Three questions for every answer

1. **Kind**: was betting (or raising) itself right? `grade()` with `simple`, untouched by this work.
2. **Size wrong**: is the size called clearly worse than the best size on offer?
3. **Size fine**: is it called as good as the best?

A size mark is only given where (1) is right and there are at least two sizes of that play. Where betting itself is wrong or in doubt, the size has nothing to be measured by: "unsure".
**Today's size mark** is read out of today's grade: kind right and the full grade under 100 is "wrong", kind right and the full grade 100 is "fine", anything else none.

## Spots

- Dealt by Practice itself (`make()` of its own turn and river drills, only the sure pots, level 2), after stored flops. The hand Practice would ask about is noted; counted are all hands held there with over 6% of the top weight, by how often they are held.
- The flops are divided by a hash of the flop, whatever its suits and pot: 5 in 10 to choose the rule, 4 in 10 to judge it, 1 in 10 for dry runs. No flop is in two of them.

## The finer solve

| | App | Finer |
|---|---|---|
| Turn bets | .5 / 1 / 1.5 | .33 / .5 / .75 / 1 / 1.5 / 2 |
| Turn raises | .75 | .75 / 1.25 |
| River bets behind the turn | .5 / 1.3 | .33 / .75 / 1.3 |
| Turn all-in offered up to | 1.5 pots | 3 pots |
| Turn goal | 0.2% of the pot | 0.05% |
| River bets | .33 / .75 / 1.3, all-in at any depth | .2 / .33 / .5 / .75 / 1 / 1.3 / 1.75 / 2.5, all-in at any depth |
| River raises | .75, all-in | .5 / .75 / 1.25, all-in |
| River goal | 0.01% | 0.003% |

- **A**: with the ranges the app has at the start of the street. Tests the sizes and the goal.
- **B**, rivers only: with ranges that come out of the finer turn. What the app's coarser turn does to a river is in there too.

## When a mark is false

Loss = what the size gives up against the best size *of those the app offers for that play*, in the finer solve, as a share of what `grade()` measures by (the pot, or what a caller can win). In the finer solve a size is **right** when it is the favourite of the offered sizes, is played at least 15% of the time, or loses under 0.5%. That is the truth of the earlier tests.

- "Wrong" is false when the size is right there. "Fine" is false when it is not right there.
- **Large**: false, and the two sides are 2.5% of the pot or more apart: "fine" loses that much in the finer solve; "wrong" said by the app for 2.5% or more while the finer solve finds it right.
- Also reported, no limit: the loss against the best of ALL finer sizes; the marks that turn only between 0.5% and 1%.
- An app size the finer solve does not have, or a decision it takes under 1% of the time, is counted as unknown.

Weights: deals alike, hands by how often they are held, the sizes of a hand alike. Rates are of the marks given. Errors by jackknife over flops.

## Limits (for each street by itself; rivers under A and under B)

1. At most **1.5%** of the size marks given are false, by the mean and still with one standard error added.
2. At most **0.3%** are false and large, by the mean.
3. Of the marks "wrong" at most **5%** are false. (Stricter than the 10% used before: a false "wrong" is what teaches a mistake.)
4. At most 5% unknown.

The share of answers with a size mark is reported and has no limit; below 20% I say that the feature mostly says "cannot tell".

## Choosing and judging

- **Today's marks** are counted once, on the choosing half and the judging half together. They fail if they miss 1, 2 or 3.
- **The rule** is one of this family, chosen on the choosing half only, for each street: "wrong" from a loss of W on (never under `margin()`) if the size is played under 15%; "fine" for a loss up to F, or played at least Q of the time; everything between "unsure".
  A deep all-in on a river (`deepOnes`) is never "fine" and never the best size. Within W .5 to 8%, F 0 to 1%, Q 15 to 100% the one that gives most marks while meeting the limits with a third to spare (1.0% false with the error added, 0.2% large, 3.3% of "wrong").
- It is then written down here and committed, and judged once on the judging half. **A failure stays written**; that street then gets no size mark ("unsure" always) until another rule is judged on new flops.
- If only limit 1's error is missed ("only just"), it is not opened either.

## Not tested, whatever comes out

Opponents far from the solution, ranges before the flop, ranges of other flop solutions (marks as a whole turned at 1.5 to 3% by those), bets the app does not offer, a device that stops a solve early, pots with three or more players.

## Changed before anything was counted

- The finer turn has six bets and two raises, not seven and three: one turn took four minutes. These are the sizes `turn-sizes.mjs` uses for the same purpose. Only times had been looked at.
- Numbers: up to 150 turns and 150 rivers for choosing and as many for judging, fixed before a mark was looked at. The finer solves run on Modal with the app's own solver; one turn solved here as well was the same in all 5,044 numbers.
- The first look at today's marks is on the choosing half alone, as soon as about 60 turns or rivers are solved, and gives a verdict only if it is clear: false marks at 3% or more less two standard errors still over 1.5% is "clearly fails", under 1% with two added is "clearly passes". The judging half is not looked at for anything before the rule is written down.
- The count of today's marks for the play itself and for the whole answer was added on the first look. Two faults of the count were mended then: a line the finer solve hardly takes is unknown for these too, and a "favourite" has to be played at all.
- Today's marks were counted on the choosing half only, not on both halves as planned: the lines went live before the rest was solved.

## Today's marks fail (first look, choosing half: 74 turns, 33 and 38 rivers)

% false / large / false among "wrong", with every line at 1.5%:

| | Turn | River A | River B |
|---|---|---|---|
| Size | 2.68 +- 0.36 / 0.20 / 5.1 | 5.30 +- 0.94 / 0.80 / 5.3 | 6.57 +- 1.23 / 1.83 / 8.1 |
| Play | 1.77 +- 0.19 / 0.60 / 8.3 | 2.44 +- 0.46 / 0.86 / 7.1 | 4.16 +- 0.65 / 1.71 / 10.3 |

By the bar for an early verdict (a mean of 3%) only the rivers "clearly" fail; the turn size missed the limit by three errors. Since that evening a seldom play is wrong only from 4% on turns and 6% on rivers (`TURN_WRONG`, `RIVER_WRONG`). **These lines are provisional.**

## The rule for sizes, chosen on the choosing half (150 turns, 150 rivers) and committed before the judging half is looked at

`lateSize()` in `trainer/web/js/size-mark.js`. Bets only, where betting is right:

| | Turn | River |
|---|---|---|
| **wrong**: picked under 15% and behind the best size by at least | 4% of the pot | 8% |
| **fine**: the best size, and every other one loses at least | 1.5% | 1.5% |
| **fine** as well: picked at least 15% of the time and for a quarter of the bets | yes | no |
| **unsure** | the rest | the rest |

- The family written down first (W, F, Q) had **no** member that passes: what fails is "fine". A size that loses nothing among three often loses 0.5 to 1% among six. So "the best by a clear distance" was added, still on the choosing half. More than sixty variants were tried there, so its figures there are flattering; the judging half decides.
- Turn: 4% and not 3% (which passes too) so that size and play have one line. Rivers: with 6%, or with raises, no variant keeps the large ones under 0.2% under B.
- Raises have no size mark: on rivers 11% of the "wrong" were false (+- 13), 39% unknown under B.
- On the choosing half: turn 0.62 +- 0.15 false, 0.04 large; river A 0.00, B 0.20 +- 0.09 false, 0.11 large.

**Judged at the same time, once: the live lines for the play** (limits 1 and 2). Named before looking: if the turn fails at 4%, 5% is tried; if the river fails at 6%, 8% is. On the choosing half the turn passes at 4%; the river fails at 6% (large 0.33 under A, 1.85 false under B) and under B also at 8% (1.73). If 8% fails on the judging half too, no line cures it, and what is left are plays called RIGHT that lose with other ranges: said so, not hidden.

## A size that nobody in the range makes

In a perfect solution the answer to a bet that is never made is not one fixed answer: many are good enough to keep it from being made. So it is certain that the solver does not make it, and that it gains nothing; what it costs hangs on the answer the solver happened to end with.
- Marked "wrong" by the same line as any other, with `never: true` where under 0.1% of the range makes it. On the choosing half (lines 3 and 5%, raises too) such marks were false in 0.9% on turns and 2.7 and 0.6% on rivers: about as reliable as the others, not more.
- In words: "The solver never bets this size here." **No amount in big blinds**, and no "blunder" for it.

## Judged once, on the judging half (150 turns, 150 rivers; whole table: `size-late-out/judge.txt`)

| % | false | large | false among "wrong" | unknown | |
|---|---|---|---|---|---|
| Size, turn | 0.64 +- 0.12 | 0.09 | 0.7 | 0.0 | **passes** |
| Size, river A | 0.20 +- 0.12 | 0.03 | 0.1 | 0.0 | passes |
| Size, river B | 1.71 +- 0.69 | 0.78 | 2.2 | 5.9 | **FAILS** (limits 1, 2, 4) |
| Play, turn, 4% | 0.56 +- 0.07 | 0.18 | 1.3 | 5.4 | **passes** |
| Play, river A, 6% / 8% | 1.01 / 1.00 +- 0.13 | 0.23 / 0.19 | 0.9 / 0.8 | 7.5 | passes |
| Play, river B, 6% / 8% | 2.24 +- 0.29 / 2.04 +- 0.23 | 0.90 / 0.64 | 3.3 / 2.2 | 8.9 | **FAILS at both** |

(For the play only limits 1 and 2 were set.)

- **Turn sizes are marked by the rule.** 43% of the answers with a right bet get a mark, 12% of those marks are "wrong". For the rest: cannot tell.
- **River sizes get no mark.** The rule holds with the ranges the app has, and not when they come from a finer turn. On the choosing half B passed with 0.20: that was luck, or chosen for. These 150 rivers are used up now: another river rule needs new ones.
- **The river play** has no line that passes under B; 8% is a little better than 6%. Most of what is left false there is not a wrong "wrong" but a play called right that loses with the other ranges, which no line of this kind mends.
- The "too big" on turns alone have 0.27 large and 0.98 false: inside the limits, but closer than the total.

**Not checked:** opponents who play far from the solution, other preflop ranges, ranges from other flop solutions, solves stopped early on slow devices, more than two players.
