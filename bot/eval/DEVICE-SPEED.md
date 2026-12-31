# The solver on the player's device: the same accuracy sooner?

## The plan, written on 30 December 2026 before any measurement

**What is there already** (not tried again): vector code in wasm, endings eight at a time, suit symmetry, blind rounds between measurements,
averages with gamma 5 and beta 0; DCFR+ and planned weights were tried and gave nothing (`SCHEDULES.md` on cfr-schedules); a chip was no cheaper
(`bot/gpu/RESULTS.md` on gpu-solver). Turns and rivers run on one thread in the browser. Flops are not solved on the device at all (`DEVICE` in menu.js).

**Candidates**, each switched off unless asked for, so that the old solver is there to the last digit:
* `lazy:K`: an action that no hand of the player takes is worked out only every K-th round, its whole branch left out in between. K = 3, 5, 8.
* `ahead:A:G`: predictive discounted regrets (PDCFR+, Xu and others 2024, arXiv 2404.13891): play from the regrets with the last round added once more.
  Alpha 2.3 and gamma 5 as in the paper, and 1.5 with 5. Needs a third table, so on turns only if something else pays for the memory.
* both together.

**Spots**: requests exactly as the app makes them (`trainer/test/speed/spots.mjs`), from stored flops with check and three bet sizes: 8 flops, each with a
turn after check, check, and a river after that. The first 3 flops (6 spots) are for choosing, the other 5 (10 spots) for judging.

**Measure**: seconds in the wasm engine and rounds to 1%, 0.5% and 0.3% of the pot and to the app's own goals (turn 0.2%, river 0.01%). Old, new, old, new, ..., five
repeats, one thread, plugged in, lid open; the middle of the repeats. Distance measured every 8 rounds (rivers 40), the time of measuring left out and noted apart.

**Limits.** A candidate goes in only if on the judged spots
1. the geometric mean of the time to the app's goal falls by 15% or more, and to 0.3% it does not rise;
2. no spot is slower to the app's goal by more than 5% or by more than the spread of its own repeats, whichever is more;
3. the distance the solver claims is confirmed, within 0.01% of the pot, by a best response that shares no code with it (own evaluator, hand against hand);
4. the value of the spot differs from the old solver's by no more than the two distances added up;
5. the engine's memory after the solve is not larger on any turn, and on rivers by less than 2 MB (a turn needs ten times what a river does);
6. two runs give the same bytes; every test of the solver passes; with the switch off the answers are those of the old engine.

## Added on 30 December 2026, after the choosing spots and before any judged one

`lazy` and `ahead` are out, by work counted (the Mac was overloaded, so the first times taken are thrown away). Looking ahead needs 1.4 to 2.4 times the rounds.
Leaving out unused actions saves only 1 to 9% of the work of a round and needs from 27% fewer to 37% more rounds: less work on the widest turn (0.71), more on another (lazy:3 1.29, lazy:5 1.11), about the same on the
third, and on rivers 0.85 to 1.29. That breaks limit 2. Their code is not kept.

New candidate, found while looking for slow loops: **the library's solver**. Vector code written out by hand, a distance measured in one pass instead
of four and tables of 16 bits were made and tested on 22 and 23 December for the stored flops (`b74aaf9`, `0675d8b`, `9fdd3ee`), on a line of branches that never came to
next2, so the app's engine never had them. Ways: 32-bit and 16-bit tables, for turns; rivers stay at 32 bits. The limits above hold unchanged. Added to them: the time
that counts is the whole of the app's own loop, measuring included, since the candidate changes what measuring costs.
