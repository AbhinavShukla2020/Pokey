# Can turns and rivers be graded after a flop that is not stored?

Plan, 30 December 2026. Written and committed before anything below was counted.

**Seen before this was written**, so nobody takes it for a blind test: the averages in `typed-flops.md` (branch `typed-flops`, 27 December). They say that behind the device's own flop solve
0.30% of the turn marks (line 1.5%) and 0.54% of the river marks (line 4%) turned, 1.63% on rivers with the line of today, and that the solve took 5 minutes in the middle on two cores. Not seen: any figure by pot, flop, line or size, and any count by the
definition below. That test had looser limits (1.5% turned) and none for groups.

## Method

A stored flop is the truth. It is treated as if it were not stored, the ranges at the turn are made another way, turn and river are solved from there as the app does it, and the app's marks are held against the stored flop's own turn and river.

| Way | Ranges at the turn from | Data |
|---|---|---|
| **D** | the device's own flop solver, same three sizes, to its own 0.14% | the raw files of 27 December: 36 flops, 144 lines, 105 rivers. Counted again, nothing solved |
| **X** | the exact program stopped at 0.3% (not possible on a device), for comparison | same files |
| **S** | the play of the most similar stored flops of the same pot, carried over hand by hand | new: ranges need no solve; marks need about 300 turn solves |
| **D', S'** | D and S with a deliberate shift: the strongest 15% of hands check or call half of the times they would have bet or raised on the flop | new solves |

Menu: flop .33/.75/1.3, turn .5/1/1.5, river .33/.75/1.3, raises .75, as the app solves it today (behind a turn it looks ahead with two river bets, and a river that is reached is solved again with three).

**S in detail**, fixed here: of the same pot, not the same flop up to suits, the same number of suits and the same pairing; the 3 nearest by rank (high card counts double). A hand takes the average play of the 5 hands most like it on each, by its chance against
the other range over the same sample of run-outs (mean and spread), its strength now, and how many cards of the flop's suit it holds. No setting is tuned; if one ever is, on flops outside the 36.

## What counts as a wrong mark

- **False mistake**: marked wrong, but behind the stored flop it is the favourite, is made at least 15% of the time, or loses under the app's own limit (`LATE_LINE`, 1.5% of what is at stake).
- **Missed mistake**: marked right, but behind the stored flop it is none of these.
- A mark is given by today's `grade()`: line 1.5% on turns and rivers, no grade on lines under 5%, all-ins over 2.5 pots by `deepOnes`.
- Weights: every flop alike, in it every line, in that decisions and hands by how often they come up, all plays of a hand alike. Decisions from 1% on.
- Shown beside it, not decisive: the harder truth of the older tests (right only when it loses under 0.5%), and wrong marks that cost 2.5% of the pot or more.

## Limits

1. At most **1%** of the marks given are wrong, turns and rivers each, by the mean; and still with one standard error over flops added.
2. No group above **2%**: pot, kind of pot, suits of the flop, paired or not, high card, line on the flop, street, facing a bet or not. A group with fewer than 4 flops has no verdict and is not opened.
3. A grade only where the answer stays the same with the shifted ranges (D' or S'). Without that run nothing is opened, whatever 1 and 2 say.
4. **On a device**: the app gives a flop 180 seconds and 300 MB (`FLOP` in tree.js). A way that does not fit there for a flop gives that flop nothing. If it fits for under half of the flops of a kind of pot, that kind is not opened.
5. A wider line may be tried once: no grade for a seldom play that loses under 2.5 or 4%. It has to meet 1 and 2 on the half that did not choose it in December and on all 36.

If a class of spots meets all of these it is built for that class only.

## The simplest alternative

Practice deals turns and rivers from stored flops only, solved on the device behind exact ranges. Counted from the files, without solving:
- how many different questions there are: flop (up to suits), turn and river card (up to suits), line with every action at 5% or more, hand held at 6% or more of the commonest one, as `drills.js` deals them;
- what Practice deals today: 2,000 draws of a new player by `choose()`, and how soon a flop comes back.

**Enough** means: at least 30% of the questions after the flop are turns or rivers, and of 1,000 turn and river questions in a row under 2% have a board (flop and turn) that was there before. If one of the two is missed, that is what gets built. More flops do
not count as a gain where neither is missed.

Also counted: how often a flop at the table or in an own hand is a stored one, because that is where grades are really missing.

## Power

The Mac was on battery when this was written. New solves (S, D', S') wait for the charger and an open lid. Counting is light.
