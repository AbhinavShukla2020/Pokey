# Can turns and rivers be graded after a flop that is not stored?

## Result, 30 December 2026: not today. Nothing was opened

`d.hint` and "Estimate" stay everywhere they were. Raw counts: `later-streets/`. 36 flops, 144 turns, 105 rivers, each held against the stored flop.

Marks that were wrong, of those given, with the shift rule (a grade only where the shifted ranges give the same):

| Ranges from | Street | line 1.5% (today) | line 2.5% | line 4% | graded at 4% | Verdict |
|---|---|---|---|---|---|---|
| **S** similar stored flops, at no cost | turn | 4.46 +- 0.56 | 1.96 +- 0.38 | 0.86 +- 0.24 | 52% | only just, and hj-bb at 2.03 |
| **S** | river | 4.53 +- 0.46 | 2.70 +- 0.42 | 1.61 +- 0.35 | 53% | **fails**; five groups over 2%, the worst 3.21 |
| **D** the device's flop solve | turn | 1.38 +- 0.14 | 0.17 +- 0.07 | 0.05 +- 0.03 | 52% | meets limits 1, 2, 3 and 5 |
| **D** | river | 2.31 +- 0.21 | 0.73 +- 0.12 (half that did not choose: only just) | 0.31 +- 0.06 | 55% | meets 1, 2, 3 and 5 at 4% |

- **S fails.** Its ranges at the turn are 12.8% apart from the true ones, against 5.9% for D and 2.6% for the exact program at 0.3%. Small blind against big blind alone looks good (0.37 and 0.63), but that is one pot of five picked after the count, and limit 5 asks for all 36. Not opened.
- **D is accurate enough and too slow.** Limit 4: 180 seconds. On two cores of Modal 3 of 18 flops of "one raise, big blind calls" were done by then and 0 of 6 blind against blind; the middle was 5 minutes, the longest 20. A phone or a browser will not be quicker.
  In 3-bet pots 8 of 12 were done by then, and the kind meets the limits as a whole. But there is one flop for each pot, so no pot has a verdict (limit 2: at least 4), and what each needed of memory was not written down (of 8 tried in December 2 needed over 300 MB).
- With today's line of 1.5% no way passes, not even X on rivers (2.16%): most of that is a loss just over the line that is just under it by the true ranges. By the harder truth (right only under 0.5%) D has 0.34% on turns and 0.91% on rivers there, with the shift rule.

**What could open it**: let an own hand wait 5 to 20 minutes for its flop, on a computer, with line 4% and the shift rule. That changes limit 4, so it is a decision and not a finding. Or four flops for each 3-bet pot, with time and memory in a real browser.

**Not tested**: a browser or a phone; bet sizes the tree does not have; opponents far from the solution; ranges before the flop (all ways begin with the same). This is no blind test: December's averages were known, and D's flops are the ones from then.
The new solves ran on a busy Mac and could end by the clock of 15 s. The slowest of the first 24 flops was solved again with 90 s: marks wrong 0.59 and 0.49% on its rivers, 0.16 and 0.15% on its turns, so that does not carry the result. D's times are Modal's and not touched by it.

## The alternative: what Practice deals

| | Measured | Limit |
|---|---|---|
| turns and rivers among questions after the flop (new player, 2,000 spots) | 75% (45% of all spots) | at least 30%: met |
| flop and turn that were there before, in 1,000 turn and river questions | **7.4%**, at most 8.9% | under 2%: **missed** |
| the same with the change below | 0% | met |

There is no shortage: 835 stored flops of the sure pots, 3,575 ways to a turn, 140,839 different turns, about 82 million questions at each player's first decision on the turn alone. So this gives more *different* hands, not a larger share of turns.

**Built**: Practice remembers the flop and turn of the last 1,500 turn and river answers and draws another turn card on that flop (`opt.turns`, `turnName()`; `drills.js`, `mix.js`, `practice.js`). Tests: `test/practice/turn-again.test.mjs` and `.cjs`; the browser test fails without the change (5 of 24 came again on two flops).
The simulation takes every spot as ready; a player who answers faster than turns are solved gets fewer of them.

**Where grades are missing** is own hands and the bot table. Of the flops real cards bring, stored: BTN against BB 42%, UTG 7.7%, HJ and SB 4.9%, CO 2.8%. More stored flops of CO, HJ and UTG give grades there at the full standard.

To do it again: `later-streets.mjs solve` (needs the raw files of 27 December), then `later-streets-count.mjs`, and `later-streets-deal.mjs`.

---

# The plan, as it was written before the count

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
