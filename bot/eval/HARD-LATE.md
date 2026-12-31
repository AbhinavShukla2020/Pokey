# Hard questions in 3-bet pots and on turns, and the shortcut on the flop

December 31, 2026. Goes on from HARD-FLOP.md.

## The plan, written before anything was counted

**1. The shortcut.** In "Which is the better call / check-raise?" on the flop five orders were kept near half, but not somebody who puts two of them together. Three such players, over about 300 dealt questions of each kind:
- *draw over nothing*: one hand has a gutshot or better and the other has neither a pair nor such a draw: the draw. Else the stronger hand now.
- *draw over a small pair*: a flush draw or an open-ended one before everything below top pair. Else the stronger hand now.
- *ladder*: top pair or better, then flush draws and open-ended ones, then second and lower pairs, then gutshots and ace high, then the rest. On the same step the stronger hand now.

If one of them is right in more than 60% of the questions of a kind, that kind does not count as hard as it is, and the mix is made again with that player among those that are held to 60%. If that cannot be done, it is said here and the share of these questions on Hard goes down.

**2. The count.** Clear, hard and "everybody right" (none of the five players of `habits.js` is graded wrong) by pot and decision, as in HARD-FLOP.md:
- 3-bet pots: stored flops, the 3-bettor's bet, the answer to it, the answer to a raise. Practice does not deal these pots by default, because who holds what there is not settled (trust.js). So this is only what there would be. **Nothing is built for them, whatever comes out.**
- Turns and rivers: every hand of the decisions in the bank of `late-pack.mjs` (616 streets, 1200 hands). The bank itself was chosen for hard hands, so what counts is the share of each kind of spot and not how many there are.

**3. What is built:** the thinnest kind of turn spot for which the bank can give questions. Thin is where the bank has the fewest hard hands for its drill. First two hands compared in one stored decision, by the rules of HARD-FLOP.md: right by `grade()` for one, graded wrong for the other, a reason out of `meet()`, no simple order and none of the three players above right in more than 60%. Enough: at least 60 different pairs, half of them hard, on at least 30 different turns.
