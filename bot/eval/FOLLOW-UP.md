# Three players: what a play costs when the hand goes on badly after it

A hand that never makes a play hardly learns how to go on after it. The price of that play, as shown for turns and rivers with
three players, counts the hand going on with its own average play (`worth` in `trainer/engine/src/multi_values.rs`), so it can be
too high. Known before this was written: on the turn Kh7d2c4s QJs calling cost 21% of the pot as learned and 3.8% going on as well
as it can. Nothing else had been looked at.

## Plan, written before any other number

**Spots.** Ranges come from the stored flops in `trainer/web/data/multi`, by the way the app hands them to the device (`request` in
`multiway-solve.js`).

| | Flop, pot | Turn card | Line on the flop |
|---|---|---|---|
| T1 | Kd8c5h, button and both blinds | 2s | everybody checks |
| T2 | Kd8c5h, CO, button and big blind | Th | everybody checks |
| T3 | 9s8s6d, button and both blinds | 3d | the most common bet that both call |
| T4 | AhJd3d, button and both blinds | 7c | everybody checks |
| T5 | KcTc7d, button and both blinds | 4s | everybody checks |
| T6 | Js8s4c, button and both blinds | Qh | the most common bet that both call |
| R1 to R6 | the same six | T1 9h, T2 3c, T3 Kh, T4 9s, T5 2d, T6 5c | the turn is checked through |

If a line is not stored, the flop is checked through instead, and the result says so.

**Solves.** As on a device: 40 million numbers at most, turns and rivers to the rounds at which the app calls them settled, one solve
seed, priced with as many deals as `multiStreet` takes. River ranges come from the turn solve.

**What is compared**, for every hand and action at every decision that is stored (reached at least 0.4% of the time):

- as shown: the loss by today's prices, and the mark by today's rule (`margin`, 5% line on turns, 4% on rivers, twice `gain`, two
  standard errors);
- the truth: the exact price of the same play (`bot/exact`, every hand and river card) with the hand going on as well as it can
  against the average play of the others; and, to see the effect alone, the exact price going on as it learned.

**Counts**, turns and rivers apart, each mark weighed by how often the decision and the hand come up:

1. marks whose true cost is under 1% of the pot: wrong marks. **Over 1.5% on a street, all its spots together: that street's
   grades are reported at once, to be taken away until the mend is in.**
2. marks whose true cost is under the line that marked them.
3. both by how often the hand makes the play: never (under 0.5%), up to 5%, up to 20%, more.

**The mend** is priced the same way on the same spots. It counts as good if wrong marks are at most 1.5% on each street, and no single
spot has more than with today's prices.
