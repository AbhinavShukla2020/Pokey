# Any flop, solved on the device, to look at in Study: the third test

Written on 31 December 2026, before any of its thirty flops was solved on a device setting. The switch is `SHOW_HERE` in `trainer/web/js/menu.js`. It is off, and stays off unless this test passes.

## What is asked

May Study show a flop that this device solved itself, without grades, in the five raised pots against the big blind (BTN, CO, HJ, UTG, SB open 2.5 bb, 100 bb deep), on computers only?
Two versions missed limits that were fixed beforehand (`trainer/test/flops/typed-flops.json`). The note of the second says that there is no third version. The coordinator of the work reopened the question
on 30 December on conditions: fresh flops, limits committed first, the true loss measured, and the causes of the old misses found.

## Why the second version missed (found on used flops only)

**BTN against SB, 3-bet pot, Kh9s9c: a true loss of 1.0% behind an own estimate of 0.12%.**
- Cause: that version let the small chance that every play keeps while training fade out from round 150 (`steady: 150`). A play that is almost never made (the small blind's check) is then hardly trained against any more.
- Repeated: 1.18% with that setting and seed 1, 0.07% with seed 2. So it was luck when it went well. With the constant chance that the app uses: five solves (old and new bet sizes, three seeds, stops of 0.14% and 0.12%), none over 0.05%.
- The solver's own estimate (`LiveSolver::gap`) could not see it. It counts what is gained by choosing better on the flop, with average values of what comes later. It stays an estimate and is never shown as a distance.

**One shown favourite that cost 1.36%.** Two solves of one flop with other cards dealt often differ on just such hands. See the rule below.

**Prices.** A flop play was priced with the hand's own average play at its later flop decisions, which is hardly learned for plays that it never makes. Now the best follow-up counts, as on solved turns and rivers
(`LiveSolver::prospects`, counted out by hand in `bot/tests/solver.rs`). This was not a cause of the two misses: there the cost of a play came from the exact program.

## The candidate

1. The flop is solved twice, seeds 1 and 2, each with the app's own setting: 64 strength groups, 3 rivers a turn card and round, constant chance of 0.1%, until its own estimate is 0.14%. That takes twice the time.
2. The play shown is that of the first solve.
3. No play is shown for a hand
   - of which less than 10% of what it began with is left,
   - or less than 50%, if its two best plays are within 1% of the pot,
   - or whose most frequent play differs between the two solves, if these two plays are more than 0.5% of the pot apart by the first solve's prices.
4. Nothing is said behind a play that a range makes less than 5% of the time.
5. No grades, neither here nor on turns and rivers behind it.

The app did this behind the closed switch until the test was over (`trainer/web/js/here-flops.js` at bc599859; now it solves once). It needs an engine that takes a seed (`solve` in `trainer/engine/src/lib.rs`); the published one does not, and the app then says so and keeps nothing.

### Its figures on used flops

Fifteen raised-pot flops of the 36 that were solved twice; judged with `trainer/test/flops/any-flop-judge.mjs`. "Costly play shown" is December's: the most frequent play of a hand that shows one, while the stored flop makes it less than 15% of the time, does not make it most, and gives it a cost of more than 1% of the pot.

| Rule | Flops with a costly play shown | Such plays | Hands without a play, average / most |
|---|---|---|---|
| One solve, the second version's rule | 5 of 15 | 11 | 0.1% / 0.5% |
| One solve, point 3 without the comparison | 3 of 15 | 6 | 0.3% / 1.5% |
| **The candidate** | **1 of 15** | **2** | **0.3% / 1.5%** |

The candidate was chosen among five ways of using two solves by these same fifteen flops, so its figures flatter it. The nine other used flops of the 24 were not solved twice when this was written; their
result is added below and changes neither the rule nor the limits. For the one solve of these figures the prices were the old ones.

**The nine others, solved twice on 31 December after the rule and the limits were fixed** (the first fresh flop was being solved by then). They change nothing in the test, but they correct the table:

| Rule | The nine: flops with a costly play shown | All 24 | Hands without a play on the nine, average / most |
|---|---|---|---|
| One solve, point 3 without the comparison | 3 of 9 | 6 of 24 | - |
| **The candidate** | **3 of 9** | **4 of 24** | **0.6% / 2.7%** |

- On these nine the second solve prevented nothing. That it did better on the first fifteen (1 against 3 flops) is partly because it was chosen by them.
- By weight, bad plays are far below the limit on all 24. The worst single one shown costs 4.4% of the pot (utg-bb 7s5h3h).

**What the new prices changed: next to nothing.** Twelve used flops, each solve priced both ways, 98,418 plays of hands compared with the stored flop. "Wrong" is a play made less than 15% of the time that costs 1.5% of the pot or more.
- 19 of the 98,418 get another verdict. Of the plays called wrong, by weight, 23.07% are not wrong by the stored flop with the old prices and 23.16% with the new ones.
- Plays that the solve never makes are priced 1.37% of the pot off on average, almost always too dear, with either price. So the error does not lie in the later flop decisions but behind them, on turns and rivers.
- So the device's prices must not be used for grades, whichever way they are counted.

## How the true loss is measured

The exact program needs 9 to 20 GB for these flops in its smaller tables (`trainer/engine/examples/needs.rs`), and this Mac has 16 GB shared by everything. It cannot be used here, and the test is to run on this Mac.
Instead (`trainer/engine/examples/held.rs`): one player is held to the shown flop play, everything else is solved again by the small solver for 800 rounds, and the loss is read off against a solve with nobody held.
- **It is not independent of the small solver.** What stands behind it is a comparison with the 24 true losses that the exact program found in December (12 flops, both players): the one large loss is found (1.16% against 1.02%).
  The other 23 lie between -0.01 and 0.14%. There the measure is between 0.17 points too low and 0.01 too high.
- So 0.20 points are added to what it says: a little more than the most it was ever too low.
- **Independent check on five flops.** The exact program holds each player to the shown play and solves everything else (`typed held` in `trainer/engine/src/bin/typed.rs`), on a machine with enough memory (Modal, at most $2 in all, and
  only if the stop for the whole account leaves room). It is one flop of each pot, the first by the draw: btn-bb Jc8d3d, co-bb Ts7c2d, hj-bb 7h5d4c, utg-bb 8s7h5h, sb-bb Kd7h6s. The small solver's measure is taken on all thirty.
  - **What it is held against** is the value stored with the flop (0.1% or nearer, same solver, bets and rake), and each held solve goes to 0.1%. Solving the flop once more to 0.05% and the held ones to 0.07%, as in December,
    would cost about $3.60. Decided on 31 December before any fresh flop was solved. In return the errors are counted in limit 1.
  - The error is no strict bound: it is an average over two players, and one of them alone can be off by up to twice as much.
- A best answer with every turn solved anew (`wholeflop.rs`) was tried and is not used. Behind lines that are almost never taken, a turn solved from nearly empty ranges can be exploited itself: it gives 1.5% for the stored flop too.

## The yardstick

Each of the thirty flops is in the library, solved by the exact program to 0.1% of the pot with the same ranges and bet sizes. Its play and its prices are the reference.

## Limits

All must hold.

1. **True loss** at most 0.3% of the pot for either player on every flop, as in December. With the 0.20 points added: the measure says at most **0.10%**. On the used flops it said 0.05% or less but for the known bad one.
   On the five flops of the independent check the exact program must say at most 0.3% as well, with its own errors counted against the candidate:
   - The error of a flop is the distance from perfect play of the stored flop plus that of the held solve, each as the solver gives it (the average of what both players could gain).
   - **Passed** if for both players loss plus error is at most 0.3%. **Failed** if for one of them loss minus error is over 0.3%. Otherwise **undecided**: that flop is solved finer later.
   - Undecided is not a pass. Without all five, or with one undecided, the result is "not finished".
2. **Bad plays shown**, by the weight of the hands that show a play: the average over the thirty flops with one standard error (over flops) added is at most **0.3%**, and no flop is over **2%**.
   - A bad play is one that the live app already calls wrong on a stored flop: the stored flop makes it less than 15% of the time and it costs 1.5% of the pot or more. The 1.5% holds in all five pots here; the line of 6% that three of them
     have in the app is for grades only.
   - The 0.3% is the limit for large mistakes that is used everywhere in the app.
3. **Hands without a play**: at most 2% of the hands held on average and at most 5% on any flop. Otherwise it passes by saying nothing.
4. **Both solves reach 0.14%** by their own estimate on every flop.

**Reported beside it, without a verdict**: on how many flops a bad play is shown, what the worst one costs, on how many flops December's rule finds a costly play (its limit was none), and the same figures for one solve without the comparison.

**Limit 2 was changed on 31 December by the coordinator, before any fresh flop was solved but after hearing the figures of the used ones.**
- First it was "a costly play (over 1%) on at most 3 of 30 flops", already looser than December's none. The reason: the exact program shows such plays too, on 4 to 6 of the 24 used raised-pot flops when stopped at 0.3%.
- Then a cap of 1.0% for the dearest play was added, which contradicts that count. The stored flops' own favourites break it on 3 of 24.
- The measure above was not made from these flops. But it is much looser than December's, and that was known when it was chosen:

| Fifteen used flops | Bad plays, by weight | On how many flops | The worst costs | December's rule |
|---|---|---|---|---|
| Two solves that agree | 0.0002% | 1 | 2.0% (sb-bb AhJsTh) | missed: 1 flop |
| One solve, no comparison | 0.001% | 2 | 2.4% (hj-bb AhQh6h) | missed: 3 flops |

- So limit 2 is hardly in doubt, and by weight the second solve buys next to nothing. What it buys is fewer single hands with a wrong play. To see that the limit can be missed, the used solves were judged with the plays of 2% of the hands turned round: 0.56%, not passed.
- What can really fail is the true loss.

If it misses, the switch stays off. No limit is moved and no flop is replaced from the first fresh solve on. If it passes, the switch still does not turn by itself: the looser limit is put to the user first. A flop that fails to be solved counts as a miss.

## The flops

`trainer/test/flops/any-flop-flops.json`: six in each pot, drawn by the smallest sha256 of the seed and the flop's name (`any-flop-draw.mjs`). Left out is every board, in any pot, that an earlier test of the device's
solver used (`typed-flops.json`, `any-flop-used.json`). No board comes twice. They are drawn from the stored flops, not from all 22,100, because each needs its reference.

## How it is run

`bot/eval/any-flop-run.sh OUT BIN` through the queue for heavy jobs, on this Mac, lid open. At the load of 31 December that would take about two days for thirty flops, so on the coordinator's word most of it runs on Modal
(`bot/eval/any-flop-app.py`, step `device`): the same programs, seeds and rounds, one container a flop. First btn-bb Jc8d3d, which the Mac has finished, to compare. Fixed before any other result from there is seen:
- The Mac's result counts for the flops that the Mac has finished when the others are sent to Modal, and Modal's for all others. None is chosen by its result.
- The five of the independent check go first, then the others in the order of the list, as many as $4 allow. Flops that do not fit are solved later; until then the test is not finished.

 The five exact solves run on Modal too (step `solve`); their results go to `OUT/exact/ID.json`. Then `node trainer/test/flops/any-flop-judge.mjs OUT`. It starts only when the coordinator says that there is room.

## Result

**NOT PASSED**, 31 December 2026. The switch stays off. The thirty flops are complete; the figures are in `any-flop-out/`.

**The limit that was missed is 4**, that both solves reach 0.14% by their own estimate on every flop. Two of thirty did not, after 6,000 rounds, where the program stops:

| Flop | First solve | Second solve | Over the limit by |
|---|---|---|---|
| hj-bb QhJdTc | 0.151% | 0.151% | 0.011 points |
| utg-bb AhKdJc | 0.147% | 0.146% | 0.007 points |

The other 28 took at most about 2,300 rounds, so these two are of another kind and not just slow.

**The other limits:**

| | Found | Allowed |
|---|---|---|
| True loss by the small measure, dearest flop | 0.05% (hj-bb QhJdTc) | 0.10% |
| Bad plays shown, by weight, with one standard error | 0.001% | 0.3% |
| Bad plays on one flop | 0.006% | 2% |
| Hands without a play, on average and at most | 0.6% and 3.5% | 2% and 5% |
| The five exact checks | not run | 0.3% |

The exact checks were left out because they could not change the verdict. So nothing outside the small solver has confirmed the true losses.

**What is less good, without a verdict:**
- On 4 of 30 flops a hand is shown a bad play. The worst costs 4.0% of the pot (utg-bb AhKdJc), the others 2.0 to 2.2% (co-bb 4h3d2c, sb-bb Kd7h6s, utg-bb 8s7h5h).
- By December's rule 10 of 30 flops show a costly play. Its limit was none.
- **The second solve prevented nothing**: one solve gives the same counts, for half the time.

btn-bb Jc8d3d ran on the Mac and on Modal, with the same result to the last bit; its Mac result counts, all others are from Modal. Three machines were taken away and QhJdTc ran out of time at first; these four were solved again with the same
numbers. The device part cost about $1.63 with the build.

The next test is `any-flop-2.md`.
