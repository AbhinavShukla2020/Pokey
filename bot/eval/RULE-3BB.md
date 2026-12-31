# Two tests at 3 bb on the same exact flops: the 4% rule, and the stored 2.5 bb flops

Plan and limits, 30 December 2026, before any solve. **Nothing here starts before the opener's ranges have passed C1 to C4 of `RANGES-3BB.md`.** BTN first; another opener needs its own flops.
Nothing is switched on by a hint, by a part of the test or by another opener.

**Question R** (C5): do turn and river marks behind the device's flop solve at 3 bb keep the limits of `LATER-STREETS.md`, with the app's lines, 4% on turns and 8% on rivers?
**Question F**: may the stored 2.5 bb flop grade a *flop* decision after a raise to 3 bb, where only the big blind called?

## Flops and solves

- 12 flops, drawn once by mulberry32 of seed 30123 from the stored three-size BTN flops at 2.5 bb, in proportion to how often their kinds are dealt: 5 unpaired rainbow, 5 unpaired two-suited, 1 paired, 1 one suit. Left out: the working and judging flops of `RANGES-3BB.md` and all flops of C0.
- By lot, 6 *choosing* and 6 *judging* flops; the judging six hold at least 2 rainbow and 2 two-suited.
- Exact solves at 3 bb, three sizes as stored: the final ranges on all 12; the ranges of each half (C3) on the judging six. **24 solves.** All of R is judged on the judging six; F chooses on the first six.
- Money: $5 are reserved. BTN flops at 2.5 bb cost $0.08 to $0.25, so 24 are likely $3.50 to $5. The judging six are solved first, all three ranges. Under $1.50 left after them: the choosing six wait for a new decision, and F has no verdict.

## R: limits

Those of `LATER-STREETS.md`, unchanged, turns and rivers each, against the final ranges and against each half: at most 1% of the marks wrong, also with one standard error over flops added; no group above 2%, groups under 4 flops without a verdict; a grade only where it stays with the shifted ranges; device limits as there. The lines are those of the app since 30 December (`lateLine` in `model.js`): 4% on turns, 8% on rivers; not chosen again, and if the app's lines change before the first solve this test takes the new ones. What is false stays as it was: marked wrong, but the favourite, made at least 15%, or losing under 1.5%.
`SIZE-LATE.md` found that rivers do not pass even at 8% behind ranges from a finer turn. So turns and rivers pass or fail here each by itself.

## F: rule and limits

- *The rule*: the same line of play on the stored flop, bets matched by their share of the pot. The hand's favourite there, or a play made at least 15%, is right. Any other is wrong if it loses at least L of the pot, else it has no grade. No grade: a hand that is not in the stored range, a line under 5%, an all-in that only one of the two has, sizes.
- *L*: the smallest of 1.5, 2, 3, 4, 6% that on the choosing six keeps at most 1.0% turned and 0.2% large. None does: F ends.
- *Judged once*, on the judging six, against the app's own grade on the exact 3 bb flop, weights by how often hands and lines come up at 3 bb, both players:
  1. at most **1.5%** of the marks turned and at most **0.3%** at a cost of 2.5% of the pot or more, by the mean, against the final ranges and against those of each half;
  2. no flop over twice these;
  3. at least 40% of the plays still get a grade.
- Passed: BTN's raise to 3 bb exactly, big blind the only caller, the flop alone. Turns and rivers go by R.
- Six judging flops are few. That is why 2 is there, and why a pass is for one opener and one size.
