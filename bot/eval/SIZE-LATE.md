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
