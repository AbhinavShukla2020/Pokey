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

## Result, 30 December 2026: 32-bit tables go in. Times are rough

The Mac was busy, so turns and rivers are judged by processor time, old and new in turn every few rounds, 5 repeats. The wall clock on a quiet Mac is not measured.

| Judged spots, the app's own loop to its goal | old | new | rounds old, new |
|---|---|---|---|
| BTN-BB Ks7c2d 9h | 6.50 s | 5.12 s | 224, 224 |
| SB-BB AhJsTh 5h | 7.62 | 5.49 | 240, 240 |
| CO-BB AdJc2c 7c | 4.12 | 3.10 | 176, 176 |
| BTN-BB 3-bet Kd6s3s Jh | 1.38 | 1.09 | 144, 144 |
| BTN-BB Td8c5c Ac | 7.12 | 5.12 | 240, 240 |
| the same with 4s, 8c, Qs, 3c, 6h | 0.404, 0.481, 0.260, 0.042, 0.358 | 0.320, 0.373, 0.203, 0.033, 0.266 | the same |

Turns take 0.75 of the time, rivers 0.78, the slowest spot 0.79. To 1%, 0.5% and 0.3% (rounds alone): turns 0.79, 0.78, 0.78; rivers 0.91, 0.80, 0.78. Distance and value are the old ones to every digit written down.
* Limit 3: all 10 judged spots confirmed by the independent best response, to 0.0001% of the pot.
* Limit 5: the same memory; one turn of eight takes one 64 KB page more (1002 against 1001), so to the letter that spot misses the limit. In a browser the distance is measured in two goes instead of one, which saves a table.
* 16-bit tables: half the memory, but more rounds (208 against 152 on a turn, 3000 against 2560 on a river) and no time saved. Not used; `bits: 16` asks for them.
* On computers, not on phones, a turn up to 300 MB is now shared between workers, with one worker's answer to the last digit. What that saves by the clock is not measured.

## Flops (three sizes, to the device's own 0.14%)

The river loops of `live.rs` are vector code now: 0.69 to 0.83 of the processor time a round on 8 flops, the same answer to the last digit with one worker. In Chromium on an M4 with 10 cores (the app then uses 6 workers), load 15 to 47 from other work, one run each:

| Flop | December, 2 cores of Modal | old | new | rounds old, new | memory by the engine | held by the browser on top, old, new |
|---|---|---|---|---|---|---|
| UTG-BB Ad9d4d | 131 s | 41 s | 32 s | 664, 712 | 203 MB | 283, 339 MB |
| CO-BB Th8h2h | 182 | 57 | 46 | 688, 678 | 215 | 375, 340 |
| HJ-BB Kc9d9c | 304 | 103 | 70 | 990, 990 | 281 | 386, 397 |
| BTN-BB Ad9d6d | 311 | 62 | 50 | 669, 670 | 226 | 367, 416 |
| UTG-BB 7s5h3h | 573 | 93 | 73 | 1176, 1176 | 275 | 382, 475 |
| HJ-BB QsJh6c | 830 | 159 | 129 | 1492, 1493 | 293 | 473, 477 |

* The limit of 180 s is met on all six, by the old engine too: most of the gain over December is six workers and this processor, about a quarter is the new code.
* The engine's own count, which the 300 MB limit goes by, is for one worker. With helpers the browser holds 280 to 480 MB. So "within 300 MB" is true by the app's rule and not in fact.
* By that rule 14 of the 18 flops "one raise, big blind calls" fit; BTN-BB AdAc2c, Ks2s2h, Kc9d9c and CO-BB QsJh6c need 306 to 314 MB and are refused.
* With two workers in node: UTG-BB Ad9d4d 86 s old, 107 s new by a disturbed clock (156 and 127 s of processors); BTN-BB Ad9d6d 344 s old (404 s of processors).
* Not tried: Safari, a phone, a computer with four cores. With two workers it is slower, as above.
