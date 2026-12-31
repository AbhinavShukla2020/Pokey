# May three-player pots come into Endless and the daily session?

December 31, 2026. Practice deals by itself only drills on the list `SURE` (`trainer/web/js/trust.js`). None with three players is on it.

## The rule the others got there with

Never written down in one place; put together from `pot-trust-plan.md` (which pots), `RIVER-RIGHT.md` and `SIZE-LATE.md` (which marks). A kind of spot is on `SURE` only if

1. **the solve is close**: the solution is exact, or its marks were held against an exact one;
2. **the ranges do not decide it**: solved again with the ranges of three other sources, at most **1.5%** of the marks given turn, at most **0.3%** at a cost of 2.5% of the pot or more, and at most **10%** of the marks "wrong"
   are false; by the mean of the sources, the first two also with one standard error added;
3. **enough is said**: at least **40%** of the plays have a mark, and the solver's own play can be called right. Else a player who answers well hears nothing.

An outside check of our solver answers 1 only: GTOpen was given our ranges. The ranges of the same small blind's call on two-player flops failed 2 clearly (5.07 / 1.55%), and so did every
cold call in position (4.90 / 1.87% and 5.70 / 2.70%). So 2 cannot be taken for granted where the small blind or the button calls.

## Point 3, already counted (`three-sure/cover.mjs`), places that come up at least 1% of the time, three players still in

| Spots | plays with a mark | solver's own play has one |
|---|---|---|
| the eight marked flops, facing a bet | 18 to 26% | **0%** |
| the same, no bet yet | 0% | 0% |
| rivers, raised pots, facing a bet | 51 to 78% | 42 to 67% |
| rivers, raised pots, no bet yet | 2 to 22% | 1 to 21% |

Counted again with the marks of 7304aa09 (4,682 marks on seldom bets gone from five flops): facing a bet 17 to 26% of the plays, the solver's own still **0%** on all eight, AhTh6s (24%) and AhJd3d (25%), which passed free
solves of another solver, among them. Taking marks out can only lower this. The rivers are unchanged.

**The marked flops fail 3** whatever 2 says: a right answer there never gets a grade. **Rivers before a bet fail 3** too. What is left are rivers of raised pots facing a bet: four pots, 38 places, but only two boards.

## The test of point 2 for those rivers, written before anything of it was solved

- **Rivers:** btn-sb-bb 9s8s6d3d2h and Kd8c5h2sTh, co-btn-bb and utg-btn-bb Kd8c5h2sTh. All stored ones of three players in raised pots.
- **Other ranges:** the charts of December 23 (`final.bp`, as in pot-trust), of `blueprint-next.bin`, and of `night4.bp` (December 22). `long` is no longer on this Mac, and `x` needs exact flops that three-player pots do not have. night4 and
  December 23 are one family, so this is a little less than three independent sources.
- **How they reach the river:** every hand's weight on the stored river times the source's chance of holding it before the flop over the app's. The play on flop and turn stays the app's, and hands the app's range does not hold cannot come in. Both make this test **easier** than the
  true one, so a fail is a fail, and a pass is only a pass of this easier test and is reported as such.
- **Solver:** the one that made the stored rivers, same bets, 4 times its rounds. First with the app's own ranges, for the noise: if that alone turns more than 0.3% of the marks, the rounds are doubled once.
- **App:** the mark by `grade()` for every kind of play of every hand, at places dealt (three still in, at least 1% of the time, facing a bet). **Truth:** right if it is the favourite, made at least 15% of the time, or loses under 0.5% of the pot at
  the decision; else wrong. Weights: how often place and hand come up. A river is one unit for the standard error.
- **Verdict:** limits of point 2, for the four together. Each river is shown alone. No other line or group is tried afterwards. If it fails, these rivers stay out of default Endless and out of the daily session.
