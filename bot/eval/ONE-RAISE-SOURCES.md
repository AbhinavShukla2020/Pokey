# The big blind against one raise, first in, and the button against a blind's 3-bet: do today's grades hold with other sources?

Written January 1, 2027, before the count. Script: `one-raise-sources/count.mjs`. From charts alone, nothing is solved.

## What was tested until now

- **Raise to 2.5 bb.** 437 hands (four openers) solved on 24 flops with the live charts' ranges on both sides. **No other raiser, ever.** Wanted there was only that following the app loses at most 0.05 bb a decision; it did.
- **2 and 3 bb.** The same, twice, and the second raiser was *our own chart* with an eighth more hands (2 bb) or an eighth fewer (3 bb): about as near to ours as the source `x`. In `BB-VS-SB.md`, where such a stand-in was held against real solves with two other trainings, it missed 82% of the move.
- **`PREFLOP-AGREE.md`** has one line on 2.5 bb: 3.8% of the grades *without a solved value* turn by the mean of the five trainings. No limits, all openers together, the solved ones (57%) left out. `PREFLOP-ALONE.md` leaves this decision out. So nothing there covers these grades.

**Seen by now:** that line; the first table of `preflop-audit/audit.mjs`, by opener and with other definitions ("right" hardly made elsewhere: about 20% against BTN among grades without a solved value; somebody who plays as another training would be blamed in 1.3 to 2.0%, as GTOpen in 0 to 0.4%; first in 0.4 to 1.8 and 0 to 0.3%). Not seen: anything by the definitions below.

## Reading 1: against what the other sources do, 2.5 bb

Every grade an ordinary player gets today (fold, call, 3-bet, by `grade()`), each play of a hand alike, hands by combos. Sources: `long`, `dec23`, `s102`, `s103`, `next`, and `gtopen`. As in `PREFLOP-AGREE.md`:
- *turned*: called right, and the source makes it under 15% of the time and has another favourite; or called wrong, and the source makes it at least 15%;
- *large*: called right and made under 5%; or called wrong and its favourite.

Limits: 1.5% turned and 0.3% large, by the mean of our five with one standard error over them added, and by `gtopen` alone; 10% of "wrong" false; 40% graded; a right play known for half of the hands. Over every hand, and over the *open* ones (not folded at least 95% of the time by all seven).
Counted for all grades together, for those with a solved value and for those that stand on the chart or a rough value.

**Passes**: all grades together meet every limit in both counts. If they do not, but the solved ones do, those alone have passed. Else it failed.

**What this reading is worth.** A source's frequency is not a value. Where two plays are worth nearly the same, sources differ and none is wrong, so this is harsh on "right"; and our five share their groups of hands, so a pass is not a proof. It is the same yardstick that closed the other kinds today.

## Reading 2: a solved value with another raiser's hands, all three sizes

The charts of all sources hold one answer for 2, 2.5 and 3 bb, and GTOpen knows only 2.5. Their answer at 2.5 says nothing at 2 (a call there is right for twice as many hands), so **reading 1 cannot be made at 2 and 3 bb**, and nothing is put in its place. What can be told for all sizes: how the value of a call moves when the raiser holds another source's hands.
Move = slope times the change in equity of the hand against the raiser's range, over all 1,755 flops (`vs-threebet/eq.c`); slope: value on equity inside pairs, suited and offsuit hands, for each opener and size. Every source opens the same hands at all sizes, as our own chart does.
- *turned*: a clear call that falls under -0.05 bb, a clear fold that rises over +0.05. *Large*: beyond 2.5% of the pot on the flop (2 bb 0.11, 2.5 bb 0.14, 3 bb 0.16).
- The same limits, over clear marks by combos. Also shown with every move doubled, since the stand-in misses much.
- **It can only find a fault.** Over a limit, undoubled: failed. Otherwise: no fault found, which is not a pass. For 2 and 3 bb the best verdict is therefore "cannot be shown".
